import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { LatencyService } from '../metrics/latency.service';
import { IdempotencyInterceptor } from './idempotency.interceptor';
import { TimeoutInterceptor } from './timeout.interceptor';

/** What applies to every request of the API. */
@Module({
  providers: [
    LatencyService,
    { provide: APP_INTERCEPTOR, useClass: TimeoutInterceptor },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
  ],
  exports: [LatencyService],
})
export class HttpModule {}
