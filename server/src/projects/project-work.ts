import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

/** Ends every active run of these projects. The worker notices within a second. */
export type StopRuns = (
  manager: EntityManager,
  projectIds: string[],
  actorId: string,
) => Promise<void>;

/**
 * Modules that run something for a project register here how to stop it, so a
 * project can be stopped without knowing those modules.
 */
@Injectable()
export class ProjectWork {
  private readonly stoppers: StopRuns[] = [];

  register(stop: StopRuns): void {
    this.stoppers.push(stop);
  }

  /** The caller must have locked the projects. */
  async stopAll(...args: Parameters<StopRuns>): Promise<void> {
    if (args[1].length === 0) return;
    for (const stop of this.stoppers) await stop(...args);
  }
}
