import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AiReviewFeature, AiReviewStatus, OrganizationRole } from '../generated/prisma/enums';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';

const TOKEN = /[a-z0-9]{3,}/g;
const POSITIVE = new Set([
  'great',
  'good',
  'thanks',
  'thankful',
  'helpful',
  'excellent',
  'resolved',
]);
const NEGATIVE = new Set([
  'angry',
  'broken',
  'terrible',
  'frustrated',
  'urgent',
  'failure',
  'failed',
  'unacceptable',
]);

function terms(text: string): Set<string> {
  return new Set((text.toLowerCase().match(TOKEN) ?? []).slice(0, 120));
}

function overlap(left: Set<string>, right: Set<string>): number {
  if (!left.size || !right.size) return 0;
  let common = 0;
  for (const token of left) if (right.has(token)) common += 1;
  return common / (left.size + right.size - common);
}

function inferIntent(text: string) {
  const value = text.toLowerCase();
  const candidates = [
    { category: 'BILLING', words: ['invoice', 'charge', 'payment', 'refund', 'billing'] },
    { category: 'ACCOUNT', words: ['login', 'password', 'account', 'access', 'sign in'] },
    { category: 'TECHNICAL', words: ['error', 'bug', 'broken', 'crash', 'not working'] },
    { category: 'FEATURE_REQUEST', words: ['feature', 'suggestion', 'would like', 'please add'] },
  ];
  const scores = candidates.map((item) => ({
    category: item.category,
    matches: item.words.filter((word) => value.includes(word)),
  }));
  scores.sort(
    (a, b) => b.matches.length - a.matches.length || a.category.localeCompare(b.category),
  );
  return {
    category: scores[0]?.matches.length ? scores[0].category : 'OTHER',
    matchedTerms: scores[0]?.matches ?? [],
  };
}

