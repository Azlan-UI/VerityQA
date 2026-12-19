import { isObject } from '../common/evidence-cleaner';
import type {
  LoadStats,
  LoadStep,
  LoadThresholds,
  PerformanceConfig,
  PerformanceResults,
} from '../database/entities/performance-run.entity';
import { PerformanceType } from '../database/entities/performance-run.enums';
import { type LoadStage, totalSeconds } from './load-plan';
import { STARTED_METRIC } from './load-script';
import { PERFORMANCE_LIMITS } from './performance-limits';

/** Requests that are still under way when a step ends count for it. */
const SETTLE_SECONDS = 2;
const COLLAPSE_SECONDS = 10;
const COLLAPSE_MIN_REQUESTS = 20;
const MAX_TIMELINE_POINTS = 300;

interface Sample {
  /** Seconds since the load began. */
  at: number;
  endpoint: number;
  durationMs: number;
  failed: boolean;
  timedOut: boolean;
  /** Whether its duration says anything about the application. */
  timed: boolean;
}

export type Measurements = Omit<
  PerformanceResults,
  'stoppedEarly' | 'generator'
>;

/** Turns k6's output into results, also while the run is still going. */
export class LoadRecorder {
  private readonly points: {
    sentAt: number;
    endpoint: number;
    status: number;
    durationMs: number;
  }[] = [];
  private readonly users: { time: number; value: number }[] = [];
  private startedAt = Infinity;
  private receivedBytes = 0;
  private readonly seconds: number;

  constructor(
    private readonly type: PerformanceType,
    private readonly config: PerformanceConfig,
    private readonly stages: LoadStage[],
  ) {
    this.seconds = totalSeconds(stages);
  }

  /** Reads one line of k6's JSON output. Anything else is ignored. */
  add(line: string): void {
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      return;
    }
    if (!isObject(raw) || raw.type !== 'Point' || !isObject(raw.data)) return;
    const { time, value, tags } = raw.data;
    const at = Date.parse(String(time));
    if (typeof value !== 'number' || Number.isNaN(at)) return;
    switch (raw.metric) {
      case STARTED_METRIC:
        this.startedAt = Math.min(this.startedAt, value);
        break;
      case 'vus':
        this.users.push({ time: at, value });
        break;
      case 'data_received':
        this.receivedBytes += value;
        break;
      case 'http_req_duration': {
        const { name, status } = isObject(tags) ? tags : {};
        const endpoint = Number(name);
        // The sign-in is not part of the load.
        if (!this.config.requests[endpoint]) break;
        this.points.push({
          // k6 reports a request when it ends.
          sentAt: at - value,
          endpoint,
          status: Number(status),
          durationMs: value,
        });
      }
    }
  }

  /** Seconds since the load began, or null if it has not. */
  elapsed(now = Date.now()): number | null {
    return now < this.startedAt ? null : (now - this.startedAt) / 1000;
  }

  /** Why the run should end now, if it should. */
  stopReason(now = Date.now()): string | null {
    const elapsed = this.elapsed(now);
    if (elapsed === null) return null;
    const recent = this.samples().filter(
      ({ at }) => at > elapsed - COLLAPSE_SECONDS,
    );
    const failed = recent.filter((sample) => sample.failed).length;
    if (
      elapsed >= COLLAPSE_SECONDS &&
      recent.length >= COLLAPSE_MIN_REQUESTS &&
      failed > recent.length / 2
    ) {
      return `More than half of the requests failed for ${COLLAPSE_SECONDS} seconds`;
    }
    if (this.type === PerformanceType.CAPACITY && elapsed < this.seconds) {
      const missed = this.steps(elapsed - SETTLE_SECONDS, false).find(
        ({ passed }) => !passed,
      );
      if (missed) return `The pass mark was missed at ${missed.users} users`;
    }
    return null;
  }

  /** Whether every user has sent all of their requests. */
  isDone(): boolean {
    const { requestsPerUser, virtualUsers } = this.config;
    return (
      requestsPerUser !== null &&
      this.points.length >= requestsPerUser * virtualUsers
    );
  }

  /**
   * @param until How many seconds the load lasted so far.
   * @param unfinished Whether to judge a step that was cut short.
   */
  measure(until: number, unfinished: boolean): Measurements {
    const samples = this.samples();
    const steps = this.steps(until, unfinished);
    const { thresholds, requests } = this.config;
    const endpoints = requests.map(({ method, path }, index) => {
      const own = samples.filter(({ endpoint }) => endpoint === index);
      return {
        method,
        path,
        ...summarize(own, until),
        steps: steps.map((step) =>
          judge(within(own, step), stepSeconds(step), thresholds),
        ),
      };
    });

    const failing = steps.findIndex(({ passed }) => !passed);
    const good = failing === -1 ? steps : steps.slice(0, failing);
    const best = good.reduce<LoadStep | null>(
      (top, step) => (top && top.users >= step.users ? top : step),
      null,
    );
    const culprit = endpoints
      .filter((endpoint) => endpoint.steps[failing]?.passed === false)
      .sort(
        (a, b) =>
          severity(b.steps[failing], thresholds) -
          severity(a.steps[failing], thresholds),
      )
      .at(0);
    return {
      totals: {
        ...summarize(samples, until),
        receivedBytes: this.receivedBytes,
      },
      steps,
      endpoints,
      timeline: this.timeline(samples, until),
      bestStep: best && {
        users: best.users,
        requestsPerSecond: best.requestsPerSecond,
      },
      degradedAtUsers: steps[failing]?.users ?? null,
      firstDegraded: culprit
        ? {
            method: culprit.method,
            path: culprit.path,
            users: steps[failing].users,
          }
        : null,
    };
  }

  private steps(until: number, unfinished: boolean): LoadStep[] {
    const samples = this.samples();
    const steps: LoadStep[] = [];
    let second = 0;
    for (const { users, rampSeconds, holdSeconds } of this.stages) {
      const fromSecond = second + rampSeconds;
      second = fromSecond + holdSeconds;
      const cut = until < second;
      if (cut && (!unfinished || until <= fromSecond)) break;
      const bounds = { fromSecond, toSecond: cut ? Math.ceil(until) : second };
      steps.push({
        users,
        ...bounds,
        ...judge(
          within(samples, bounds),
          stepSeconds(bounds),
          this.config.thresholds,
        ),
      });
      if (cut) break;
    }
    return steps;
  }

  private timeline(samples: Sample[], until: number) {
    const width = Math.ceil(this.seconds / MAX_TIMELINE_POINTS);
    const buckets = new Map<number, Sample[]>();
    for (const sample of samples) {
      const key = Math.floor(sample.at / width);
      const bucket = buckets.get(key);
      if (bucket) bucket.push(sample);
      else buckets.set(key, [sample]);
    }
    const users = new Map(
      this.users.map(({ time, value }) => [
        Math.floor((time - this.startedAt) / 1000 / width),
        value,
      ]),
    );
    let active = 0;
    return Array.from({ length: Math.ceil(until / width) }, (_, key) => {
      active = users.get(key) ?? active;
      const { requests, failed, p95Ms } = summarize(
        buckets.get(key) ?? [],
        width,
      );
      return { second: key * width, users: active, requests, failed, p95Ms };
    });
  }

  /** Only what was sent during the planned time. */
  private samples(): Sample[] {
    if (this.startedAt === Infinity) return [];
    return this.points
      .map(({ sentAt, endpoint, status, durationMs }) => {
        const answered = status > 0;
        const timedOut =
          !answered && durationMs >= PERFORMANCE_LIMITS.requestTimeoutMs - 500;
        return {
          at: Math.max(0, (sentAt - this.startedAt) / 1000),
          endpoint,
          durationMs,
          failed: !(status >= 200 && status < 400),
          timedOut,
          timed: answered || timedOut,
        };
      })
      .filter(({ at }) => at < this.seconds);
  }
}

