import { INestApplication, ValidationPipe } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ApiExceptionFilter } from './common/api-exception.filter';
import type { ApiEnvironment } from './config/environment';
import { PrismaService } from './database/prisma.service';

export function configureApplication(
  app: INestApplication,
  environment: ApiEnvironment,
  prisma: PrismaService,
): void {
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (environment.NODE_ENV === 'production') {
      response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use((request: Request, response: Response, next: NextFunction) => {
    if (!request.path.startsWith('/api/v1/widget')) return next();
    const origin = request.headers.origin;
    if (!origin || origin === environment.WEB_ORIGIN) return next();
    let hostname: string;
    try {
      const url = new URL(origin);
      if (url.origin !== origin || url.username || url.password || url.pathname !== '/')
        return response.status(403).end();
      if (environment.NODE_ENV === 'production' && url.protocol !== 'https:')
        return response.status(403).end();
      hostname = url.hostname.toLowerCase();
    } catch {
      return response.status(403).end();
    }
    void prisma.organizationDomain
      .findFirst({
        where: {
          domain: hostname,
          verifiedAt: { not: null },
          organization: { is: { deletedAt: null } },
        },
        select: { id: true },
      })
      .then((domain) => {
        if (!domain) return response.status(403).end();
        response.setHeader('Access-Control-Allow-Origin', origin);
        response.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
        response.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type');
        response.setHeader('Access-Control-Max-Age', '300');
        response.vary('Origin');
        if (request.method === 'OPTIONS') return response.status(204).end();
        next();
      })
      .catch(() => response.status(503).end());
  });
  app.enableCors({
    origin: environment.WEB_ORIGIN,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
}
