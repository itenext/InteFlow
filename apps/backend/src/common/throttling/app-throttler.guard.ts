import { type ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

export const LOGIN_RATE_LIMIT_KEY = 'loginRateLimit';

/** Applies the strict sign-in limit to this route. */
export const LoginRateLimit = () => SetMetadata(LOGIN_RATE_LIMIT_KEY, true);

export function isLoginRoute(context: ExecutionContext): boolean {
  return (
    Reflect.getMetadata(LOGIN_RATE_LIMIT_KEY, context.getHandler()) === true
  );
}

/**
 * Global rate limiting. Sign-in attempts are counted per IP address + email,
 * so one person typing a wrong password does not lock out the whole office
 * behind the same IP. Other routes are counted per IP address.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(request: Request): Promise<string> {
    const email =
      typeof request.body?.email === 'string'
        ? request.body.email.trim().toLowerCase()
        : '';
    return email ? `${request.ip}:${email}` : (request.ip ?? 'unknown');
  }
}
