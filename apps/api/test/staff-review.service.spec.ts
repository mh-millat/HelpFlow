import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AiReviewFeature, AiReviewStatus, OrganizationRole } from '../src/generated/prisma/enums';
import { StaffReviewService } from '../src/ai/staff-review.service';

const organizationId = 'deafc5d0-cc70-466e-a330-3a9e60e1c36a';
const ticketId = 'e72aab84-a2d4-43c4-a56f-c69cf8621079';
const reviewId = '6d80f158-1bb0-4ae6-820b-76d889b25e90';

describe('StaffReviewService', () => {
  it('creates a tenant-scoped local intent suggestion for staff review without provider calls', async () => {
    const ticketFindFirst = vi.fn().mockResolvedValue({
      id: ticketId,
      title: 'Refund for invoice',
      description: 'I was charged twice for the payment.',
      status: 'OPEN',
      priority: 'NORMAL',
      category: 'OTHER',
      updatedAt: new Date('2026-01-01T00:00:00Z'),
      replies: [],
    });
    const findUnique = vi.fn().mockResolvedValue(null);
    const create = vi.fn().mockResolvedValue({
      id: reviewId,
      feature: AiReviewFeature.INTENT,
      status: AiReviewStatus.PENDING,
    });
    const auditCreate = vi.fn().mockResolvedValue({});
    const prisma = {
      ticket: { findFirst: ticketFindFirst },
      aiReviewSuggestion: { findUnique },
      $transaction: async (callback: (tx: never) => unknown) =>
        callback({
          aiReviewSuggestion: { create },
          auditEvent: { create: auditCreate },
        } as never),
    };
    const service = new StaffReviewService(prisma as never);
    await expect(
      service.create(
        organizationId,
        'agent-1',
        OrganizationRole.AGENT,
        AiReviewFeature.INTENT,
        ticketId,
      ),
    ).resolves.toMatchObject({ id: reviewId, status: AiReviewStatus.PENDING });
    expect(ticketFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: ticketId, organizationId, assignee: { is: { userId: 'agent-1' } } },
      }),
    );
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId,
          sourceTicketId: ticketId,
          feature: AiReviewFeature.INTENT,
          suggestion: expect.objectContaining({
            method: 'local_keyword_rules',
            category: 'BILLING',
          }),
        }),
      }),
    );
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'ai.review_suggestion_created' }),
      }),
    );
  });

  it('denies customers access to staff review workflows', async () => {
    const service = new StaffReviewService({} as never);
    await expect(
      service.create(
        organizationId,
        'customer-1',
        OrganizationRole.CUSTOMER,
        AiReviewFeature.SENTIMENT,
        ticketId,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.list(organizationId, 'customer-1', OrganizationRole.CUSTOMER),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks translation while provider and data-processing decisions remain unapproved', async () => {
    const service = new StaffReviewService({} as never);
    await expect(
      service.create(
        organizationId,
        'staff-1',
        OrganizationRole.AGENT,
        AiReviewFeature.TRANSLATION,
        ticketId,
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('requires a resolved ticket and public resolution text for extractive article drafts', async () => {
    const ticketFindFirst = vi.fn().mockResolvedValue({
      id: ticketId,
      title: 'Issue',
      description: 'Customer report',
      status: 'OPEN',
      priority: 'NORMAL',
      category: 'OTHER',
      updatedAt: new Date(),
      replies: [],
    });
    const service = new StaffReviewService({ ticket: { findFirst: ticketFindFirst } } as never);
    await expect(
      service.create(
        organizationId,
        'owner-1',
        OrganizationRole.OWNER,
        AiReviewFeature.ARTICLE_DRAFT,
        ticketId,
      ),
    ).rejects.toThrow('Article draft suggestions require a resolved ticket.');
  });

  it('uses tenant and pending status in the audit-backed human review transition', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const auditCreate = vi.fn().mockResolvedValue({});
    const findFirst = vi.fn().mockResolvedValue({ id: reviewId, status: AiReviewStatus.ACCEPTED });
    const prisma = {
      $transaction: async (callback: (tx: never) => unknown) =>
        callback({
          aiReviewSuggestion: { updateMany },
          auditEvent: { create: auditCreate },
        } as never),
      aiReviewSuggestion: { findFirst },
    };
    const service = new StaffReviewService(prisma as never);
    await expect(
      service.review(
        organizationId,
        reviewId,
        'reviewer-1',
        OrganizationRole.OWNER,
        AiReviewStatus.ACCEPTED,
      ),
    ).resolves.toMatchObject({
      status: AiReviewStatus.ACCEPTED,
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: reviewId, organizationId, status: AiReviewStatus.PENDING },
      data: expect.objectContaining({
        status: AiReviewStatus.ACCEPTED,
        reviewedByUserId: 'reviewer-1',
      }),
    });
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'ai.review_suggestion_accepted' }),
      }),
    );
  });
});