@Injectable()
export class StaffReviewService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    organizationId: string,
    userId: string,
    role: OrganizationRole,
    feature: AiReviewFeature,
    ticketId?: string,
  ) {
    if (role === OrganizationRole.CUSTOMER)
      throw new ForbiddenException('Staff access is required for reviewed AI assistance.');
    if (feature === AiReviewFeature.TRANSLATION)
      throw new ServiceUnavailableException(
        'Translation needs an approved provider and data-processing policy. No customer content was sent or stored.',
      );
    let ticket: {
      id: string;
      title: string;
      description: string;
      status: string;
      priority: string;
      category: string;
      updatedAt: Date;
      replies?: Array<{ body: string }>;
    } | null = null;
    if (ticketId) {
      ticket = await this.prisma.ticket.findFirst({
        where: {
          id: ticketId,
          organizationId,
          ...(role === OrganizationRole.AGENT || role === OrganizationRole.SUPERVISOR
            ? { assignee: { is: { userId } } }
            : {}),
        },
        select: {
          id: true,
          title: true,
          description: true,
          status: true,
          priority: true,
          category: true,
          updatedAt: true,
          replies: {
            where: { visibility: 'PUBLIC' },
            select: { body: true },
            orderBy: { createdAt: 'asc' },
            take: 5,
          },
        },
      });
      if (!ticket) throw new NotFoundException('Ticket not found.');
    } else if (feature !== AiReviewFeature.REPORT_INSIGHT) {
      throw new ConflictException('This staff-reviewed workflow requires a ticket.');
    }

    let suggestion: Record<string, unknown>;
    if (feature === AiReviewFeature.REPORT_INSIGHT) {
      const rows = await this.prisma.ticket.groupBy({
        by: ['status', 'priority'],
        where: { organizationId },
        _count: { _all: true },
      });
      suggestion = { method: 'local_aggregate', groups: rows, reviewedRequired: true };
    } else {
      const text = `${ticket!.title}\n${ticket!.description}`.slice(0, 9000);
      const words = terms(text);
      switch (feature) {
        case AiReviewFeature.SENTIMENT: {
          const positive = [...words].filter((word) => POSITIVE.has(word));
          const negative = [...words].filter((word) => NEGATIVE.has(word));
          suggestion = {
            method: 'local_lexicon',
            signal:
              negative.length > positive.length
                ? 'POSSIBLY_NEGATIVE'
                : positive.length > negative.length
                  ? 'POSSIBLY_POSITIVE'
                  : 'UNCLEAR',
            matchedTerms: [...positive, ...negative],
            note: 'A small local word list is a review aid, not a definitive assessment.',
          };
          break;
        }
        case AiReviewFeature.INTENT:
          suggestion = { method: 'local_keyword_rules', ...inferIntent(text) };
          break;
        case AiReviewFeature.CLASSIFICATION:
          suggestion = {
            method: 'local_keyword_rules',
            ...inferIntent(text),
            suggestedPriority: /urgent|outage|security|cannot access/i.test(text)
              ? 'HIGH'
              : ticket!.priority,
            currentCategory: ticket!.category,
          };
          break;
        case AiReviewFeature.SIMILAR_TICKETS: {
          const candidates = await this.prisma.ticket.findMany({
            where: {
              organizationId,
              id: { not: ticket!.id },
              ...(role === OrganizationRole.AGENT || role === OrganizationRole.SUPERVISOR
                ? { assignee: { is: { userId } } }
                : {}),
            },
            select: { id: true, title: true, description: true, status: true },
            orderBy: { updatedAt: 'desc' },
            take: 100,
          });
          const similar = candidates
            .map((candidate) => ({
              id: candidate.id,
              title: candidate.title,
              status: candidate.status,
              score: overlap(words, terms(`${candidate.title}\n${candidate.description}`)),
            }))
            .filter((candidate) => candidate.score > 0)
            .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
            .slice(0, 5);
          suggestion = { method: 'tenant_scoped_local_search', matches: similar };
          break;
        }
        case AiReviewFeature.KNOWLEDGE_GAP: {
          const articles = await this.prisma.knowledgeArticle.findMany({
            where: {
              organizationId,
              status: 'PUBLISHED',
              visibility: 'PUBLIC',
              archivedAt: null,
            },
            select: { id: true, title: true, slug: true, summary: true, content: true },
            take: 100,
          });
          const related = articles
            .map((article) => ({
              id: article.id,
              title: article.title,
              slug: article.slug,
              score: overlap(
                words,
                terms(`${article.title}\n${article.summary}\n${article.content}`),
              ),
            }))
            .filter((article) => article.score > 0)
            .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
            .slice(0, 5);
          suggestion = {
            method: 'tenant_scoped_local_search',
            knowledgeGapPossible: !related.length,
            relatedPublicArticles: related,
          };
          break;
        }
        case AiReviewFeature.ARTICLE_DRAFT: {
          if (ticket!.status !== 'RESOLVED')
            throw new ConflictException('Article draft suggestions require a resolved ticket.');
          const publicResolution = ticket!.replies?.map((reply) => reply.body).join('\n\n') ?? '';
          if (!publicResolution.trim())
            throw new ConflictException(
              'A public staff resolution is required to form an extractive draft.',
            );
          suggestion = {
            method: 'local_extractive',
            title: ticket!.title,
            content:
              `## Reported issue\n\n${ticket!.description}\n\n## Resolution recorded in support\n\n${publicResolution}`.slice(
                0,
                12_000,
              ),
            note: 'This draft copies source text and requires staff editing and review before publication.',
          };
          break;
        }
        default:
          throw new ConflictException('This workflow does not support a ticket source.');
      }
    }

    const inputDigest = createHash('sha256')
      .update(
        `${feature}\0${ticket?.id ?? 'organization'}\0${ticket?.title ?? ''}\0${ticket?.description ?? ''}\0${ticket?.updatedAt.toISOString() ?? ''}\0${JSON.stringify(suggestion)}`,
      )
      .digest('hex');
    const existing = await this.prisma.aiReviewSuggestion.findUnique({
      where: { organizationId_feature_inputDigest: { organizationId, feature, inputDigest } },
    });
    if (existing) return existing;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const record = await tx.aiReviewSuggestion.create({
          data: {
            organizationId,
            sourceTicketId: ticket?.id,
            createdByUserId: userId,
            feature,
            inputDigest,
            suggestion: suggestion as Prisma.InputJsonValue,
          },
        });
        await tx.auditEvent.create({
          data: {
            organizationId,
            actorUserId: userId,
            action: 'ai.review_suggestion_created',
            targetType: 'ai_review_suggestion',
            targetId: record.id,
          },
        });
        return record;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const raced = await this.prisma.aiReviewSuggestion.findUnique({
          where: { organizationId_feature_inputDigest: { organizationId, feature, inputDigest } },
        });
        if (raced) return raced;
      }
      throw error;
    }
  }

  async list(
    organizationId: string,
    userId: string,
    role: OrganizationRole,
    status?: AiReviewStatus,
  ) {
    if (role === OrganizationRole.CUSTOMER)
      throw new ForbiddenException('Staff access is required for AI review suggestions.');
    return this.prisma.aiReviewSuggestion.findMany({
      where: {
        organizationId,
        ...(status ? { status } : {}),
        ...(role === OrganizationRole.AGENT || role === OrganizationRole.SUPERVISOR
          ? { sourceTicket: { is: { assignee: { is: { userId } } } } }
          : {}),
      },
      include: {
        creator: { select: { id: true, name: true } },
        reviewer: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async review(
    organizationId: string,
    suggestionId: string,
    userId: string,
    role: OrganizationRole,
    status: AiReviewStatus,
  ) {
    if (status !== AiReviewStatus.ACCEPTED && status !== AiReviewStatus.REJECTED)
      throw new ConflictException('Review status must be accepted or rejected.');
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.aiReviewSuggestion.updateMany({
        where: {
          id: suggestionId,
          organizationId,
          status: AiReviewStatus.PENDING,
          ...(role === OrganizationRole.AGENT || role === OrganizationRole.SUPERVISOR
            ? { sourceTicket: { is: { assignee: { is: { userId } } } } }
            : {}),
        },
        data: { status, reviewedByUserId: userId, reviewedAt: new Date() },
      });
      if (updated.count !== 1) return false;
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId: userId,
          action:
            status === AiReviewStatus.ACCEPTED
              ? 'ai.review_suggestion_accepted'
              : 'ai.review_suggestion_rejected',
          targetType: 'ai_review_suggestion',
          targetId: suggestionId,
        },
      });
      return true;
    });
    if (!result)
      throw new ConflictException('This suggestion has already been reviewed or is unavailable.');
    const suggestion = await this.prisma.aiReviewSuggestion.findFirst({
      where: {
        id: suggestionId,
        organizationId,
        ...(role === OrganizationRole.AGENT || role === OrganizationRole.SUPERVISOR
          ? { sourceTicket: { is: { assignee: { is: { userId } } } } }
          : {}),
      },
    });
    if (!suggestion) throw new NotFoundException('Suggestion not found.');
    return suggestion;
  }
}
