import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import compression from 'compression';
import type { Express } from 'express';
import { constants } from 'node:zlib';
import { checkCookieOrigin } from './auth/session-cookie';
import { getAllowedOrigins } from './common/http/allowed-origins';
import { logRequests } from './common/http/request-log';
import { LatencyService } from './common/metrics/latency.service';

export function configureApp(app: INestApplication): void {
  // How many proxies stand in front. Without this, everyone behind a load
  // balancer would share one rate limit.
  const proxies = Number(process.env.TRUST_PROXY ?? 0);
  (app.getHttpAdapter().getInstance() as Express).set('trust proxy', proxies);

  app.setGlobalPrefix('api');
  app.use(logRequests(app.get(LatencyService, { strict: false })));
  // Brotli where the browser supports it. The highest quality is too slow for
  // answers that are made for every request.
  app.use(
    compression({
      brotli: { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } },
    }),
  );
  app.use(checkCookieOrigin);
  app.enableCors({ origin: getAllowedOrigins(), credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
}
