import {
  BadRequestException,
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { from, lastValueFrom, type Observable } from 'rxjs';
import type { AuthUser } from '../../auth/auth.types';
import { RedisService } from '../redis/redis.service';

const RUNNING_SECONDS = 60;
const KEPT_SECONDS = 24 * 60 * 60;

interface Stored {
  request: string;
  /** Missing while the first request is still running. */
  response?: { body?: unknown };
}

/**
 * A POST that is sent again with the same Idempotency-Key gets the first
 * answer, so a repeated click or a lost answer cannot create two things.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly redis: RedisService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { user?: AuthUser }>();
    const id = req.get('Idempotency-Key');
    // Answers of public routes hold tokens, which must not be stored.
    if (req.method !== 'POST' || !id || !req.user) return next.handle();
    if (!/^[\w-]{16,100}$/.test(id)) {
      throw new BadRequestException(
        'Idempotency-Key must have 16 to 100 letters, digits, - or _',
      );
    }
    const key = `idempotency:${req.user.id}:${id}`;
    return from(this.runOnce(key, req, http.getResponse<Response>(), next));
  }

  private async runOnce(
    key: string,
    req: Request,
    res: Response,
    next: CallHandler,
  ): Promise<unknown> {
    const request = createHash('sha256')
      .update(
        JSON.stringify([
          req.originalUrl,
          req.get('content-length'),
          req.body ?? null,
        ]),
      )
      .digest('hex');
    const isFirst = await this.redis.try((redis) =>
      redis
        .multi()
        .set(key, JSON.stringify({ request }), 'EX', RUNNING_SECONDS, 'NX')
        .get(key)
        .exec(),
    );
    // Without Redis, a repeated request cannot be recognised.
    if (!isFirst) return lastValueFrom(next.handle());
    if (isFirst[0][1] !== 'OK') {
      const stored = JSON.parse(isFirst[1][1] as string) as Stored;
      if (stored.request !== request) {
        throw new UnprocessableEntityException(
          'This Idempotency-Key was used for another request',
        );
      }
      if (!stored.response) {
        throw new ConflictException('This request is still being processed');
      }
      res.setHeader('Idempotency-Replayed', 'true');
      return stored.response.body;
    }

    try {
      const body: unknown = await lastValueFrom(next.handle());
      const stored: Stored = { request, response: { body } };
      await this.redis.try((redis) =>
        redis.set(key, JSON.stringify(stored), 'EX', KEPT_SECONDS),
      );
      return body;
    } catch (error) {
      // Nothing was made, so the same request may be tried again.
      await this.redis.try((redis) => redis.del(key));
      throw error;
    }
  }
}
