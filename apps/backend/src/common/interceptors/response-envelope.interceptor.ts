import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { ApiSuccess } from '@inteflow/shared';
import { map, type Observable } from 'rxjs';

/**
 * Wraps every successful response as { success: true, data }.
 * Handlers that already return a full envelope (for example with
 * pagination meta) are passed through unchanged.
 */
@Injectable()
export class ResponseEnvelopeInterceptor<T> implements NestInterceptor<
  T,
  ApiSuccess<T>
> {
  intercept(
    _context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiSuccess<T>> {
    return next.handle().pipe(
      map((body) => {
        if (isEnvelope<T>(body)) {
          return body;
        }
        return { success: true, data: body };
      }),
    );
  }
}

function isEnvelope<T>(body: unknown): body is ApiSuccess<T> {
  return (
    typeof body === 'object' &&
    body !== null &&
    (body as { success?: unknown }).success === true &&
    'data' in body
  );
}