const within = (
  samples: Sample[],
  { fromSecond, toSecond }: { fromSecond: number; toSecond: number },
) => samples.filter(({ at }) => at >= fromSecond && at < toSecond);

const stepSeconds = (step: { fromSecond: number; toSecond: number }) =>
  step.toSecond - step.fromSecond;

function judge(
  samples: Sample[],
  seconds: number,
  { p95Ms, maxErrorPercent }: LoadThresholds,
): LoadStats & { passed: boolean } {
  const stats = summarize(samples, seconds);
  return {
    ...stats,
    passed:
      stats.p95Ms !== null &&
      stats.p95Ms < p95Ms &&
      stats.errorPercent < maxErrorPercent,
  };
}

/** How many times over the pass mark it is. */
const severity = (stats: LoadStats, thresholds: LoadThresholds) =>
  Math.max(
    (stats.p95Ms ?? 0) / thresholds.p95Ms,
    stats.errorPercent / thresholds.maxErrorPercent,
  );

const round = (value: number, digits = 0) =>
  Math.round(value * 10 ** digits) / 10 ** digits;

export function summarize(samples: Sample[], seconds: number): LoadStats {
  const times = samples
    .filter(({ timed }) => timed)
    .map(({ durationMs }) => durationMs)
    .sort((a, b) => a - b);
  const percentile = (percent: number) =>
    times.length === 0
      ? null
      : round(times[Math.ceil((percent / 100) * times.length) - 1]);
  const failed = samples.filter((sample) => sample.failed).length;
  const sum = times.reduce((total, time) => total + time, 0);
  return {
    requests: samples.length,
    failed,
    timeouts: samples.filter(({ timedOut }) => timedOut).length,
    errorPercent: samples.length
      ? round((failed / samples.length) * 100, 2)
      : 0,
    requestsPerSecond: round(samples.length / Math.max(1, seconds), 1),
    averageMs: times.length ? round(sum / times.length) : null,
    p50Ms: percentile(50),
    p90Ms: percentile(90),
    p95Ms: percentile(95),
    p99Ms: percentile(99),
    maxMs: percentile(100),
  };
}
