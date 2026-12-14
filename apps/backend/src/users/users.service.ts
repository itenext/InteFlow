import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AccountUsage,
  ApiSuccess,
  DirectoryUser,
  PublicUser,
  UserWithTemporaryPassword,
} from '@inteflow/shared';
import type { Prisma, User } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import type { AuthUser } from '../auth/auth-user.js';
import { PasswordService } from '../auth/password.service.js';
import { TokenService } from '../auth/token.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { AccountLimitService } from './account-limit.service.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { ListUsersQuery } from './dto/list-users.query.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';
import { toPublicUser } from './user.mapper.js';

const EMAIL_TAKEN = 'An account with this email already exists.';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly limits: AccountLimitService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async list(query: ListUsersQuery): Promise<ApiSuccess<PublicUser[]>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Prisma.UserWhereInput = {
      ...(query.status === 'active' ? { isActive: true } : {}),
      ...(query.status === 'inactive' ? { isActive: false } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [users, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: [{ isActive: 'desc' }, { role: 'asc' }, { name: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      success: true,
      data: users.map(toPublicUser),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  /** Active teammates (id, name, role): what every signed-in user may see. */
  async directory(): Promise<DirectoryUser[]> {
    return this.prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
  }

  usage(): Promise<AccountUsage> {
    return this.limits.usage();
  }

  /** Admin sees anyone; a Team Member sees only their own account. */
  async findOne(actor: AuthUser, id: string): Promise<PublicUser> {
    if (actor.role !== 'ADMIN' && actor.id !== id) {
      // 404, not 403: do not confirm that another account exists.
      throw new NotFoundException('User not found.');
    }
    return toPublicUser(await this.getOrThrow(id));
  }

  async create(
    actor: AuthUser,
    dto: CreateUserDto,
  ): Promise<UserWithTemporaryPassword> {
    const temporaryPassword = this.passwords.generateTemporaryPassword();
    const passwordHash = await this.passwords.hash(temporaryPassword);

    try {
      const user = await this.prisma.$transaction(async (tx) => {
        await this.limits.assertCanAddActiveUser(tx);
        const created = await tx.user.create({
          data: {
            name: dto.name,
            email: dto.email,
            role: 'MEMBER',
            passwordHash,
            mustChangePassword: true,
            timezone: dto.timezone ?? null,
            ...(dto.joinedAt ? { joinedAt: new Date(dto.joinedAt) } : {}),
          },
        });
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'user.created',
            entityType: 'user',
            entityId: created.id,
            after: auditView(created),
          },
          tx,
        );
        return created;
      });
      return { user: toPublicUser(user), temporaryPassword };
    } catch (error) {
      if (isUniqueViolation(error, 'email')) {
        throw new ConflictException(EMAIL_TAKEN);
      }
      throw error;
    }
  }

  async update(
    actor: AuthUser,
    id: string,
    dto: UpdateUserDto,
  ): Promise<PublicUser> {
    const before = await this.getOrThrow(id);
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const saved = await tx.user.update({
          where: { id },
          data: {
            name: dto.name,
            email: dto.email,
            timezone: dto.timezone,
            ...(dto.joinedAt ? { joinedAt: new Date(dto.joinedAt) } : {}),
          },
        });
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'user.updated',
            entityType: 'user',
            entityId: id,
            before: auditView(before),
            after: auditView(saved),
          },
          tx,
        );
        return saved;
      });
      return toPublicUser(updated);
    } catch (error) {
      if (isUniqueViolation(error, 'email')) {
        throw new ConflictException(EMAIL_TAKEN);
      }
      throw error;
    }
  }

  async updateProfile(
    actor: AuthUser,
    dto: UpdateProfileDto,
  ): Promise<PublicUser> {
    const before = await this.getOrThrow(actor.id);
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id: actor.id },
        data: { name: dto.name, timezone: dto.timezone },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'user.profile_updated',
          entityType: 'user',
          entityId: actor.id,
          before: auditView(before),
          after: auditView(saved),
        },
        tx,
      );
      return saved;
    });
    return toPublicUser(updated);
  }

  /** Blocks sign-in and ends all sessions. History is kept. */
  async deactivate(actor: AuthUser, id: string): Promise<PublicUser> {
    const user = await this.getOrThrow(id);
    if (user.id === actor.id || user.role === 'ADMIN') {
      throw new BadRequestException('The Admin account cannot be deactivated.');
    }
    if (!user.isActive) {
      return toPublicUser(user);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id },
        data: { isActive: false, deactivatedAt: new Date() },
      });
      await this.tokens.revokeAllForUser(id, tx);
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'user.deactivated',
          entityType: 'user',
          entityId: id,
        },
        tx,
      );
      return saved;
    });
    this.realtime.disconnectUser(id);
    return toPublicUser(updated);
  }

  async reactivate(actor: AuthUser, id: string): Promise<PublicUser> {
    const user = await this.getOrThrow(id);
    if (user.isActive) {
      return toPublicUser(user);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.limits.assertCanAddActiveUser(tx);
      const saved = await tx.user.update({
        where: { id },
        data: { isActive: true, deactivatedAt: null },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'user.reactivated',
          entityType: 'user',
          entityId: id,
        },
        tx,
      );
      return saved;
    });
    return toPublicUser(updated);
  }

  /**
   * Admin issues a new temporary password (shown once). The member must
   * replace it at next sign-in; all their current sessions end.
   */
  async resetCredentials(
    actor: AuthUser,
    id: string,
  ): Promise<UserWithTemporaryPassword> {
    const user = await this.getOrThrow(id);
    if (user.id === actor.id) {
      throw new BadRequestException(
        'Use "Change password" on your profile to change your own password.',
      );
    }
    const temporaryPassword = this.passwords.generateTemporaryPassword();
    const passwordHash = await this.passwords.hash(temporaryPassword);
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id },
        data: {
          passwordHash,
          mustChangePassword: true,
          passwordChangedAt: new Date(),
        },
      });
      await this.tokens.revokeAllForUser(id, tx);
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'user.credentials_reset',
          entityType: 'user',
          entityId: id,
        },
        tx,
      );
      return saved;
    });
    return { user: toPublicUser(updated), temporaryPassword };
  }

  private async getOrThrow(id: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found.');
    }
    return user;
  }
}

/** Fields worth keeping in the audit trail (never the password hash). */
function auditView(user: User): Prisma.InputJsonValue {
  return {
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    timezone: user.timezone,
    joinedAt: user.joinedAt.toISOString(),
  };
}
