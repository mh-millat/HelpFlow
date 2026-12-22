import type { User } from '../generated/prisma/client';
import type { Request } from 'express';

export type AuthenticatedUser = Pick<
  User,
  'id' | 'email' | 'name' | 'emailVerifiedAt' | 'isPlatformOwner'
>;

export interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
  sessionId: string;
  apiKey?: { id: string; organizationId: string; scopes: string[] };
}
