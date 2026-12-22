import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ApiKeysService } from '../src/api-keys/api-keys.service';

describe('organization API keys', () => {
  it('stores only a digest, returns the secret once, and scopes the key to the organization', async () => {
    const create = vi.fn().mockImplementation(({ data }) => ({
      id: 'key-1',
      name: data.name,
      prefix: data.prefix,
      scopes: data.scopes,
      expiresAt: data.expiresAt,
      createdAt: new Date(),
    }));
    const auditCreate = vi.fn().mockResolvedValue({});
    const service = new ApiKeysService({
      $transaction: (operation: (tx: unknown) => unknown) =>
        operation({ organizationApiKey: { create }, auditEvent: { create: auditCreate } }),
    } as never);
    const result = await service.create(
      'org-a',
      'user-a',
      'integration',
      ['support.read'],
      new Date(Date.now() + 86_400_000).toISOString(),
    );
    expect(result.secret).toMatch(/^hf_live_/);
    expect(create.mock.calls[0][0].data.tokenHash).not.toBe(result.secret);
    expect(create.mock.calls[0][0].data).toMatchObject({
      organizationId: 'org-a',
      createdByUserId: 'user-a',
      scopes: ['support.read'],
    });
    expect(result.key).not.toHaveProperty('tokenHash');
    expect(auditCreate).toHaveBeenCalledOnce();
  });

  it('rejects expired and unsupported scopes', async () => {
    const service = new ApiKeysService({} as never);
    await expect(
      service.create('org-a', 'user-a', 'x', ['support.read'], new Date(0).toISOString()),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.create(
        'org-a',
        'user-a',
        'x',
        ['ownership.transfer'],
        new Date(Date.now() + 86_400_000).toISOString(),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('revokes only within the provided organization', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const auditCreate = vi.fn().mockResolvedValue({});
    const service = new ApiKeysService({
      $transaction: (operation: (tx: unknown) => unknown) =>
        operation({ organizationApiKey: { updateMany }, auditEvent: { create: auditCreate } }),
    } as never);
    await service.revoke('org-a', 'key-a', 'user-a');
    expect(updateMany.mock.calls[0][0].where).toEqual({
      id: 'key-a',
      organizationId: 'org-a',
      revokedAt: null,
    });
    expect(auditCreate).toHaveBeenCalledOnce();
  });

  it('does not audit or report success when a scoped revoke does not find a live key', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const auditCreate = vi.fn();
    const service = new ApiKeysService({
      $transaction: (operation: (tx: unknown) => unknown) =>
        operation({ organizationApiKey: { updateMany }, auditEvent: { create: auditCreate } }),
    } as never);
    await expect(service.revoke('org-a', 'foreign-key', 'user-a')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(auditCreate).not.toHaveBeenCalled();
  });

  it('atomically revokes a prior key and issues a replacement with the same scopes', async () => {
    const previous = { id: 'old-key', name: 'integration', scopes: ['support.read'] };
    const findFirst = vi.fn().mockResolvedValue(previous);
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const create = vi
      .fn()
      .mockImplementation(({ data }) => ({ ...data, id: 'new-key', createdAt: new Date() }));
    const auditCreate = vi.fn().mockResolvedValue({});
    const tx = {
      organizationApiKey: { findFirst, updateMany, create },
      auditEvent: { create: auditCreate },
    };
    const prisma = { $transaction: (operation: (tx: typeof tx) => unknown) => operation(tx) };
    const service = new ApiKeysService(prisma as never);
    const result = await service.rotate(
      'org-a',
      'old-key',
      'user-a',
      new Date(Date.now() + 86_400_000).toISOString(),
    );
    expect(result).toMatchObject({ revokedKeyId: 'old-key', key: { id: 'new-key' } });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'old-key', organizationId: 'org-a', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(create.mock.calls[0][0].data).toMatchObject({
      organizationId: 'org-a',
      createdByUserId: 'user-a',
      scopes: ['support.read'],
    });
    expect(auditCreate).toHaveBeenCalledOnce();
  });
});
