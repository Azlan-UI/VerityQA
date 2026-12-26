import { Injectable } from '@nestjs/common';
import { RedisService } from './redis.service';

/** A short-lived copy of answers that are slow to work out. */
@Injectable()
export class CacheService {
  constructor(private readonly redis: RedisService) {}

  /** Dates come back as text from the cache, just as they do in JSON. */
  async remember<T>(
    key: string,
    seconds: number,
    load: () => Promise<T>,
  ): Promise<T> {
    const cached = await this.redis.try((redis) => redis.get(`cache:${key}`));
    if (cached) return JSON.parse(cached) as T;
    const value = await load();
    await this.redis.try((redis) =>
      redis.set(`cache:${key}`, JSON.stringify(value), 'EX', seconds),
    );
    return value;
  }

  async forget(key: string): Promise<void> {
    await this.redis.try((redis) => redis.del(`cache:${key}`));
  }
}
