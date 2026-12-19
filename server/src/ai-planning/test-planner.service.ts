import { Injectable, Logger } from '@nestjs/common';
import { cleanText, isObject } from '../common/evidence-cleaner';
import type {
  PlanningRun,
  PlanningSummary,
} from '../database/entities/planning-run.entity';
import { EvidenceService, type Inventory } from '../evidence/evidence.service';
import type { TestCaseDraft } from '../test-cases/draft-writer';
import { TEST_CASE_TYPES } from '../test-cases/plan-rules';
import { checkDraft, type RefusedDraft } from './draft-checks';
import { buildBundle } from './evidence-bundle';
import { OllamaClient } from '../ollama/ollama.client';
import { PLANNING_LIMITS } from './planning-limits';
import {
  buildPrompt,
  buildSchema,
  isPlannable,
  type PlanningTask,
  SYSTEM_PROMPT,
} from './planning-prompt';
import { PlanningRecorder } from './planning-recorder.service';
import { PlanningError } from './planning.error';

const ATTEMPTS = 2;

interface ModuleResult {
  drafts: TestCaseDraft[];
  refused: RefusedDraft[];
  questions: string[];
}

/**
 * Asks the model about one module at a time. Short questions suit a small
 * model, and finished modules are kept if a later one fails.
 */
@Injectable()
export class TestPlanner {
  private readonly logger = new Logger(TestPlanner.name);

  constructor(
    private readonly recorder: PlanningRecorder,
    private readonly evidence: EvidenceService,
    private readonly ollama: OllamaClient,
  ) {}

  async plan(run: PlanningRun, stop: AbortSignal): Promise<PlanningSummary> {
    const { description, modules, testTypes } =
      await this.recorder.loadRequirement(run);
    const inventory = await this.evidence.inventory(run.projectId);
    const types = TEST_CASE_TYPES.filter((type) => testTypes.includes(type));
    const summary: PlanningSummary = {
      created: 0,
      rejected: [],
      skipped: [],
      questions: [],
    };
    const timeout = AbortSignal.timeout(PLANNING_LIMITS.timeoutMs);
    const signal = AbortSignal.any([stop, timeout]);

    const tasks: Omit<PlanningTask, 'existing' | 'count'>[] = [];
    for (const module of modules) {
      const details = await this.evidence.details(
        inventory,
        module,
        PLANNING_LIMITS.maxItemsPerModule,
      );
      const bundle = buildBundle(details);
      if (isPlannable({ types, bundle })) {
        tasks.push({ description, module, types, bundle });
      } else {
        const reason = bundle.text
          ? 'What was discovered does not fit the chosen test types'
          : 'Nothing was discovered for it';
        summary.skipped.push({ module, reason });
      }
    }

    let left = run.configJson.maxCases;
    for (const [index, task] of tasks.entries()) {
      if (stop.aborted) break;
      const { module } = task;
      const count = Math.ceil(left / (tasks.length - index));
      if (count === 0 || timeout.aborted) {
        const reason = count === 0 ? 'The limit was reached' : 'Time ran out';
        summary.skipped.push({ module, reason });
        continue;
      }
      left -= count;
      try {
        const existing = await this.recorder.findTitles(run.projectId, module);
        const result = await this.askAboutModule(
          { ...task, existing, count },
          inventory,
          signal,
        );
        const saved = await this.recorder.save(run.id, result.drafts);
        summary.created += saved.created;
        summary.rejected.push(
          ...result.refused,
          ...saved.duplicates.map(({ title }) => ({
            title,
            reason: 'The project already has this test',
          })),
        );
        summary.questions.push(...result.questions);
      } catch (error) {
        if (stop.aborted) break;
        if (!timeout.aborted) throw error;
        summary.skipped.push({ module, reason: 'Time ran out' });
      }
    }
    if (timeout.aborted && summary.created === 0) {
      throw new PlanningError(
        'The model took too long to answer. Use templates or try fewer modules.',
      );
    }
    summary.questions = [...new Set(summary.questions)].slice(0, 10);
    return summary;
  }

  /** Tries once more if nothing in the first answer was usable. */
  private async askAboutModule(
    task: PlanningTask,
    inventory: Inventory,
    signal: AbortSignal,
  ): Promise<ModuleResult> {
    let result: ModuleResult = { drafts: [], refused: [], questions: [] };
    for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
      const answer = await this.ollama.chat({
        system: SYSTEM_PROMPT,
        user: buildPrompt({
          ...task,
          feedback: result.refused.map(
            ({ title, reason }) => `${title}: ${reason}`,
          ),
        }),
        schema: buildSchema(task),
        contextTokens: PLANNING_LIMITS.contextTokens,
        maxTokens: PLANNING_LIMITS.maxAnswerTokens,
        signal,
      });
      result = this.read(answer, task, inventory);
      if (result.drafts.length > 0) break;
    }
    return result;
  }

  private read(
    answer: string,
    task: PlanningTask,
    inventory: Inventory,
  ): ModuleResult {
    let value: unknown;
    try {
      value = JSON.parse(answer);
    } catch {
      this.logger.warn(`Unreadable answer of ${answer.length} characters`);
    }
    const { testCases, questions } = isObject(value)
      ? value
      : { testCases: [], questions: [] };
    const result: ModuleResult = {
      drafts: [],
      refused: [],
      questions: Array.isArray(questions)
        ? questions.flatMap((item) => cleanText(item, 300) ?? [])
        : [],
    };
    if (!Array.isArray(testCases) || testCases.length === 0) {
      const reason = 'The answer had no readable test cases';
      result.refused.push({ title: task.module, reason });
      return result;
    }
    for (const item of testCases.slice(0, task.count) as unknown[]) {
      const checked = checkDraft(item, { ...task, inventory });
      if ('draft' in checked) result.drafts.push(checked.draft);
      else result.refused.push(checked.refused);
    }
    return result;
  }
}
