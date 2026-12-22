import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthGuard, SESSION_COOKIE } from './auth.guard';
import { AuthService } from './auth.service';
import { CurrentUser } from './current-user.decorator';
import {
  EmailTokenDto,
  DisableMfaDto,
  ForgotPasswordDto,
  LoginDto,
  MfaChallengeDto,
  MfaEnrollmentDto,
  RequiredMfaEnrollmentDto,
  RegisterDto,
  ResetPasswordDto,
  UpdateProfileDto,
} from './auth.dto';
import type { AuthenticatedRequest, AuthenticatedUser } from './auth.types';
import { OriginGuard } from './origin.guard';

const DEV_INBOX_COOKIE = 'helpflow_dev_inbox';

@Controller('api/v1/auth')
@UseGuards(OriginGuard)
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  async register(
    @Body() body: RegisterDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.register(body, `${request.ip ?? 'unknown'}:register`);
    if (process.env.NODE_ENV !== 'production') {
      const scopeToken = await this.auth.createDevInboxScope(body.email);
      response.cookie(DEV_INBOX_COOKIE, scopeToken, {
        httpOnly: true,
        secure: false,
        sameSite: 'strict',
        path: '/',
        maxAge: 30 * 60 * 1000,
      });
    }
    return result;
  }

  @Post('verify-email')
  @HttpCode(200)
  verifyEmail(@Body() body: EmailTokenDto, @Req() request: Request) {
    return this.auth.verifyEmail(body.email, body.token, `${request.ip ?? 'unknown'}:verify`);
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.login(
      body.email,
      body.password,
      `${request.ip ?? 'unknown'}:login`,
    );
    if ('mfaRequired' in result) return result;
    response.cookie(SESSION_COOKIE, result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      expires: result.expiresAt,
    });
    return { user: result.user };
  }

  @Post('mfa/login/verify')
  @HttpCode(200)
  async verifyMfaLogin(
    @Body() body: MfaChallengeDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.verifyMfaChallenge(
      body.challengeToken,
      body.code,
      `${request.ip ?? 'unknown'}:mfa-login`,
    );
    response.cookie(SESSION_COOKIE, result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      expires: result.expiresAt,
    });
    return { user: result.user };
  }

  @Post('mfa/required-enrollment/start')
  @HttpCode(200)
  requiredMfaEnrollmentStart(@Body() body: RequiredMfaEnrollmentDto, @Req() request: Request) {
    return this.auth.startRequiredMfaEnrollment(
      body.challengeToken,
      `${request.ip ?? 'unknown'}:mfa-required-start`,
    );
  }

  @Post('mfa/required-enrollment/confirm')
  @HttpCode(200)
  async requiredMfaEnrollmentConfirm(
    @Body() body: MfaChallengeDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.finishRequiredMfaEnrollment(
      body.challengeToken,
      body.code,
      `${request.ip ?? 'unknown'}:mfa-required-confirm`,
    );
    response.cookie(SESSION_COOKIE, result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      expires: result.expiresAt,
    });
    return { user: result.user, recoveryCodes: result.recoveryCodes };
  }

  @Get('mfa')
  @UseGuards(AuthGuard)
  mfaStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.mfaStatus(user.id);
  }

  @Post('mfa/enrollment/start')
  @UseGuards(AuthGuard)
  startMfaEnrollment(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.startMfaEnrollment(user.id, user.email);
  }

  @Post('mfa/enrollment/confirm')
  @UseGuards(AuthGuard)
  confirmMfaEnrollment(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: MfaEnrollmentDto,
    @Req() request: Request,
  ) {
    return this.auth.confirmMfaEnrollment(
      user.id,
      body.code,
      `${request.ip ?? 'unknown'}:mfa-enroll-confirm:${user.id}`,
    );
  }

  @Post('mfa/disable')
  @UseGuards(AuthGuard)
  async disableMfa(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: DisableMfaDto,
    @Res({ passthrough: true }) response: Response,
    @Req() request: Request,
  ) {
    const result = await this.auth.disableMfa(
      user.id,
      body.password,
      body.code,
      `${request.ip ?? 'unknown'}:mfa-disable:${user.id}`,
    );
    response.clearCookie(SESSION_COOKIE, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
    });
    return result;
  }

  @Post('logout')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  async logout(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.logout(request.sessionId);
    response.clearCookie(SESSION_COOKIE, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
    });
    return result;
  }

  @Get('sessions')
  @UseGuards(AuthGuard)
  sessions(@Req() request: AuthenticatedRequest) {
    return this.auth.sessions(request.user.id, request.sessionId);
  }

  @Post('sessions/:sessionId/revoke')
  @UseGuards(AuthGuard)
  revokeSession(
    @Req() request: AuthenticatedRequest,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    return this.auth.revokeSession(request.user.id, sessionId);
  }

  @Post('forgot-password')
  @HttpCode(200)
  async forgotPassword(
    @Body() body: ForgotPasswordDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.forgotPassword(body.email, `${request.ip ?? 'unknown'}:forgot`);
    if (process.env.NODE_ENV !== 'production') {
      const scopeToken = await this.auth.createDevInboxScope(body.email);
      response.cookie(DEV_INBOX_COOKIE, scopeToken, {
        httpOnly: true,
        secure: false,
        sameSite: 'strict',
        path: '/',
        maxAge: 30 * 60 * 1000,
      });
    }
    return result;
  }

  @Get('dev-emails')
  devEmails(@Req() request: Request) {
    if (process.env.NODE_ENV === 'production') {
      throw new NotFoundException();
    }
    const readCookie = (name: string): string | undefined => {
      const encoded = request.headers.cookie
        ?.split(';')
        .map((part) => part.trim())
        .find((part) => part.startsWith(`${name}=`))
        ?.slice(name.length + 1);
      if (!encoded) return undefined;
      try {
        return decodeURIComponent(encoded);
      } catch {
        return undefined;
      }
    };
    return this.auth.listDevEmails(readCookie(DEV_INBOX_COOKIE), readCookie(SESSION_COOKIE));
  }

  @Post('reset-password')
  @HttpCode(200)
  resetPassword(@Body() body: ResetPasswordDto, @Req() request: Request) {
    return this.auth.resetPassword(
      body.email,
      body.token,
      body.password,
      `${request.ip ?? 'unknown'}:reset`,
    );
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUser() user: AuthenticatedUser) {
    return {
      user: { ...user, emailVerified: Boolean(user.emailVerifiedAt), emailVerifiedAt: undefined },
    };
  }

  @Post('profile')
  @UseGuards(AuthGuard)
  updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() body: UpdateProfileDto) {
    return this.auth.updateProfile(user.id, body.name);
  }
}
