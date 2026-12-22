import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  KnowledgeArticleStatus,
  KnowledgeFeedbackVote,
  KnowledgeVisibility,
} from '../generated/prisma/enums';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import type {
  CreateKnowledgeArticleDto,
  CreateKnowledgeCategoryDto,
  CreateKnowledgeTagDto,
  ListKnowledgeQueryDto,
  ListPublicKnowledgeQueryDto,
  UpdateKnowledgeArticleDto,
} from './knowledge.dto';

const articleInclude = {
  category: true,
  tags: { include: { tag: true } },
};

export function slugify(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200)
    .replace(/-+$/g, '');
  if (!slug) throw new BadRequestException('A URL-safe slug is required.');
  return slug;
}

export function sanitizeKnowledgeContent(input: string): string {
  const content = input
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    // Knowledge content is a safe Markdown subset. Raw HTML is removed at
    // the API boundary; clients render Markdown through React text nodes.
    .replace(/<[^>]*>/g, '')
    .trim();
  if (!content) throw new BadRequestException('Article content is required.');
  if (content.length > 30_000) throw new BadRequestException('Article content is too long.');
  return content;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

@Injectable()
export class KnowledgeService {
  constructor(private readonly prisma: PrismaService) {}

  async publicCategories(organizationSlug: string, locale = 'en') {
    const organization = await this.publicOrganization(organizationSlug);
    const categories = await this.prisma.knowledgeCategory.findMany({
      where: {
        organizationId: organization.id,
        articles: {
          some: {
            status: KnowledgeArticleStatus.PUBLISHED,
            visibility: KnowledgeVisibility.PUBLIC,
            archivedAt: null,
            locale,
          },
        },
      },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });
    return { organization, categories };
  }

  async publicLocales(organizationSlug: string) {
    const organization = await this.publicOrganization(organizationSlug);
    const rows = await this.prisma.knowledgeArticle.groupBy({
      by: ['locale'],
      where: {
        organizationId: organization.id,
        status: KnowledgeArticleStatus.PUBLISHED,
        visibility: KnowledgeVisibility.PUBLIC,
        archivedAt: null,
      },
      orderBy: { locale: 'asc' },
    });
    return { locales: rows.map(({ locale }) => locale) };
  }

  async listPublic(organizationSlug: string, query: ListPublicKnowledgeQueryDto) {
    const organization = await this.publicOrganization(organizationSlug);
    const where: Prisma.KnowledgeArticleWhereInput = {
      organizationId: organization.id,
      status: KnowledgeArticleStatus.PUBLISHED,
      visibility: KnowledgeVisibility.PUBLIC,
      archivedAt: null,
      locale: query.locale,
      ...(query.q?.trim()
        ? {
            OR: [
              { title: { contains: query.q.trim(), mode: 'insensitive' } },
              { summary: { contains: query.q.trim(), mode: 'insensitive' } },
              { content: { contains: query.q.trim(), mode: 'insensitive' } },
              {
                sourceFiles: {
                  some: {
                    status: 'INDEXED',
                    extractedText: { contains: query.q.trim(), mode: 'insensitive' },
                  },
                },
              },
            ],
          }
        : {}),
      ...(query.category ? { category: { is: { slug: slugify(query.category) } } } : {}),
      ...(query.tag ? { tags: { some: { tag: { is: { slug: slugify(query.tag) } } } } } : {}),
    };
    if (query.cursor) {
      const cursor = await this.prisma.knowledgeArticle.findFirst({
        where: { id: query.cursor, ...where },
        select: { id: true },
      });
      if (!cursor) throw new BadRequestException('Article cursor is invalid for this help center.');
    }
    const rows = await this.prisma.knowledgeArticle.findMany({
      where,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      take: query.limit + 1,
      orderBy: [{ [query.sortBy]: query.sortOrder }, { id: 'asc' }],
      include: articleInclude,
    });
    const hasMore = rows.length > query.limit;
    const articles = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      organization,
      articles: articles.map((article) => ({ ...article, content: undefined })),
      nextCursor: hasMore ? (articles.at(-1)?.id ?? null) : null,
    };
  }

  async getPublic(organizationSlug: string, articleSlug: string, locale = 'en') {
    const organization = await this.publicOrganization(organizationSlug);
    const article = await this.prisma.knowledgeArticle.findFirst({
      where: {
        organizationId: organization.id,
        slug: slugify(articleSlug),
        status: KnowledgeArticleStatus.PUBLISHED,
        visibility: KnowledgeVisibility.PUBLIC,
        archivedAt: null,
        locale,
      },
      include: articleInclude,
    });
    if (!article) throw new NotFoundException('Article not found.');
    const feedback = await this.prisma.knowledgeFeedback.groupBy({
      by: ['vote'],
      where: { organizationId: organization.id, articleId: article.id },
      _count: { _all: true },
    });
    const helpful =
      feedback.find((item) => item.vote === KnowledgeFeedbackVote.HELPFUL)?._count._all ?? 0;
    const notHelpful =
      feedback.find((item) => item.vote === KnowledgeFeedbackVote.NOT_HELPFUL)?._count._all ?? 0;
    return {
      organization,
      article: { ...article, feedbackCounts: { helpful, notHelpful } },
    };
  }

  async vote(
    organizationSlug: string,
    articleSlug: string,
    voterId: string,
    helpful: boolean,
    locale = 'en',
  ) {
    const organization = await this.publicOrganization(organizationSlug);
    const article = await this.prisma.knowledgeArticle.findFirst({
      where: {
        organizationId: organization.id,
        slug: slugify(articleSlug),
        status: KnowledgeArticleStatus.PUBLISHED,
        visibility: KnowledgeVisibility.PUBLIC,
        archivedAt: null,
        locale,
      },
      select: { id: true },
    });
    if (!article) throw new NotFoundException('Article not found.');
    try {
      await this.prisma.knowledgeFeedback.create({
        data: {
          organizationId: organization.id,
          articleId: article.id,
          voterId,
          vote: helpful ? KnowledgeFeedbackVote.HELPFUL : KnowledgeFeedbackVote.NOT_HELPFUL,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Feedback was already submitted.');
      throw error;
    }
    return { submitted: true };
  }

  async listStaff(organizationId: string, query: ListKnowledgeQueryDto) {
    const where = this.staffWhere(organizationId, query);
    if (query.cursor) {
      const cursor = await this.prisma.knowledgeArticle.findFirst({
        where: { id: query.cursor, ...where },
        select: { id: true },
      });
      if (!cursor) throw new BadRequestException('Article cursor is invalid in this organization.');
    }
    const rows = await this.prisma.knowledgeArticle.findMany({
      where,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      take: query.limit + 1,
      orderBy: [{ [query.sortBy]: query.sortOrder }, { id: 'asc' }],
      include: articleInclude,
    });
    const hasMore = rows.length > query.limit;
    const articles = hasMore ? rows.slice(0, query.limit) : rows;
    return { articles, nextCursor: hasMore ? (articles.at(-1)?.id ?? null) : null };
  }

  async getStaff(organizationId: string, articleId: string) {
    const article = await this.prisma.knowledgeArticle.findFirst({
      where: { organizationId, id: articleId },
      include: articleInclude,
    });
    if (!article) throw new NotFoundException('Article not found.');
    return { article };
  }

  async create(organizationId: string, input: CreateKnowledgeArticleDto) {
    const slug = slugify(input.slug?.trim() || input.title);
    const content = sanitizeKnowledgeContent(input.content);
    await this.assertCategory(organizationId, input.categoryId ?? null);
    const tagIds = await this.validTagIds(organizationId, input.tagIds ?? []);
    try {
      const article = await this.prisma.$transaction(async (tx) => {
        const created = await tx.knowledgeArticle.create({
          data: {
            organizationId,
            categoryId: input.categoryId ?? null,
            title: input.title.trim(),
            slug,
            summary: input.summary.trim(),
            content,
            visibility: input.visibility ?? KnowledgeVisibility.PRIVATE,
            locale: input.locale ?? 'en',
            ...(input.translationGroupId ? { translationGroupId: input.translationGroupId } : {}),
          },
        });
        if (tagIds.length) {
          await tx.knowledgeArticleTag.createMany({
            data: tagIds.map((tagId) => ({ organizationId, articleId: created.id, tagId })),
          });
        }
        await tx.knowledgeArticleVersion.create({
          data: {
            organizationId,
            articleId: created.id,
            version: 1,
            title: created.title,
            slug: created.slug,
            summary: created.summary,
            content: created.content,
            visibility: created.visibility,
            locale: created.locale,
            categoryId: created.categoryId,
            tagIds,
          },
        });
        return created;
      });
      return this.getStaff(organizationId, article.id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'An article with this slug or translation language already exists.',
        );
      }
      throw error;
    }
  }

  async update(organizationId: string, articleId: string, input: UpdateKnowledgeArticleDto) {
    const current = await this.prisma.knowledgeArticle.findFirst({
      where: { organizationId, id: articleId },
    });
    if (!current) throw new NotFoundException('Article not found.');
    if (input.categoryId !== undefined) await this.assertCategory(organizationId, input.categoryId);
    const tagIds =
      input.tagIds === undefined ? undefined : await this.validTagIds(organizationId, input.tagIds);
    const next = {
      title: input.title === undefined ? current.title : input.title.trim(),
      slug: input.slug === undefined ? current.slug : slugify(input.slug),
      summary: input.summary === undefined ? current.summary : input.summary.trim(),
      content:
        input.content === undefined ? current.content : sanitizeKnowledgeContent(input.content),
      visibility: input.visibility ?? current.visibility,
      locale: input.locale ?? current.locale,
      categoryId: input.categoryId === undefined ? current.categoryId : input.categoryId,
    };
    const changed =
      next.title !== current.title ||
      next.slug !== current.slug ||
      next.summary !== current.summary ||
      next.content !== current.content ||
      next.visibility !== current.visibility ||
      next.locale !== current.locale ||
      next.categoryId !== current.categoryId ||
      tagIds !== undefined;
    if (!changed) return this.getStaff(organizationId, articleId);
    try {
      await this.prisma.$transaction(
        async (tx) => {
          const result = await tx.knowledgeArticle.updateMany({
            where: { organizationId, id: articleId, updatedAt: current.updatedAt },
            data: {
              ...next,
              status: KnowledgeArticleStatus.DRAFT,
              publishedAt: null,
              archivedAt: null,
            },
          });
          if (result.count !== 1)
            throw new ConflictException('Article changed while editing. Reload and retry.');
          if (tagIds !== undefined) {
            await tx.knowledgeArticleTag.deleteMany({ where: { organizationId, articleId } });
            if (tagIds.length) {
              await tx.knowledgeArticleTag.createMany({
                data: tagIds.map((tagId) => ({ organizationId, articleId, tagId })),
              });
            }
          }
          const version = await tx.knowledgeArticleVersion.count({
            where: { organizationId, articleId },
          });
          const snapshotTags = await tx.knowledgeArticleTag.findMany({
            where: { organizationId, articleId },
            select: { tagId: true },
          });
          await tx.knowledgeArticleVersion.create({
            data: {
              organizationId,
              articleId,
              version: version + 1,
              ...next,
              tagIds: snapshotTags.map(({ tagId }) => tagId),
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      return this.getStaff(organizationId, articleId);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(
          'An article with this slug or translation language already exists.',
        );
      }
      throw error;
    }
  }

  async publish(organizationId: string, articleId: string) {
    const current = await this.prisma.knowledgeArticle.findFirst({
      where: { organizationId, id: articleId },
    });
    if (!current) throw new NotFoundException('Article not found.');
    if (current.status === KnowledgeArticleStatus.ARCHIVED) {
      throw new BadRequestException('Restore the article by editing it before publishing.');
    }
    await this.prisma.knowledgeArticle.updateMany({
      where: { organizationId, id: articleId },
      data: { status: KnowledgeArticleStatus.PUBLISHED, publishedAt: new Date(), archivedAt: null },
    });
    return this.getStaff(organizationId, articleId);
  }

  async archive(organizationId: string, articleId: string) {
    const result = await this.prisma.knowledgeArticle.updateMany({
      where: { organizationId, id: articleId },
      data: { status: KnowledgeArticleStatus.ARCHIVED, archivedAt: new Date() },
    });
    if (!result.count) throw new NotFoundException('Article not found.');
    return this.getStaff(organizationId, articleId);
  }

  async remove(organizationId: string, articleId: string) {
    const result = await this.prisma.knowledgeArticle.deleteMany({
      where: { organizationId, id: articleId },
    });
    if (!result.count) throw new NotFoundException('Article not found.');
    return { deleted: true };
  }

  async versions(organizationId: string, articleId: string) {
    const article = await this.prisma.knowledgeArticle.findFirst({
      where: { organizationId, id: articleId },
      select: { id: true },
    });
    if (!article) throw new NotFoundException('Article not found.');
    const versions = await this.prisma.knowledgeArticleVersion.findMany({
      where: { organizationId, articleId },
      orderBy: { version: 'desc' },
      take: 100,
    });
    return { versions };
  }

  async categories(organizationId: string) {
    const categories = await this.prisma.knowledgeCategory.findMany({
      where: { organizationId },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });
    return { categories };
  }

  async createCategory(organizationId: string, input: CreateKnowledgeCategoryDto) {
    try {
      const category = await this.prisma.knowledgeCategory.create({
        data: {
          organizationId,
          name: input.name.trim(),
          slug: slugify(input.slug?.trim() || input.name),
          description: input.description?.trim() || null,
          position: input.position ?? 0,
        },
      });
      return { category };
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictException('A category with this slug already exists.');
      throw error;
    }
  }

  async deleteCategory(organizationId: string, categoryId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const category = await tx.knowledgeCategory.findFirst({
        where: { organizationId, id: categoryId },
        select: { id: true },
      });
      if (!category) throw new NotFoundException('Category not found.');
      await tx.knowledgeArticle.updateMany({
        where: { organizationId, categoryId },
        data: { categoryId: null },
      });
      return tx.knowledgeCategory.deleteMany({ where: { organizationId, id: categoryId } });
    });
    return { deleted: result.count === 1 };
  }

  async tags(organizationId: string) {
    const tags = await this.prisma.knowledgeTag.findMany({
      where: { organizationId },
      orderBy: { name: 'asc' },
    });
    return { tags };
  }

  async createTag(organizationId: string, input: CreateKnowledgeTagDto) {
    try {
      const tag = await this.prisma.knowledgeTag.create({
        data: {
          organizationId,
          name: input.name.trim(),
          slug: slugify(input.slug?.trim() || input.name),
        },
      });
      return { tag };
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictException('A tag with this slug already exists.');
      throw error;
    }
  }

  async deleteTag(organizationId: string, tagId: string) {
    const result = await this.prisma.knowledgeTag.deleteMany({
      where: { organizationId, id: tagId },
    });
    if (!result.count) throw new NotFoundException('Tag not found.');
    return { deleted: true };
  }

  private staffWhere(
    organizationId: string,
    query: ListKnowledgeQueryDto,
  ): Prisma.KnowledgeArticleWhereInput {
    return {
      organizationId,
      ...(query.q?.trim()
        ? {
            OR: [
              { title: { contains: query.q.trim(), mode: 'insensitive' } },
              { summary: { contains: query.q.trim(), mode: 'insensitive' } },
              { content: { contains: query.q.trim(), mode: 'insensitive' } },
              {
                sourceFiles: {
                  some: {
                    status: 'INDEXED',
                    extractedText: { contains: query.q.trim(), mode: 'insensitive' },
                  },
                },
              },
            ],
          }
        : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.visibility ? { visibility: query.visibility } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.tagId ? { tags: { some: { organizationId, tagId: query.tagId } } } : {}),
    };
  }

  private async assertCategory(organizationId: string, categoryId: string | null) {
    if (!categoryId) return;
    const category = await this.prisma.knowledgeCategory.findFirst({
      where: { organizationId, id: categoryId },
      select: { id: true },
    });
    if (!category) throw new NotFoundException('Category not found in this organization.');
  }

  private async validTagIds(organizationId: string, tagIds: string[]) {
    const distinct = [...new Set(tagIds)];
    const count = distinct.length
      ? await this.prisma.knowledgeTag.count({ where: { organizationId, id: { in: distinct } } })
      : 0;
    if (count !== distinct.length)
      throw new BadRequestException('One or more tags are not in this organization.');
    return distinct;
  }

  private async publicOrganization(slug: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { slug: slugify(slug), deletedAt: null },
      select: { id: true, name: true, slug: true },
    });
    if (!organization) throw new NotFoundException('Help center not found.');
    return organization;
  }
}
