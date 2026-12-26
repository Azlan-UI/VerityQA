import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import { EventEmitter } from 'node:events';
import type { DataSource } from 'typeorm';
import type { RedisService } from '../common/redis/redis.service';
import { AiStatusReporter } from '../ollama/ai-status-reporter.service';
import { OllamaClient } from '../ollama/ollama.client';
import { JobRecovery } from './job-recovery.service';
import { redisConnection } from './jobs.module';

describe('redisConnection', () => {
  const read = (values: Record<string, string>) =>
    redisConnection(new ConfigService(values));

  it('reads one address for a hosted server', () => {
    expect(
      read({ REDIS_URL: 'rediss://red-1:p%2Fw@redis.example.com:6380' }),
    ).toEqual({
      host: 'redis.example.com',
      port: 6380,
      username: 'red-1',
      password: 'p/w',
      tls: {},
    });
    expect(read({ REDIS_URL: 'redis://red-1:6379' })).not.toHaveProperty('tls');
  });

  it('does not show a wrong address, which holds a password', () => {
    expect(() => read({ REDIS_URL: 'secret' })).toThrow(
      /^REDIS_URL is not a valid address$/,
    );
  });
});

describe('The AI status of a worker on another computer', () => {
  it('reaches the API through Redis', async () => {
    const saved = new Map<string, string>();
    const redis = {
      try: (work: (redis: unknown) => Promise<unknown>) =>
        work({
          get: (key: string) => Promise.resolve(saved.get(key) ?? null),
          set: (key: string, value: string) =>
            Promise.resolve(saved.set(key, value)),
        }),
    } as unknown as RedisService;
    const config = new ConfigService({
      AI_ON_WORKER: 'true',
      OLLAMA_BASE_URL: 'http://127.0.0.1:9',
    });
    const client = new OllamaClient(config, redis);
    expect((await client.status()).problem).toContain('No computer');
    const ready = { ready: true, model: 'qwen3.5:4b', problem: null };
    jest.spyOn(client, 'check').mockResolvedValue(ready);
    await new AiStatusReporter(config, client, redis).report();
    expect(await client.status()).toEqual(ready);
  });
});

describe('JobRecovery', () => {
  it('queues waiting runs again when Redis comes back', async () => {
    const redis = new EventEmitter();
    const added: string[] = [];
    const queue = (name: string) =>
      ({
        getBackend: () => ({ client: Promise.resolve(redis) }),
        setGlobalConcurrency: () => Promise.resolve(),
        add: (_: string, data: { runId: string }, opts: { jobId: string }) => {
          expect(opts.jobId).toBe(data.runId);
          added.push(`${name}:${data.runId}`);
          return Promise.resolve();
        },
      }) as unknown as Queue;
    const dataSource = {
      query: (sql: string) =>
        Promise.resolve(sql.includes('FROM test_runs') ? [{ id: 'r1' }] : []),
    } as unknown as DataSource;
    const recovery = new JobRecovery(
      dataSource,
      queue('discovery'),
      queue('planning'),
      queue('tests'),
      queue('load'),
    );
    await recovery.onApplicationBootstrap();
    expect(added).toEqual(['tests:r1']);
    redis.emit('ready');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(added).toEqual(['tests:r1', 'tests:r1']);
  });
});
