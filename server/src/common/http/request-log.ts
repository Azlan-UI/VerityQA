import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { usesJsonLog } from '../create-logger';
import type { AuthUser } from '../../auth/auth.types';
import type { LatencyService } from '../metrics/latency.service';

const HEADER = 'X-Request-Id';
const logger = new Logger('Request');

/**
 * Gives every request an ID, writes one line when it ends and counts its time.
 * The line holds no query, header or body, since those can hold private data.
 */
export function logRequests(latency: LatencyService) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const start = performance.now();
    const given = req.get(HEADER);
    const requestId =
      given && /^[\w-]{8,64}$/.test(given) ? given : randomUUID();
    res.setHeader(HEADER, requestId);
    res.on('finish', () => {
      const ms = Math.round((performance.now() - start) * 10) / 10;
      const route = (req.route as { path?: unknown } | undefined)?.path;
      if (typeof route === 'string') {
        latency.record(`${req.method} ${route}`, ms, res.statusCode >= 500);
      }
      const line = {
        requestId,
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        ms,
        userId: (req.user as AuthUser | undefined)?.id,
      };
      const message = usesJsonLog()
        ? line
        : `${line.method} ${line.path} ${line.status} ${ms} ms ${requestId}`;
      if (res.statusCode >= 500) logger.error(message);
      // Asked every few seconds by the load balancer.
      else if (!line.path.startsWith('/api/health')) logger.log(message);
    });
    next();
  };
}
