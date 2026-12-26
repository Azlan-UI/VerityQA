import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  ServiceUnavailableException,
} from '@nestjs/common';
import { throwError, timeout, type Observable } from 'rxjs';

export const REQUEST_TIMEOUT_MS = 30_000;

/** Answers instead of keeping a client waiting for ever. */
@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  intercept(_: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      timeout({
        first: REQUEST_TIMEOUT_MS,
        with: () =>
          throwError(
            () =>
              new ServiceUnavailableException(
                'The server took too long to answer. Try again.',
              ),
          ),
      }),
    );
  }
}
