import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthSession, PublicUser } from '@inteflow/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { toPublicUser } from '../users/user.mapper.js';
import type { AuthUser } from './auth-user.js';
import { PasswordService } from './password.service.js';
import {
  TokenService,
  type IssuedRefreshToken,
  type RequestMeta,
} from './token.service.js';

export interface SessionWithRefresh {
  session: AuthSession;
  refresh: IssuedRefreshToken;
}

const INVALID_CREDENTIALS = 'Invalid email or password.';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  async login(
    email: string,
    password: string,
    rememberMe: boolean,
    meta: RequestMeta,
  ): Promise<SessionWithRefresh> {
    const user = await this.prisma.user.findUnique({ where: { email } });

    const valid = user
      ? await this.passwords.verify(user.passwordHash, password)
      : await this.passwords.verifyAgainstDummy(password);

    if (!user || !valid) {
      await this.audit.record({
        actorId: user?.id ?? null,
        action: 'auth.login_failed',
        entityType: 'user',
        entityId: user?.id ?? null,
        metadata: { email, ...meta },
      });
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    // Checked only after the password, so this does not reveal which emails exist.
    if (!user.isActive) {
      throw new ForbiddenException(
        'This account is deactivated. Please contact your Admin.',
      );
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    const refresh = await this.tokens.issueRefreshToken(
      user.id,
      rememberMe,
      meta,
    );
    await this.audit.record({
      actorId: user.id,
      action: 'auth.login',
      entityType: 'user',
      entityId: user.id,
      metadata: { rememberMe, ...meta },
    });

    return {
      session: await this.buildSession(toPublicUser(updated)),
      refresh,
    };
  }

  async refresh(
    refreshToken: string | undefined,
    meta: RequestMeta,
  ): Promise<SessionWithRefresh> {
    if (!refreshToken) {
      throw new UnauthorizedException('Please sign in to continue.');
    }
    const result = await this.tokens.rotate(refreshToken, meta);
    if (!result.ok) {
      throw new UnauthorizedException(
        'Your session has expired. Please sign in again.',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: result.userId },
    });
    if (!user || !user.isActive) {
      await this.tokens.revokeAllForUser(result.userId);
      throw new UnauthorizedException(
        'Your session has expired. Please sign in again.',
      );
    }

    return {
      session: await this.buildSession(toPublicUser(user)),
      refresh: result.refresh,
    };
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const userId = await this.tokens.revokeByToken(refreshToken);
    if (userId) {
      await this.audit.record({
        actorId: userId,
        action: 'auth.logout',
        entityType: 'user',
        entityId: userId,
      });
    }
  }

  async me(actor: AuthUser): Promise<PublicUser> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: actor.id },
    });
    return toPublicUser(user);
  }

  /**
   * Changes the signed-in user's password, ends every other session and
   * returns a fresh session for this device.
   */
  async changePassword(
    actor: AuthUser,
    currentPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ): Promise<SessionWithRefresh> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: actor.id },
    });
    if (!(await this.passwords.verify(user.passwordHash, currentPassword))) {
      throw new BadRequestException('Your current password is not correct.');
    }
    if (newPassword === currentPassword) {
      throw new BadRequestException(
        'The new password must be different from the current one.',
      );
    }
    const emailName = user.email.split('@')[0]!;
    if (
      emailName.length >= 4 &&
      newPassword.toLowerCase().includes(emailName)
    ) {
      throw new BadRequestException(
        'The new password must not contain your email name.',
      );
    }

    const passwordHash = await this.passwords.hash(newPassword);
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          mustChangePassword: false,
          passwordChangedAt: new Date(),
        },
      });
      await this.tokens.revokeAllForUser(user.id, tx);
      await this.audit.record(
        {
          actorId: user.id,
          action: 'auth.password_changed',
          entityType: 'user',
          entityId: user.id,
          metadata: { wasTemporary: user.mustChangePassword },
        },
        tx,
      );
      return saved;
    });

    const refresh = await this.tokens.issueRefreshToken(user.id, false, meta);
    return { session: await this.buildSession(toPublicUser(updated)), refresh };
  }

  private async buildSession(user: PublicUser): Promise<AuthSession> {
    return {
      accessToken: await this.tokens.signAccessToken(user),
      expiresIn: this.tokens.accessTtlSeconds,
      user,
    };
  }
}
