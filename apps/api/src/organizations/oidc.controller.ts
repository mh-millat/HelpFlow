import { Body, Controller, Get, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { OriginGuard } from '../auth/origin.guard';
import { OidcStartDto } from '../auth/auth.dto';
import { SESSION_COOKIE } from '../auth/auth.guard';
import { OrganizationOidcService } from './organization-oidc.service';

const OIDC_BROWSER_BINDING_COOKIE = 'helpflow_oidc_binding';

function cookie(request: Request, name: string): string {
  return (
    request.headers.cookie
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name}=`))
      ?.slice(name.length + 1) ?? ''
  );
}

@Controller('api/v1/auth/sso')
@UseGuards(OriginGuard)
export class OidcController {
  constructor(private readonly oidc: OrganizationOidcService) {}

  @Post('start')
  async start(
    @Body() body: OidcStartDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.oidc.start(body.domain, `${request.ip ?? 'unknown'}:oidc`);
    response.cookie(OIDC_BROWSER_BINDING_COOKIE, result.browserBindingToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/v1/auth/sso/callback',
      expires: new Date(Date.now() + 5 * 60_000),
    });
    return { authorizationUrl: result.authorizationUrl };
  }

  @Get('callback')
  async callback(
    @Query('state') state: string,
    @Query('code') code: string,
    @Query('error') providerError: string,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    if (providerError) {
      response.clearCookie(OIDC_BROWSER_BINDING_COOKIE, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/api/v1/auth/sso/callback',
      });
      response.redirect(302, new URL('/login?error=sso', process.env.WEB_ORIGIN).toString());
      return;
    }
    const result = await this.oidc.callback(
      state ?? '',
      code ?? '',
      cookie(request, OIDC_BROWSER_BINDING_COOKIE),
      `${request.ip ?? 'unknown'}:oidc`,
    );
    response.clearCookie(OIDC_BROWSER_BINDING_COOKIE, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/v1/auth/sso/callback',
    });
    if ('mfaRequired' in result) {
      const destination = new URL('/sso/continue', process.env.WEB_ORIGIN);
      const fragment = new URLSearchParams({
        challenge: result.challengeToken,
        enrollment: String(result.enrollmentRequired),
      });
      destination.hash = fragment.toString();
      response.redirect(302, destination.toString());
      return;
    }
    response.cookie(SESSION_COOKIE, result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      expires: result.expiresAt,
    });
    response.redirect(302, new URL('/workspace', process.env.WEB_ORIGIN).toString());
  }
}
