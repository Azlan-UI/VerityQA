import { InjectQueue } from '@nestjs/bullmq';
import {
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../database/entities/audit-action.enum';
import { PerformanceRun } from '../database/entities/performance-run.entity';
import { TestResult } from '../database/entities/test-result.entity';
import { addJob } from '../jobs/add-job';
import { ANALYSIS_QUEUE, type AnalysisJob } from '../jobs/queues';
import { OllamaClient } from '../ollama/ollama.client';

const QUEUE_PROBLEM = 'The job queue is not available. Try again later.';
/** After this long, a waiting analysis was lost and can be asked for again. */
const ANALYSIS_WAIT_MS = 10 * 60_000;

const SUBJECTS = { PerformanceRun, TestResult };
type Subject = keyof typeof SUBJECTS;
type Analysed<S extends Subject> = InstanceType<(typeof SUBJECTS)[S]>;

/** Asks the local AI model for an opinion. It never changes a result. */
@Injectable()
export class AnalysisRequests {
  private readonly logger = new Logger(AnalysisRequests.name);

  constructor(
    @InjectQueue(ANALYSIS_QUEUE)
    private readonly queue: Queue<AnalysisJob>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    private readonly ollama: OllamaClient,
  ) {}

  /** The caller has checked access; assertReady refuses unsuitable records. */
  async request<S extends Subject>(
    subject: S,
    id: string,
    { projectId, actorId }: { projectId: string; actorId: string },
    assertReady: (record: Analysed<S>) => void,
  ): Promise<Analysed<S>> {
    const records = this.dataSource.getRepository<TestResult | PerformanceRun>(
      SUBJECTS[subject],
    );
    const saved = await this.dataSource.transaction(async (manager) => {
      const record = await manager.withRepository(records).findOneOrFail({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      assertReady(record as Analysed<S>);
      const waiting = record.aiAnalysisJson;
      if (
        waiting?.status === 'QUEUED' &&
        Date.now() - Date.parse(waiting.requestedAt) < ANALYSIS_WAIT_MS
      ) {
        throw new ConflictException('The AI model is already working on this');
      }
      record.aiAnalysisJson = {
        status: 'QUEUED',
        requestedAt: new Date().toISOString(),
        model: this.ollama.model,
      };
      await manager.save(record);
      await this.audit.record(manager, {
        actorId,
        projectId,
        action: AuditAction.UPDATE,
        entityType: subject,
        entityId: id,
        safeMetadata: { analysis: 'requested', model: this.ollama.model },
      });
      return record;
    });
    try {
      await addJob(this.queue, 'analyse', id, { subject, id });
    } catch (error) {
      this.logger.error(`Could not queue analysis ${id}: ${String(error)}`);
      await records.update(id, {
        aiAnalysisJson: {
          ...saved.aiAnalysisJson!,
          status: 'FAILED',
          error: QUEUE_PROBLEM,
        },
      });
      throw new ServiceUnavailableException(QUEUE_PROBLEM);
    }
    return saved as Analysed<S>;
  }
}
