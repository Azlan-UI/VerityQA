import { PerformanceType } from '../database/entities/performance-run.enums';
import { PERFORMANCE_LIMITS } from './performance-limits';

/** The number of users changes during the ramp and is then held. */
export interface LoadStage {
  users: number;
  rampSeconds: number;
  holdSeconds: number;
}

const STEPS = {
  [PerformanceType.LOAD]: 1,
  [PerformanceType.SOAK]: 1,
  [PerformanceType.STRESS]: 4,
  [PerformanceType.CAPACITY]: 10,
};

export interface LoadShape {
  type: PerformanceType;
  virtualUsers: number;
  rampUpSeconds: number;
  durationSeconds: number;
}

/**
 * Decides how many users are active when. The duration is shared by the
 * steps, so fewer steps are made when it is short.
 */
export function planStages(shape: LoadShape): LoadStage[] {
  const { type, virtualUsers, rampUpSeconds, durationSeconds } = shape;
  const levels = levelsFor(type, virtualUsers, durationSeconds);
  const share = (total: number, index: number) =>
    Math.floor((total * (index + 1)) / levels.length) -
    Math.floor((total * index) / levels.length);
  return levels.map((users, index) => ({
    users,
    // A spike is sudden by definition.
    rampSeconds:
      type === PerformanceType.SPIKE ? 1 : share(rampUpSeconds, index),
    holdSeconds: share(durationSeconds, index),
  }));
}

export const totalSeconds = (stages: LoadStage[]) =>
  stages.reduce((sum, stage) => sum + stage.rampSeconds + stage.holdSeconds, 0);

/** Why this load is not allowed, or null. */
export function findLoadProblem(shape: LoadShape): string | null {
  const { minStepSeconds, maxSeconds, maxSoakSeconds } = PERFORMANCE_LIMITS;
  const { type, durationSeconds } = shape;
  const shortest = minStepSeconds * (type === PerformanceType.SPIKE ? 3 : 1);
  if (durationSeconds < shortest) {
    return `A ${type.toLowerCase()} test needs at least ${shortest} seconds`;
  }
  const longest = type === PerformanceType.SOAK ? maxSoakSeconds : maxSeconds;
  if (totalSeconds(planStages(shape)) > longest) {
    return `Ramp-up and duration together may take ${longest / 60} minutes`;
  }
  return null;
}

function levelsFor(
  type: PerformanceType,
  users: number,
  durationSeconds: number,
): number[] {
  if (type === PerformanceType.SPIKE) {
    const few = Math.max(1, Math.round(users / 10));
    return [few, users, few];
  }
  const fitting = Math.floor(
    durationSeconds / PERFORMANCE_LIMITS.minStepSeconds,
  );
  const count = Math.max(1, Math.min(STEPS[type], users, fitting));
  return Array.from({ length: count }, (_, index) =>
    Math.round((users * (index + 1)) / count),
  );
}
