import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthUser } from '../auth-user.js';
import { ALLOW_PASSWORD_CHANGE_PENDING_KEY } from '../decorators/allow-password-change-pending.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { SessionUserService } from '../session-user.service.js';

/**
 * Global guard: every route needs a valid access token unless it is @Public().
 * The user is re-read from the database on every request, so a deactivated
 * account or a changed password takes effect immediately.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionUserService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();
    const token = bearerToken(request);
    if (!token) {
      throw new UnauthorizedException('Please sign in to continue.');
    }

    const session = await this.sessions.fromAccessToken(token);
    if (!session) {
      throw new UnauthorizedException('Your session has expired.');
    }
    const { user } = session;

    if (
      user.mustChangePassword &&
      !this.reflector.getAllAndOverride<boolean>(
        ALLOW_PASSWORD_CHANGE_PENDING_KEY,
        targets,
      )
    ) {
      throw new ForbiddenException(
        'Please change your temporary password first.',
      );
    }

    request.user = user;
    return true;
  }
}

function bearerToken(request: Request): string | null {
  const header = request.headers.authorization;
  if (!header) return null;
  const [scheme, value] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && value ? value : null;
}
