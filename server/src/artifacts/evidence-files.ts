import { Injectable, Logger } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { EvidenceArtifact } from '../database/entities/evidence-artifact.entity';
import { Project } from '../database/entities/project.entity';
import { ArtifactStore } from './artifact-store';

/** The database deletes evidence records by itself, but not their files. */
@Injectable()
export class EvidenceFiles {
  private readonly logger = new Logger(EvidenceFiles.name);

  constructor(private readonly store: ArtifactStore) {}

  /** The files of one project, or of all projects of an owner. */
  async find(
    manager: EntityManager,
    of: { projectId: string } | { ownerId: string },
  ): Promise<string[]> {
    const query = manager
      .createQueryBuilder(EvidenceArtifact, 'artifact')
      .select('artifact.storagePath', 'path')
      .leftJoin('artifact.testResult', 'result')
      .leftJoin('result.testRun', 'testRun')
      .leftJoin('artifact.performanceRun', 'performanceRun')
      .innerJoin(
        Project,
        'project',
        'project.id IN (testRun.projectId, performanceRun.projectId)',
      );
    if ('projectId' in of) query.where('project.id = :projectId', of);
    else query.where('project.ownerId = :ownerId', of);
    const rows = await query.getRawMany<{ path: string }>();
    return rows.map(({ path }) => path);
  }

  /** Call this after the commit, when no record can refer to the files any more. */
  async remove(paths: string[]): Promise<void> {
    for (const path of paths) {
      await this.store.remove(path).catch((error: unknown) => {
        this.logger.error(`Could not delete evidence: ${String(error)}`);
      });
    }
  }
}
