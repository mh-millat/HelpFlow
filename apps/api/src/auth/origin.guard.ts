import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';

@Injectable()
export class OriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return true;
    if (!request.headers.origin || request.headers.origin !== process.env.WEB_ORIGIN) {
      throw new ForbiddenException('Request origin is not allowed.');
    }
    return true;
  }
}
