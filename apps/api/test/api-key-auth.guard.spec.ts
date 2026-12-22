import { UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AuthGuard } from '../src/auth/auth.guard';
import { hashSecret } from '../src/auth/security';

const token = `hf_live_${'a'.repeat(43)}`;
function context(request: Record<string, unknown>) {
  return { switchToHttp: () => ({ getRequest: () => request }) } as never;
}
const key = {
  id: 'key-a',
  organizationId: '11111111-1111-4111-8111-111111111111',
  scopes: ['support.read'],
  revokedAt: null,
  expiresAt: new Date(Date.now() + 86_400_000),
  creator: {
    id: 'user-a',
    email: 'a@test.invalid',
    name: 'A',
    emailVerifiedAt: null,
    isPlatformOwner: false,
    status: 'ACTIVE',
  },
};

describe('organization API key authentication', () => {
  it('accepts a live key only on its organization route and records last use', async () => {
    const findUnique = vi.fn().mockResolvedValue(key);
    const update = vi.fn().mockResolvedValue({});
    const guard = new AuthGuard({ organizationApiKey: { findUnique, update } } as never);
    const request = {
      method: 'GET',
      headers: { authorization: `Bearer ${token}` },
      params: { organizationId: key.organizationId },
    };
    await expect(guard.canActivate(context(request))).resolves.toBe(true);
    expect(findUnique).toHaveBeenCalledWith({
      where: { tokenHash: hashSecret(token) },
      include: { creator: true },
    });
    expect(request.apiKey).toEqual({
      id: 'key-a',
      organizationId: key.organizationId,
      scopes: ['support.read'],
    });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'key-a' } }));
  });

  it('rejects a key used against another organization', async () => {
    const guard = new AuthGuard({
      organizationApiKey: { findUnique: vi.fn().mockResolvedValue(key), update: vi.fn() },
    } as never);
    const request = {
      method: 'GET',
      headers: { authorization: `Bearer ${token}` },
      params: { organizationId: '22222222-2222-4222-8222-222222222222' },
    };
    await expect(guard.canActivate(context(request))).rejects.toThrow(UnauthorizedException);
  });
});
