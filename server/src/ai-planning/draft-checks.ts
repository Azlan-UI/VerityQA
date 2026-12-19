import { plainToInstance } from 'class-transformer';
import { validateSync, type ValidationError } from 'class-validator';
import { pathMatches } from '../common/endpoint-path';
import { cleanText, isObject } from '../common/evidence-cleaner';
import {
  ApplicationModule,
  TestType,
} from '../database/entities/requirement.enums';
import {
  AssertionType,
  StepAction,
  TestCasePriority,
} from '../database/entities/test-case.enums';
import type { TestStep } from '../database/entities/test-case.entity';
import type { Inventory } from '../evidence/evidence.service';
import type { TestCaseDraft } from '../test-cases/draft-writer';
import { CreateTestCaseDto } from '../test-cases/dto/test-case.dto';
import {
  findMissingParts,
  findPlanProblems,
  type TestPlan,
  tidyPlan,
} from '../test-cases/plan-rules';
import { describeResponse, type EvidenceBundle } from './evidence-bundle';

export interface DraftContext {
  module: ApplicationModule;
  types: TestType[];
  bundle: EvidenceBundle;
  inventory: Inventory;
}

export interface RefusedDraft {
  title: string;
  reason: string;
}

/**
 * Turns one item of the model's answer into a draft, or says why not. The
 * schema already limits the answer, but the answer is never trusted.
 */
export function checkDraft(
  input: unknown,
  context: DraftContext,
): { draft: TestCaseDraft } | { refused: RefusedDraft } {
  const raw = isObject(input) ? input : {};
  const title = cleanText(raw.title, 200) ?? 'Untitled';
  const refuse = (reason: string) => ({
    refused: { title, reason: reason.slice(0, 300) },
  });

  const ref = typeof raw.evidence === 'string' ? raw.evidence : '';
  const page = context.bundle.pages.get(ref);
  const endpoint = context.bundle.endpoints.get(ref);
  if (!page && !endpoint) {
    return refuse('It cites evidence that does not exist');
  }

  const dto = plainToInstance(CreateTestCaseDto, {
    module: context.module,
    title,
    type: raw.type,
    priority: raw.priority,
    description: cleanText(raw.description, 2000) ?? '',
    preconditions: texts(raw.preconditions).slice(0, 10),
    steps: raw.steps,
    assertions: raw.assertions,
    expectedResult: cleanText(raw.expectedResult, 2000) ?? '',
  });
  const [invalid] = validateSync(dto, { whitelist: true });
  if (invalid) return refuse(`Not valid: ${firstMessage(invalid)}`);
  if (!context.types.includes(dto.type)) {
    return refuse(`${dto.type} tests were not asked for`);
  }

  const plan = tidyPlan({
    inputData: [],
    steps: dto.steps ?? [],
    // The model sometimes lists every status it can think of; the first is the
    // one it means, and a test cannot pass with two.
    assertions: (dto.assertions ?? []).filter(
      ({ type }, index, all) =>
        type !== AssertionType.STATUS_IS ||
        all.findIndex((item) => item.type === type) === index,
    ),
  });
  const [problem] = [...findPlanProblems(plan), ...findMissingParts(plan)];
  if (problem) return refuse(problem);

  const unknown = plan.steps.find((step) => !exists(step, context.inventory));
  if (unknown) {
    const name = [unknown.method, unknown.path].filter(Boolean).join(' ');
    return refuse(`It uses ${name}, which was not discovered`);
  }

  const assumptions = [
    ...findUnconfirmed(plan, context.bundle),
    ...texts(raw.assumptions),
  ];
  return {
    draft: {
      module: dto.module,
      title: dto.title,
      description: dto.description || null,
      type: dto.type,
      priority: dto.priority ?? TestCasePriority.MEDIUM,
      preconditionsJson: dto.preconditions ?? [],
      inputDataJson: plan.inputData,
      stepsJson: plan.steps,
      assertionsJson: plan.assertions,
      expectedResult: dto.expectedResult || null,
      assumptionsJson: [...new Set(assumptions)].slice(0, 10),
      targetPageId: page?.id ?? null,
      targetEndpointId: endpoint?.id ?? null,
    },
  };
}

const trimSlash = (path: string) => path.replace(/(.)\/$/, '$1');

/** Whether a step only goes to pages and endpoints that are known. */
function exists(
  { action, method, path }: TestStep,
  { pages, endpoints }: Inventory,
): boolean {
  if (path === undefined) return true;
  const address = trimSlash(path.replace(/[?#].*$/, ''));
  return action === StepAction.OPEN
    ? pages.some((page) => trimSlash(page.path) === address)
    : endpoints.some(
        (item) =>
          item.method === method && pathMatches(trimSlash(item.path), address),
      );
}

/** Names, texts and statuses in the plan that discovery did not see. */
function findUnconfirmed(
  { steps, assertions }: TestPlan,
  { pages, endpoints }: EvidenceBundle,
): string[] {
  const seen = [...pages.values()].flatMap(({ title, elementsJson }) => {
    if (!elementsJson) return [title];
    const { headings, links, buttons, forms, fields } = elementsJson;
    return [
      title,
      ...[...headings, ...links].map(({ text }) => text),
      ...buttons,
      ...forms.flatMap((form) => form.buttons),
      ...[...fields, ...forms.flatMap((form) => form.fields)].flatMap(
        ({ label, name }) => [label, name],
      ),
    ];
  });
  const titles = [...pages.values()]
    .map(({ title }) => title ?? '')
    .join('\n')
    .toLowerCase();
  const allText = seen.join('\n').toLowerCase();
  const unseen = (text: string) => !allText.includes(text.trim().toLowerCase());
  const statuses = [...endpoints.values()].flatMap((endpoint) =>
    endpoint.responseExamplesJson.map(({ status }) => status.toLowerCase()),
  );
  const responses = [...endpoints.values()].map(describeResponse).join('\n');
  const documented = (value: string) =>
    statuses.some((status) =>
      /xx$/.test(value) || /xx$/.test(status)
        ? status[0] === value[0]
        : status === value,
    );

  return [
    ...steps
      .flatMap(({ target }) => target ?? [])
      .filter(unseen)
      .map((target) => `Discovery did not see a control named "${target}".`),
    ...assertions.flatMap(({ type, target = '', value = '' }) => {
      if (
        type === AssertionType.TITLE_CONTAINS &&
        !titles.includes(value.toLowerCase())
      ) {
        return [`Discovery did not see "${value}" in a page title.`];
      }
      if (type === AssertionType.TEXT_VISIBLE && unseen(value)) {
        return [`Discovery did not see the text "${value}".`];
      }
      if (
        (type === AssertionType.BODY_HAS ||
          type === AssertionType.BODY_EQUALS) &&
        !responses.includes(target.split('.').at(-1) ?? '')
      ) {
        return [`No response field "${target}" is documented.`];
      }
      if (type === AssertionType.STATUS_IS && !documented(value)) {
        return [`Status ${value} is not documented for this module.`];
      }
      return [];
    }),
  ];
}

const texts = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap((item) => cleanText(item, 300) ?? [])
    : [];

function firstMessage(error: ValidationError): string {
  const [message] = Object.values(error.constraints ?? {});
  if (message) return message;
  const [child] = error.children ?? [];
  return child ? firstMessage(child) : error.property;
}
