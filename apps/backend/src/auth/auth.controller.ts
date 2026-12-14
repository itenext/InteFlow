import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  CLIENT_HEADER,
  CLIENT_HEADER_VALUE,
  type AuthSession,
  type PublicUser,
} from '@inteflow/shared';
import type { CookieOptions, Request, Response } from 'express';
import { LoginRateLimit } from '../common/throttling/app-throttler.guard.js';
import type { Env } from '../config/env.validation.js';
import type { AuthUser } from './auth-user.js';
import { AuthService, type SessionWithRefresh } from './auth.service.js';
import { AllowPasswordChangePending } from './decorators/allow-password-change-pending.decorator.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import { Public } from './decorators/public.decorator.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import type { RequestMeta } from './token.service.js';

export const REFRESH_COOKIE = 'inteflow_rt';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Public()
  @LoginRateLimit()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Sign in',
    description:
      'Returns an access token and sets the refresh token as an httpOnly cookie. Limited attempts per IP + email.',
  })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    const result = await this.auth.login(
      dto.email,
      dto.password,
      dto.rememberMe ?? false,
      requestMeta(req),
    );
    return this.respondWithSession(res, result);
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get a new access token',
    description:
      'Uses the refresh-token cookie, rotates it and returns a new access token. Requires the x-inteflow-client header.',
  })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    assertClientHeader(req);
    try {
      const result = await this.auth.refresh(
        req.cookies?.[REFRESH_COOKIE],
        requestMeta(req),
      );
      return this.respondWithSession(res, result);
    } catch (error) {
      res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign out this device' })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ signedOut: true }> {
    assertClientHeader(req);
    await this.auth.logout(req.cookies?.[REFRESH_COOKIE]);
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
    return { signedOut: true };
  }

  @AllowPasswordChangePending()
  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'The signed-in user' })
  me(@CurrentUser() user: AuthUser): Promise<PublicUser> {
    return this.auth.me(user);
  }

  @AllowPasswordChangePending()
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Change your password',
    description:
      'Signs out every other device and returns a new session for this one.',
  })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    const result = await this.auth.changePassword(
      user,
      dto.currentPassword,
      dto.newPassword,
      requestMeta(req),
    );
    return this.respondWithSession(res, result);
  }

  private respondWithSession(
    res: Response,
    { session, refresh }: SessionWithRefresh,
  ): AuthSession {
    res.cookie(REFRESH_COOKIE, refresh.token, {
      ...this.cookieOptions(),
      expires: refresh.expiresAt,
    });
    return session;
  }

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.get('COOKIE_SECURE', { infer: true }),
      sameSite: 'strict',
      path: '/',
    };
  }
}

function requestMeta(req: Request): RequestMeta {
  return { userAgent: req.get('user-agent'), ipAddress: req.ip };
}

/**
 * Cookie-authenticated routes also require a custom header. Browsers do not
 * let other sites add it, which blocks cross-site request forgery.
 */
function assertClientHeader(req: Request): void {
  if (req.get(CLIENT_HEADER) !== CLIENT_HEADER_VALUE) {
    throw new ForbiddenException('Missing client header.');
  }
}
