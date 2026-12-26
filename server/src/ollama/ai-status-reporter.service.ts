import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../common/redis/redis.service';
import { OllamaClient, WORKER_AI_KEY } from './ollama.client';

const REPORT_MS = 10_000;
/** A worker that stopped is forgotten after this time. */
const VALID_SECONDS = 40;

/**
 * Tells an API on another computer whether the AI model of this worker is ready.
 * Ollama itself stays private.
 */
@Injectable()
export class AiStatusReporter
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly config: ConfigService,
    private readonly ollama: OllamaClient,
    private readonly redis: RedisService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('AI_ON_WORKER') !== 'true') return;
    void this.report();
    this.timer = setInterval(() => void this.report(), REPORT_MS);
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async report(): Promise<void> {
    const status = JSON.stringify(await this.ollama.check());
    await this.redis.try((redis) =>
      redis.set(WORKER_AI_KEY, status, 'EX', VALID_SECONDS),
    );
  }
}
