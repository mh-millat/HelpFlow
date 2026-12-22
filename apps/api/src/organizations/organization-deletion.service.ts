import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { OrganizationDeletionStatus, OrganizationRole } from '../generated/prisma/enums';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';
import { KnowledgeSourceService } from '../knowledge/knowledge-source.service';
import { verifyPassword } from '../auth/security';

const EXPORT_TTL_MS = 24 * 60 * 60_000;
const EXPORT_MAX_ROWS_PER_DATASET = 100_000;
const EXPORT_MAX_BYTES = 50 * 1024 * 1024;
const SWEEP_INTERVAL_MS = 60_000;

const EXPORT_TABLES = [
  { name: 'memberships', omit: [] },
  { name: 'invitations', omit: ['token_hash'] },
  { name: 'customers', omit: [] },
  { name: 'customer_identity_links', omit: [] },
  { name: 'customer_history_events', omit: [] },
  { name: 'support_tags', omit: [] },
  { name: 'conversations', omit: [] },
  { name: 'tickets', omit: [] },
  { name: 'ticket_tags', omit: [] },
  { name: 'ticket_assignments', omit: [] },
  { name: 'ticket_events', omit: [] },
  { name: 'ticket_replies', omit: [] },
  { name: 'ticket_attachments', omit: ['storage_key'] },
  { name: 'ticket_satisfactions', omit: [] },
  { name: 'knowledge_categories', omit: [] },
  { name: 'knowledge_tags', omit: [] },
  { name: 'knowledge_articles', omit: [] },
  { name: 'knowledge_source_files', omit: ['storage_key'] },
  { name: 'knowledge_article_tags', omit: [] },
  { name: 'knowledge_article_versions', omit: [] },
  { name: 'knowledge_feedback', omit: [] },
  { name: 'saved_inbox_views', omit: [] },
  { name: 'knowledge_chunks', omit: [] },
  { name: 'ai_assistant_configs', omit: [] },
  { name: 'ai_sessions', omit: [] },
  { name: 'ai_messages', omit: [] },
  { name: 'ai_usage_records', omit: [] },
  { name: 'automation_rules', omit: [] },
  { name: 'automation_rule_versions', omit: [] },
  { name: 'automation_executions', omit: [] },
  { name: 'organization_sla_settings', omit: [] },
  { name: 'sla_policies', omit: [] },
  { name: 'ticket_slas', omit: [] },
  { name: 'assignment_history', omit: [] },
  { name: 'agent_routing_profiles', omit: [] },
  { name: 'support_teams', omit: [] },
  { name: 'team_members', omit: [] },
  { name: 'in_app_notifications', omit: [] },
  { name: 'notification_preferences', omit: [] },
  { name: 'billing_usage', omit: [] },
  { name: 'billing_history', omit: [] },
  { name: 'billing_provider_events', omit: ['payload'] },
  { name: 'organization_channels', omit: ['secret_reference', 'configuration'] },
  { name: 'channel_provider_events', omit: [] },
  { name: 'organization_api_keys', omit: ['token_hash'] },
  { name: 'webhook_subscriptions', omit: ['secret_cipher', 'secret_nonce', 'secret_tag'] },
  { name: 'webhook_deliveries', omit: [] },
  { name: 'webhook_delivery_attempts', omit: [] },
  { name: 'organization_retention_policies', omit: [] },
  { name: 'custom_roles', omit: [] },
  { name: 'organization_mfa_policies', omit: [] },
  { name: 'organization_domains', omit: ['verification_hash'] },
  { name: 'organization_oidc_identities', omit: [] },
  { name: 'organization_oidc_configs', omit: ['secret_cipher', 'secret_nonce', 'secret_tag'] },
  { name: 'organization_deletion_policies', omit: [] },
  { name: 'co_browsing_consents', omit: [] },
  { name: 'ai_review_suggestions', omit: [] },
] as const;

type ExportBundle = Record<string, unknown>;

