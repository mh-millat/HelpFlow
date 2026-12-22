import { describe, expect, it, vi } from 'vitest';
import { ChannelsService } from '../src/channels/channels.service';

describe('channel connection inventory', () => {
  it('scopes rows to the organization and never returns secret references/configuration', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const service = new ChannelsService({ organizationChannel: { findMany } } as never);
    expect(await service.list('org-a')).toEqual({ channels: [] });
    expect(findMany).toHaveBeenCalledWith({
      where: { organizationId: 'org-a' },
      orderBy: [{ kind: 'asc' }, { displayName: 'asc' }],
      select: {
        id: true,
        kind: true,
        provider: true,
        displayName: true,
        status: true,
        lastErrorCode: true,
        lastCheckedAt: true,
      },
    });
  });
});
