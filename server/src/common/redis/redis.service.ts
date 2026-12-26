import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { redisConnection } from '../../jobs/jobs.module';

const COMMAND_TIMEOUT_MS = 500;

/**
 * Redis for state that every API instance shares: the cache, rate limits,
 * idempotency keys and latency counts. The API works without it, so a command
 * fails at once while Redis is down instead of waiting for it.
 */
@Injectable()
export class RedisService implements OnApplicationShutdown {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;
  private isDown = false;

  constructor(config: ConfigService) {
    this.client = new Redis({
      ...redisConnection(config),
      keyPrefix: `verityqa-${config.get('NODE_ENV') ?? 'development'}:api:`,
      commandTimeout: COMMAND_TIMEOUT_MS,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      retryStrategy: (attempt) => Math.min(attempt * 200, 5000),
    });
    this.client.on('ready', () => {
      if (this.isDown) this.logger.log('Redis is back');
      this.isDown = false;
    });
    this.client.on('error', (error) => {
      if (!this.isDown) {
        this.logger.warn(`Working without Redis: ${error.message}`);
      }
      this.isDown = true;
    });
  }

  /** Null when Redis does not answer. */
  async try<T>(work: (redis: Redis) => Promise<T>): Promise<T | null> {
    try {
      return await work(this.client);
    } catch {
      return null;
    }
  }

  onApplicationShutdown(): void {
    this.client.disconnect();
  }
}
