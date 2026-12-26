import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';

/** Upper limits in ms. An answer slower than the last one has no limit. */
export const BUCKETS = [
  5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000,
  3000, 5000, 10_000, 30_000,
];
const FLUSH_MS = 5000;
const HOUR_MS = 60 * 60 * 1000;

export interface EndpointLatency {
  /** Such as "GET /api/projects/:id". */
  route: string;
  requests: number;
  /** Answers with a 5xx status. */
  errors: number;
  /** 95% of the answers took at most this long. Null if beyond the scale. */
  p95Ms: number | null;
}

/** The upper limit of the group that holds the answer at this share. */
export function findPercentile(counts: number[], share: number): number | null {
  const total = counts.reduce((sum, count) => sum + count, 0);
  let seen = 0;
  const index = counts.findIndex((count) => {
    seen += count;
    return seen >= total * share;
  });
  return BUCKETS[index] ?? null;
}

/**
 * Counts how long answers take, in groups. Redis adds up the counts of all API
 * instances; exact times could not be added up.
 */
@Injectable()
export class LatencyService implements OnModuleInit, OnModuleDestroy {
  private waiting = new Map<string, number>();
  private timer?: NodeJS.Timeout;

  constructor(private readonly redis: RedisService) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.flush(), FLUSH_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.flush();
  }

  record(route: string, ms: number, isError: boolean): void {
    const found = BUCKETS.findIndex((limit) => ms <= limit);
    this.add(`${route}|${found < 0 ? BUCKETS.length : found}`);
    if (isError) this.add(`${route}|errors`);
  }

  async flush(): Promise<void> {
    if (this.waiting.size === 0) return;
    const counts = this.waiting;
    this.waiting = new Map();
    const key = this.keyOf(Date.now());
    await this.redis.try((redis) => {
      const batch = redis.multi().expire(key, (3 * HOUR_MS) / 1000);
      for (const [field, count] of counts) batch.hincrby(key, field, count);
      return batch.expire(key, (3 * HOUR_MS) / 1000).exec();
    });
  }

  /** This hour and the one before, the slowest first. Null without Redis. */
  async summarize(): Promise<EndpointLatency[] | null> {
    await this.flush();
    const now = Date.now();
    const hours = await this.redis.try((redis) =>
      Promise.all(
        [now, now - HOUR_MS].map((time) => redis.hgetall(this.keyOf(time))),
      ),
    );
    if (!hours) return null;
    const routes = new Map<string, { counts: number[]; errors: number }>();
    for (const [field, value] of hours.flatMap((hour) =>
      Object.entries(hour),
    )) {
      const [route, group] = field.split('|');
      const entry = routes.get(route) ?? {
        counts: Array<number>(BUCKETS.length + 1).fill(0),
        errors: 0,
      };
      if (group === 'errors') entry.errors += Number(value);
      else entry.counts[Number(group)] += Number(value);
      routes.set(route, entry);
    }
    return [...routes]
      .map(([route, { counts, errors }]) => ({
        route,
        requests: counts.reduce((sum, count) => sum + count, 0),
        errors,
        p95Ms: findPercentile(counts, 0.95),
      }))
      .sort((a, b) => (b.p95Ms ?? Infinity) - (a.p95Ms ?? Infinity));
  }

  private add(field: string): void {
    this.waiting.set(field, (this.waiting.get(field) ?? 0) + 1);
  }

  private keyOf(time: number): string {
    return `latency:${Math.floor(time / HOUR_MS)}`;
  }
}
