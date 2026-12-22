import { describe, expect, it, vi } from 'vitest';
import { BillingService } from '../src/billing/billing.service';

describe('provider-independent billing summary', () => {
  it('scopes subscription and usage to one organization and does not imply live billing', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    const groupBy = vi.fn().mockResolvedValue([{ metric: 'tickets', _sum: { quantity: 4n } }]);
    const service = new BillingService({
      billingSubscription: { findUnique },
      billingUsage: { groupBy },
    } as never);
    const result = await service.summary('org-a');
    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'org-a' } }),
    );
    expect(groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-a' }) }),
    );
    expect(result.usage).toEqual([{ metric: 'tickets', quantity: '4' }]);
    expect(result.billingProviderConfigured).toBe(false);
    expect(result.commercialTermsConfigured).toBe(false);
  });
});
