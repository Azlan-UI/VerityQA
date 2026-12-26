import './tracing-api';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { createLogger } from './common/create-logger';
import { REQUEST_TIMEOUT_MS } from './common/http/timeout.interceptor';
import { configureApp, listenAddress } from './setup-app';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: createLogger(),
  });
  configureApp(app);
  // Lets running requests end when the process is asked to stop.
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3000);
  const server = await app.listen(port, listenAddress());
  // Also limits how long a client may take to send its request.
  server.requestTimeout = REQUEST_TIMEOUT_MS;

  Logger.log(
    `VerityQA API listening on http://localhost:${port}/api`,
    'Bootstrap',
  );
}

bootstrap().catch((error: unknown) => {
  Logger.error(
    'Failed to start the VerityQA API',
    error instanceof Error ? error.stack : undefined,
    'Bootstrap',
  );
  process.exitCode = 1;
});
