import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { hashSecret } from './security';
import type { AuthenticatedRequest } from './auth.types';

export const SESSION_COOKIE = 'helpflow_session';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const encodedToken = request.headers.cookie
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
      ?.slice(SESSION_COOKIE.length + 1);
    if (!encodedToken) {
      const authorization = request.headers.authorization;
      let token = '';
      if (typeof authorization === 'string' && authorization.startsWith('Bearer hf_live_'))
        token = authorization.slice('Bearer '.length);
      const rawOrganizationId =
        typeof request.params.organizationId === 'string' ? request.params.organizationId : '';
      if (!token || !/^[0-9a-f-]{36}$/i.test(rawOrganizationId ?? ''))
        throw new UnauthorizedException('Authentication required.');
      const key = await this.prisma.organizationApiKey.findUnique({
        where: { tokenHash: hashSecret(token) },
        include: { creator: true },
      });
      if (
        !key ||
        key.revokedAt ||
        (key.expiresAt && key.expiresAt <= new Date()) ||
        key.organizationId !== rawOrganizationId ||
        key.creator.status !== 'ACTIVE'
      )
        throw new UnauthorizedException('API key is invalid or expired.');
      await this.prisma.organizationApiKey.update({
        where: { id: key.id },
        data: { lastUsedAt: new Date() },
      });
      request.user = {
        id: key.creator.id,
        email: key.creator.email,
        name: key.creator.name,
        emailVerifiedAt: key.creator.emailVerifiedAt,
        isPlatformOwner: key.creator.isPlatformOwner,
      };
      request.sessionId = '';
      request.apiKey = { id: key.id, organizationId: key.organizationId, scopes: key.scopes };
      return true;
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const origin = request.headers.origin;
      if (!origin || origin !== process.env.WEB_ORIGIN) {
        throw new UnauthorizedException('Request origin is not allowed.');
      }
    }
    let token: string;
    try {
      token = decodeURIComponent(encodedToken);
    } catch {
      throw new UnauthorizedException('Session is invalid or expired.');
    }

    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashSecret(token) },
      include: { user: true },
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.user.status !== 'ACTIVE'
    ) {
      throw new UnauthorizedException('Session is invalid or expired.');
    }
    request.user = {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      emailVerifiedAt: session.user.emailVerifiedAt,
      isPlatformOwner: session.user.isPlatformOwner,
    };
    request.sessionId = session.id;
    return true;
  }
}