@Injectable()
export class OrganizationDeletionService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly knowledgeSources: KnowledgeSourceService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.sweepDue().catch(() => undefined), SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private requireOwner(role: OrganizationRole) {
    if (role !== OrganizationRole.OWNER)
      throw new ForbiddenException('Only the organization Owner may manage organization deletion.');
  }

  private async reauthenticate(userId: string, password: string) {
    try {
      if (!(await this.redis.consumeRateLimit(`organization-delete:${userId}`, 5, 900)))
        throw new ConflictException('Too many re-authentication attempts. Try again later.');
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException('Re-authentication is temporarily unavailable.');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true, status: true },
    });
    if (!user || user.status !== 'ACTIVE' || !(await verifyPassword(password, user.passwordHash)))
      throw new UnauthorizedException('Password confirmation failed.');
  }

  async policy(organizationId: string, role: OrganizationRole) {
    this.requireOwner(role);
    const policy = await this.prisma.organizationDeletionPolicy.findUnique({
      where: { organizationId },
      select: { gracePeriodDays: true, updatedAt: true },
    });
    return policy ?? { gracePeriodDays: null, updatedAt: null };
  }

  async updatePolicy(
    organizationId: string,
    actorUserId: string,
    role: OrganizationRole,
    gracePeriodDays: number | null | undefined,
  ) {
    this.requireOwner(role);
    if (gracePeriodDays === undefined)
      throw new BadRequestException('Provide a grace period or explicitly clear it.');
    if (
      gracePeriodDays !== null &&
      (!Number.isInteger(gracePeriodDays) || gracePeriodDays < 1 || gracePeriodDays > 3650)
    )
      throw new BadRequestException('Grace period must be between 1 and 3650 days, or unset.');
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.organizationDeletionPolicy.upsert({
        where: { organizationId },
        create: { organizationId, gracePeriodDays },
        update: { gracePeriodDays },
        select: { gracePeriodDays: true, updatedAt: true },
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'organization.deletion_policy_updated',
          targetType: 'organization_deletion_policy',
          targetId: organizationId,
        },
      });
      return result;
    });
  }

  private async exportBundle(organizationId: string): Promise<ExportBundle> {
    const redactedDatasets = EXPORT_TABLES.map(({ name, omit }) => {
      const redactions = omit.map((column) => Prisma.sql`- ${column}`);
      const record = redactions.length
        ? Prisma.sql`to_jsonb(row_data) ${Prisma.join(redactions, ' ')}`
        : Prisma.sql`to_jsonb(row_data)`;
      return Prisma.sql`
        ${name},
        (SELECT COALESCE(jsonb_agg(${record}), '[]'::jsonb)
         FROM (SELECT * FROM ${Prisma.raw(`"${name}"`)}
               WHERE organization_id = ${organizationId}::uuid
               LIMIT ${EXPORT_MAX_ROWS_PER_DATASET + 1}) AS row_data)
      `;
    });
    const query = Prisma.sql`
      SELECT jsonb_build_object(
        'organization', (SELECT to_jsonb(org) FROM organizations AS org WHERE org.id = ${organizationId}::uuid),
        'members', (
          SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', member.id,
            'email', member.email,
            'name', member.name,
            'emailVerifiedAt', member.email_verified_at,
            'status', member.status,
            'createdAt', member.created_at,
            'role', membership.role,
            'customRoleId', membership.custom_role_id
          )), '[]'::jsonb)
          FROM (
            SELECT * FROM memberships
            WHERE organization_id = ${organizationId}::uuid
            LIMIT ${EXPORT_MAX_ROWS_PER_DATASET + 1}
          ) AS membership JOIN users AS member ON member.id = membership.user_id
        ),
        'customerContactPoints', (
          SELECT COALESCE(jsonb_agg(to_jsonb(contact_rows)), '[]'::jsonb)
          FROM (
            SELECT contact.* FROM customer_contact_points AS contact
            JOIN customers AS customer ON customer.id = contact.customer_id
            WHERE customer.organization_id = ${organizationId}::uuid
            LIMIT ${EXPORT_MAX_ROWS_PER_DATASET + 1}
          ) AS contact_rows
        ),
        ${Prisma.join(redactedDatasets)}
      ) AS bundle
    `;
    const [result] = await this.prisma.$queryRaw<Array<{ bundle: Prisma.JsonValue }>>(query);
    if (!result?.bundle || typeof result.bundle !== 'object' || Array.isArray(result.bundle))
      throw new ServiceUnavailableException('Organization export could not be generated.');
    const bundle = result.bundle as Record<string, unknown>;
    for (const [name, records] of Object.entries(bundle)) {
      if (Array.isArray(records) && records.length > EXPORT_MAX_ROWS_PER_DATASET)
        throw new ConflictException(`Export dataset '${name}' exceeds the per-dataset limit.`);
    }
    const sourceFiles = await this.prisma.knowledgeSourceFile.findMany({
      where: { organizationId },
      select: { id: true },
      take: EXPORT_MAX_ROWS_PER_DATASET + 1,
    });
    if (sourceFiles.length > EXPORT_MAX_ROWS_PER_DATASET)
      throw new ConflictException(
        'Export dataset knowledge source files exceeds the per-dataset limit.',
      );
    const storedSourceFiles: unknown[] = [];
    let exportBytes = Buffer.byteLength(JSON.stringify(bundle));
    for (const source of sourceFiles) {
      const file = await this.knowledgeSources.readForOrganizationExport(organizationId, source.id);
      exportBytes += Buffer.byteLength(JSON.stringify(file));
      if (exportBytes > EXPORT_MAX_BYTES)
        throw new ConflictException('Organization export exceeds the response size limit.');
      storedSourceFiles.push(file);
    }
    bundle.sourceFileObjects = storedSourceFiles;
    bundle.exportMetadata = {
      format: 'HelpFlow organization export',
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      limits: { rowsPerDataset: EXPORT_MAX_ROWS_PER_DATASET, responseBytes: EXPORT_MAX_BYTES },
      excluded: [
        'Account password hashes, sessions, MFA factors and recovery-code hashes',
        'Invitation and API-key token hashes',
        'Webhook signing secrets, OIDC client secrets and PKCE transaction secrets',
        'Object-storage credentials, channel connection configuration, and email delivery bodies containing authentication links',
        'Raw billing provider event payloads',
      ],
    };
    if (Buffer.byteLength(JSON.stringify(bundle)) > EXPORT_MAX_BYTES)
      throw new ConflictException('Organization export exceeds the response size limit.');
    return bundle;
  }

  async createExport(
    organizationId: string,
    actorUserId: string,
    role: OrganizationRole,
    password: string,
  ) {
    this.requireOwner(role);
    await this.reauthenticate(actorUserId, password);
    const bundle = await this.exportBundle(organizationId);
    const expiresAt = new Date(Date.now() + EXPORT_TTL_MS);
    const exportRecord = await this.prisma.$transaction(async (tx) => {
      const record = await tx.organizationDataExport.create({
        data: { organizationId, createdByUserId: actorUserId, expiresAt },
        select: { id: true, createdAt: true, expiresAt: true },
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'organization.data_export_generated',
          targetType: 'organization_data_export',
          targetId: record.id,
        },
      });
      return record;
    });
    return { export: exportRecord, bundle };
  }

  async requestDeletion(
    organizationId: string,
    actorUserId: string,
    role: OrganizationRole,
    input: { password: string; confirmation: string; exportId: string },
  ) {
    this.requireOwner(role);
    await this.reauthenticate(actorUserId, input.password);
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, deletedAt: true },
    });
    if (!organization || organization.deletedAt)
      throw new NotFoundException('Organization not found.');
    if (input.confirmation !== organization.name)
      throw new BadRequestException('Type the exact organization name to confirm deletion.');
    const [policy, exportRecord] = await Promise.all([
      this.prisma.organizationDeletionPolicy.findUnique({
        where: { organizationId },
        select: { gracePeriodDays: true },
      }),
      this.prisma.organizationDataExport.findFirst({
        where: {
          id: input.exportId,
          organizationId,
          createdByUserId: actorUserId,
          expiresAt: { gt: new Date() },
        },
        select: { id: true },
      }),
    ]);
    if (!exportRecord)
      throw new ConflictException(
        'Generate a current organization export before requesting deletion.',
      );
    if (!policy?.gracePeriodDays)
      throw new ConflictException('Set an Owner-approved grace period before scheduling deletion.');
    const scheduledAt = new Date(Date.now() + policy.gracePeriodDays * 86_400_000);
    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.organizationDeletionRequest.findUnique({
        where: { organizationId },
      });
      if (
        existing?.status === OrganizationDeletionStatus.SCHEDULED ||
        existing?.status === OrganizationDeletionStatus.SOFT_DELETED
      )
        throw new ConflictException('Organization deletion is already scheduled or complete.');
      const request = existing
        ? await tx.organizationDeletionRequest.update({
            where: { id: existing.id },
            data: {
              exportId: exportRecord.id,
              requestedByUserId: actorUserId,
              status: OrganizationDeletionStatus.SCHEDULED,
              requestedAt: new Date(),
              scheduledAt,
              softDeletedAt: null,
              cancelledAt: null,
              restoredAt: null,
              attemptCount: 0,
              lastErrorCode: null,
            },
            select: { id: true, status: true, scheduledAt: true },
          })
        : await tx.organizationDeletionRequest.create({
            data: {
              organizationId,
              exportId: exportRecord.id,
              requestedByUserId: actorUserId,
              scheduledAt,
            },
            select: { id: true, status: true, scheduledAt: true },
          });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'organization.deletion_scheduled',
          targetType: 'organization_deletion_request',
          targetId: request.id,
        },
      });
      return request;
    });
    return result;
  }

  async status(organizationId: string, role: OrganizationRole) {
    this.requireOwner(role);
    const [organization, policy, request] = await Promise.all([
      this.prisma.organization.findUnique({
        where: { id: organizationId },
        select: { deletedAt: true },
      }),
      this.prisma.organizationDeletionPolicy.findUnique({
        where: { organizationId },
        select: { gracePeriodDays: true, updatedAt: true },
      }),
      this.prisma.organizationDeletionRequest.findUnique({
        where: { organizationId },
        select: {
          status: true,
          requestedAt: true,
          scheduledAt: true,
          softDeletedAt: true,
          cancelledAt: true,
          restoredAt: true,
          attemptCount: true,
          lastErrorCode: true,
        },
      }),
    ]);
    if (!organization) throw new NotFoundException('Organization not found.');
    return {
      deletedAt: organization.deletedAt,
      policy: policy ?? { gracePeriodDays: null, updatedAt: null },
      request,
    };
  }

  async cancel(
    organizationId: string,
    actorUserId: string,
    role: OrganizationRole,
    password: string,
  ) {
    this.requireOwner(role);
    await this.reauthenticate(actorUserId, password);
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.organizationDeletionRequest.updateMany({
        where: { organizationId, status: OrganizationDeletionStatus.SCHEDULED },
        data: { status: OrganizationDeletionStatus.CANCELLED, cancelledAt: new Date() },
      });
      if (!result.count) throw new ConflictException('There is no pending deletion to cancel.');
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'organization.deletion_cancelled',
          targetType: 'organization_deletion_request',
          targetId: organizationId,
        },
      });
      return { cancelled: true };
    });
  }

  async restore(
    organizationId: string,
    actorUserId: string,
    role: OrganizationRole,
    input: { password: string; confirmation: string },
  ) {
    this.requireOwner(role);
    await this.reauthenticate(actorUserId, input.password);
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, deletedAt: true },
    });
    if (!organization) throw new NotFoundException('Organization not found.');
    if (input.confirmation !== organization.name)
      throw new BadRequestException('Type the exact organization name to confirm restoration.');
    return this.prisma.$transaction(async (tx) => {
      const request = await tx.organizationDeletionRequest.findUnique({
        where: { organizationId },
      });
      if (request?.status !== OrganizationDeletionStatus.SOFT_DELETED || !organization.deletedAt)
        throw new ConflictException('Organization is not in a recoverable deleted state.');
      const updated = await tx.organization.updateMany({
        where: { id: organizationId, deletedAt: { not: null } },
        data: { deletedAt: null },
      });
      if (updated.count !== 1)
        throw new ConflictException('Organization restoration could not be completed.');
      await tx.organizationDeletionRequest.update({
        where: { id: request.id },
        data: { status: OrganizationDeletionStatus.RESTORED, restoredAt: new Date() },
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'organization.restored',
          targetType: 'organization',
          targetId: organizationId,
        },
      });
      return { restored: true };
    });
  }

  async sweepDue(now = new Date()): Promise<number> {
    const due = await this.prisma.organizationDeletionRequest.findMany({
      where: { status: OrganizationDeletionStatus.SCHEDULED, scheduledAt: { lte: now } },
      select: { id: true, organizationId: true, requestedByUserId: true },
      take: 500,
      orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
    });
    let completed = 0;
    for (const item of due) {
      try {
        const didComplete = await this.prisma.$transaction(async (tx) => {
          const claimed = await tx.organizationDeletionRequest.updateMany({
            where: {
              id: item.id,
              status: OrganizationDeletionStatus.SCHEDULED,
              scheduledAt: { lte: now },
            },
            data: {
              status: OrganizationDeletionStatus.SOFT_DELETED,
              softDeletedAt: now,
              lastErrorCode: null,
            },
          });
          if (claimed.count !== 1) return false;
          await tx.organization.updateMany({
            where: { id: item.organizationId, deletedAt: null },
            data: { deletedAt: now },
          });
          await tx.auditEvent.create({
            data: {
              organizationId: item.organizationId,
              actorUserId: item.requestedByUserId,
              action: 'organization.soft_deleted',
              targetType: 'organization',
              targetId: item.organizationId,
            },
          });
          return true;
        });
        if (didComplete) completed += 1;
      } catch {
        await this.prisma.organizationDeletionRequest
          .updateMany({
            where: { id: item.id, status: OrganizationDeletionStatus.SCHEDULED },
            data: { attemptCount: { increment: 1 }, lastErrorCode: 'SOFT_DELETE_RETRY' },
          })
          .catch(() => undefined);
      }
    }
    return completed;
  }
}
