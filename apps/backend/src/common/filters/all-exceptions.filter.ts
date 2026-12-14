import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ApiError } from '@inteflow/shared';
import type { Request, Response } from 'express';

/**
 * Turns every error into the same JSON shape (ApiError).
 * Unexpected errors are logged in full on the server, but the client only
 * sees a generic message, so internal details never leak.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Something went wrong. Please try again.';
    let details: unknown;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const bodyMessage = (body as { message?: unknown }).message;
        if (Array.isArray(bodyMessage)) {
          message = 'Validation failed';
          details = bodyMessage;
        } else if (typeof bodyMessage === 'string') {
          message = bodyMessage;
        }
      }
    } else {
      this.logger.error(
        `Unhandled error on ${request.method} ${request.originalUrl}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const payload: ApiError = {
      success: false,
      error: {
        statusCode,
        code: errorCode(statusCode),
        message,
        ...(details === undefined ? {} : { details }),
      },
      path: request.originalUrl,
      timestamp: new Date().toISOString(),
    };

    response.status(statusCode).json(payload);
  }
}

function errorCode(statusCode: number): string {
  const name = HttpStatus[statusCode] as string | undefined;
  return name ?? 'ERROR';
}
