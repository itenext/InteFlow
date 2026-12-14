import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { AccessTokenPayload, AuthUser } from './auth-user.js';
import { TokenService } from './token.service.js';

export interface SessionUser {
  user: AuthUser;
  payload: AccessTokenPayload;
}

/**
 * Turns an access token into the signed-in user, or null. The user is
 * re-read from the database, so a deactivated account or a changed
 * password takes effect immediately. Used by the HTTP guard and the
 * realtime gateway, so both apply exactly the same rules.
 */
@Injectable()
export class SessionUserService {
  constructor(
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
  ) {}

  async fromAccessToken(token: string): Promise<SessionUser | null> {
    const payload = await this.tokens.verifyAccessToken(token);
    if (!payload) return null;

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        mustChangePassword: true,
        passwordChangedAt: true,
      },
    });
    // Tokens issued before the last password change are no longer valid.
    const issuedAtMs = payload.iat * 1000;
    if (
      !user ||
      !user.isActive ||
      issuedAtMs < Math.floor(user.passwordChangedAt.getTime() / 1000) * 1000
    ) {
      return null;
    }
    return {
      payload,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
      },
    };
  }
}
