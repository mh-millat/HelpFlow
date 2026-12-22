import { ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  KnowledgeArticleStatus,
  KnowledgeVisibility,
  Prisma,
} from '../src/generated/prisma/client';
import {
  KnowledgeService,
  sanitizeKnowledgeContent,
  slugify,
} from '../src/knowledge/knowledge.service';
import type {
  ListKnowledgeQueryDto,
  ListPublicKnowledgeQueryDto,
} from '../src/knowledge/knowledge.dto';

const organizationId = '1dd43a58-7dc8-4277-b760-2edc929ef0f1';
const organizationSlug = 'northwind-support';
const articleId = '886f360b-c83e-4444-8523-49f91ae20686';
const voterId = '70f135a3-f9a4-4d16-9b82-37a988d0d11b';

describe('KnowledgeService', () => {
  it('lists only published public articles under the selected organization slug', async () => {
    const findUnique = vi
      .fn()
      .mockResolvedValue({ id: organizationId, slug: organizationSlug, name: 'Northwind' });
    const findMany = vi.fn().mockResolvedValue([]);
    const service = new KnowledgeService({
      organization: { findUnique },
      knowledgeArticle: { findMany },
    } as never);
    await service.listPublic(organizationSlug, {
      limit: 20,
      locale: 'fr',
    } as ListPublicKnowledgeQueryDto);
    expect(findUnique).toHaveBeenCalledWith({
      where: { slug: organizationSlug, deletedAt: null },
      select: { id: true, name: true, slug: true },
    });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId,
          status: KnowledgeArticleStatus.PUBLISHED,
          visibility: KnowledgeVisibility.PUBLIC,
          archivedAt: null,
          locale: 'fr',
        }),
        take: 21,
      }),
    );
  });

  it('does not expose a private article from the public article route', async () => {
    const findUnique = vi
      .fn()
      .mockResolvedValue({ id: organizationId, slug: organizationSlug, name: 'Northwind' });
    const findFirst = vi.fn().mockResolvedValue(null);
    const service = new KnowledgeService({
      organization: { findUnique },
      knowledgeArticle: { findFirst },
    } as never);
    await expect(service.getPublic(organizationSlug, 'internal-runbook')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId,
          status: KnowledgeArticleStatus.PUBLISHED,
          visibility: KnowledgeVisibility.PUBLIC,
          archivedAt: null,
        }),
      }),
    );
  });

  it('checks organization scope for private staff article reads', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const service = new KnowledgeService({ knowledgeArticle: { findFirst } } as never);
    await expect(service.getStaff(organizationId, articleId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(findFirst).toHaveBeenCalledWith({
      where: { organizationId, id: articleId },
      include: expect.any(Object),
    });
  });

  it('rejects duplicate feedback through the database uniqueness constraint', async () => {
    const uniqueError = new Prisma.PrismaClientKnownRequestError('Duplicate key', {
      code: 'P2002',
      clientVersion: '7.10.1',
    });
    const findUnique = vi
      .fn()
      .mockResolvedValue({ id: organizationId, slug: organizationSlug, name: 'Northwind' });
    const findFirst = vi.fn().mockResolvedValue({ id: articleId });
    const create = vi.fn().mockRejectedValue(uniqueError);
    const service = new KnowledgeService({
      organization: { findUnique },
      knowledgeArticle: { findFirst },
      knowledgeFeedback: { create },
    } as never);
    await expect(
      service.vote(organizationSlug, 'setup-guide', voterId, true),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(create).toHaveBeenCalledWith({
      data: { organizationId, articleId, voterId, vote: 'HELPFUL' },
    });
  });

  it('strips raw HTML, normalizes Markdown text, and creates safe slugs', () => {
    expect(sanitizeKnowledgeContent('## Setup\r\n<script>alert(1)</script> **safe**')).toBe(
      '## Setup\nalert(1) **safe**',
    );
    expect(slugify('Réinitialiser le mot de passe')).toBe('reinitialiser-le-mot-de-passe');
  });

  it('keeps private staff search inside its organization and applies status and category filters', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const service = new KnowledgeService({ knowledgeArticle: { findMany } } as never);
    await service.listStaff(organizationId, {
      status: KnowledgeArticleStatus.DRAFT,
      visibility: KnowledgeVisibility.PRIVATE,
      categoryId: articleId,
      limit: 25,
    } as ListKnowledgeQueryDto);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId, status: 'DRAFT', visibility: 'PRIVATE', categoryId: articleId },
        take: 26,
      }),
    );
  });
});
