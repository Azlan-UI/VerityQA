import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { IORedisInstrumentation } from '@opentelemetry/instrumentation-ioredis';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { NodeSDK } from '@opentelemetry/sdk-node';

/**
 * OpenTelemetry traces of requests, SQL and Redis commands, only when
 * OTEL_EXPORTER_OTLP_ENDPOINT names a collector. This file must be imported
 * before anything that it measures.
 */
export function startTracing(serviceName: string): void {
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT) return;
  const sdk = new NodeSDK({
    serviceName: process.env.OTEL_SERVICE_NAME || serviceName,
    traceExporter: new OTLPTraceExporter(),
    instrumentations: [
      new HttpInstrumentation({
        // Tested applications and their addresses stay out of the traces.
        ignoreOutgoingRequestHook: () => true,
      }),
      new ExpressInstrumentation(),
      // Neither records the values, which can hold private data.
      new PgInstrumentation({ enhancedDatabaseReporting: false }),
      new IORedisInstrumentation({
        dbStatementSerializer: (command) => command,
      }),
    ],
  });
  sdk.start();
  process.once('beforeExit', () => void sdk.shutdown());
}
