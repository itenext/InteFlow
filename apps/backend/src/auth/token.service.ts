import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '@inteflow/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import type { Env } from '../config/env.validation.js';
import type { AccessTokenPayload } from './auth-user.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

export interface RequestMeta {
  userAgent?: string;
  ipAddress?: string;
}

export type RotateResult =
  | { ok: true; userId: string; refresh: IssuedRefreshToken }
  | { ok: false; reason: 'unknown' | 'expired' | 'reused' };

/**
 * Access tokens: short-lived signed JWTs (kept in browser memory).
 * Refresh tokens: random values in an httpOnly cookie; only their SHA-256
 * hash is stored. Every refresh rotates the token. Presenting a token that
 * was already rotated or revoked revokes its whole family, because it means
 * the token was copied.
 */
@Injectable()
export class TokenService {
  private readonly logger = new Logger(TokenService.name);

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  get accessTtlSeconds(): number {
    return this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
  }

  signAccessToken(user: { id: string; role: Role }): Promise<string> {
    return this.jwt.signAsync({ sub: user.id, role: user.role });
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload | null> {
    try {
      return await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      return null;
    }
  }

  async issueRefreshToken(
    userId: string,
    rememberMe: boolean,
    meta: RequestMeta,
  ): Promise<IssuedRefreshToken> {
    const days = rememberMe
      ? this.config.get('REFRESH_TOKEN_REMEMBER_DAYS', { infer: true })
      : this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    return this.createRefreshToken(
      userId,
      randomUUID(),
      new Date(Date.now() + days * DAY_MS),
      meta,
    );
  }

  /** Exchanges a refresh token for a new one (sliding expiry, same family). */
  async rotate(token: string, meta: RequestMeta): Promise<RotateResult> {
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!existing) {
      return { ok: false, reason: 'unknown' };
    }

    if (existing.revokedAt) {
      await this.revokeFamily(existing.familyId);
      await this.audit.record({
        actorId: existing.userId,
        action: 'auth.refresh_token_reuse',
        entityType: 'user',
        entityId: existing.userId,
        metadata: { familyId: existing.familyId, ...meta },
      });
      this.logger.warn(
        `Refresh token reuse detected for user ${existing.userId}; session family revoked`,
      );
      return { ok: false, reason: 'reused' };
    }

    if (existing.expiresAt.getTime() <= Date.now()) {
      return { ok: false, reason: 'expired' };
    }

    const lifetimeMs =
      existing.expiresAt.getTime() - existing.createdAt.getTime();
    const next = await this.prisma.$transaction(async (tx) => {
      // Revoke only if still active: two parallel refreshes cannot both win.
      const revoked = await tx.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (revoked.count === 0) {
        return null;
      }
      const issued = await this.createRefreshToken(
        existing.userId,
        existing.familyId,
        new Date(Date.now() + lifetimeMs),
        meta,
        tx,
      );
      await tx.refreshToken.update({
        where: { id: existing.id },
        data: { replacedById: issued.id },
      });
      return issued;
    });

    if (!next) {
      return { ok: false, reason: 'reused' };
    }
    return {
      ok: true,
      userId: existing.userId,
      refresh: { token: next.token, expiresAt: next.expiresAt },
    };
  }

  /** Revokes the session that owns this refresh token (sign out). */
  async revokeByToken(token: string): Promise<string | null> {
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!existing) return null;
    await this.revokeFamily(existing.familyId);
    return existing.userId;
  }

  /** Signs the user out everywhere. */
  async revokeAllForUser(
    userId: string,
    db: Pick<PrismaService, 'refreshToken'> = this.prisma,
  ): Promise<void> {
    await db.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async createRefreshToken(
    userId: string,
    familyId: string,
    expiresAt: Date,
    meta: RequestMeta,
    db: Pick<PrismaService, 'refreshToken'> = this.prisma,
  ) {
    const token = randomBytes(48).toString('base64url');
    const row = await db.refreshToken.create({
      data: {
        userId,
        familyId,
        tokenHash: hashToken(token),
        expiresAt,
        userAgent: meta.userAgent?.slice(0, 500),
        ipAddress: meta.ipAddress,
      },
    });
    return { id: row.id, token, expiresAt };
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
