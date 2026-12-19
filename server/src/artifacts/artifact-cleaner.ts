import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { DataSource, LessThan } from 'typeorm';
import { EvidenceArtifact } from '../database/entities/evidence-artifact.entity';
import { ArtifactStore } from './artifact-store';

/** Owner decision 2026-12-19 (spec §20 item 5). */
export const EVIDENCE_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH = 200;

/** Deletes old evidence files once a day. Test results are kept. */
@Injectable()
export class ArtifactCleaner
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ArtifactCleaner.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly dataSource: DataSource,
    private readonly store: ArtifactStore,
  ) {}

  onApplicationBootstrap(): void {
    const clean = () => {
      this.clean().catch((error: unknown) => {
        this.logger.error(`Could not delete old evidence: ${String(error)}`);
      });
    };
    clean();
    this.timer = setInterval(clean, DAY_MS);
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  /** Returns how many files were deleted. */
  async clean(now = new Date()): Promise<number> {
    const artifacts = this.dataSource.getRepository(EvidenceArtifact);
    const oldest = new Date(now.getTime() - EVIDENCE_DAYS * DAY_MS);
    let deleted = 0;
    for (;;) {
      const batch = await artifacts.find({
        select: { id: true, storagePath: true },
        where: { createdAt: LessThan(oldest) },
        take: BATCH,
      });
      if (batch.length === 0) break;
      for (const { storagePath } of batch) await this.store.remove(storagePath);
      await artifacts.delete(batch.map(({ id }) => id));
      deleted += batch.length;
    }
    if (deleted > 0) this.logger.log(`Deleted ${deleted} old evidence files`);
    return deleted;
  }
}
