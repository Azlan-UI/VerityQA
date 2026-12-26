import './tracing-worker';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { createLogger } from '../common/create-logger';
import { WorkerModule } from './worker.module';

/** Entry point of the worker process, which is separate from the API. */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, {
    logger: createLogger(),
  });
  app.enableShutdownHooks();
  Logger.log('VerityQA worker is waiting for jobs', 'Worker');
}

bootstrap().catch((error: unknown) => {
  Logger.error(
    'Failed to start the VerityQA worker',
    error instanceof Error ? error.stack : undefined,
    'Worker',
  );
  process.exit(1);
});
