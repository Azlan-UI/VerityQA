import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { concatMap, type Observable } from 'rxjs';
import type { AuthUser } from '../auth/auth.types';
import { CacheService } from '../common/redis/cache.service';
import { overviewKey } from './reports.service';

/** After any change of a user, their dashboard is worked out again. */
@Injectable()
export class OverviewCacheInterceptor implements NestInterceptor {
  constructor(private readonly cache: CacheService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const { method, user } = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();
    if (method === 'GET' || !user) return next.handle();
    return next.handle().pipe(
      concatMap(async (result: unknown) => {
        await this.cache.forget(overviewKey(user.id));
        return result;
      }),
    );
  }
}
