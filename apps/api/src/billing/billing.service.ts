import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(organizationId: string) {
    const periodStart = new Date(Date.now() - 30 * 86_400_000);
    const [subscription, rows] = await Promise.all([
      this.prisma.billingSubscription.findUnique({
        where: { organizationId },
        include: { plan: { select: { code: true, displayName: true, entitlements: true } } },
      }),
      this.prisma.billingUsage.groupBy({
        by: ['metric'],
        where: { organizationId, occurredAt: { gte: periodStart } },
        _sum: { quantity: true },
      }),
    ]);
    return {
      subscription: subscription
        ? {
            status: subscription.status,
            plan: subscription.plan,
            periodStart: subscription.periodStart,
            periodEnd: subscription.periodEnd,
            cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
          }
        : {
            status: 'UNCONFIGURED',
            plan: null,
            periodStart: null,
            periodEnd: null,
            cancelAtPeriodEnd: false,
          },
      usage: rows.map((row) => ({ metric: row.metric, quantity: String(row._sum.quantity ?? 0n) })),
      usageWindow: { from: periodStart, through: new Date() },
      billingProviderConfigured: false,
      commercialTermsConfigured: false,
    };
  }
}
