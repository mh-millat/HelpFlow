import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { OrganizationRole } from '../generated/prisma/enums';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';
import { EmailSender, renderBrandedEmailHtml } from '../auth/email-sender';
import { createSecret, hashSecret, normalizeEmail, safeSlug } from '../auth/security';

const INVITATION_LIFETIME_DAYS = 7;
const BASIC_MEMBER_ROLES: readonly OrganizationRole[] = [
  OrganizationRole.AGENT,
  OrganizationRole.VIEWER,
];

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly email: EmailSender,
  ) {}

  async list(userId: string) {
    const rows = await this.prisma.membership.findMany({
      where: { userId },
      include: {
        organization: {
          select: { id: true, name: true, slug: true, createdAt: true, deletedAt: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    return { organizations: rows.map(({ role, organization }) => ({ ...organization, role })) };
  }

  async create(userId: string, emailVerifiedAt: Date | null, name: string) {
    this.requireVerified(emailVerifiedAt);
    const base = safeSlug(name);
    if (!base) throw new BadRequestException('Organization name must contain letters or numbers.');
    const slug = `${base}-${hashSecret(createSecret()).slice(0, 6)}`;
    const organization = await this.prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({ data: { name: name.trim(), slug } });
      await tx.membership.create({
        data: { organizationId: created.id, userId, role: OrganizationRole.OWNER },
      });
      await tx.auditEvent.create({
        data: {
          organizationId: created.id,
          actorUserId: userId,
          action: 'organization.created',
          targetType: 'organization',
          targetId: created.id,
        },
      });
      return created;
    });
    return { organization: { ...organization, role: OrganizationRole.OWNER } };
  }

  async update(userId: string, organizationId: string, name: string) {
    const current = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, slug: true },
    });
    if (!current) throw new NotFoundException('Organization not found.');
    const base = safeSlug(name);
    if (!base) throw new BadRequestException('Organization name must contain letters or numbers.');
    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data: { name: name.trim() },
    });
    await this.audit(organizationId, userId, 'organization.updated', updated.id);
    return { organization: updated };
  }

  async members(organizationId: string) {
    const rows = await this.prisma.membership.findMany({
      where: { organizationId },
      select: {
        id: true,
        role: true,
        customRole: { select: { id: true, name: true, permissions: true } },
        createdAt: true,
        user: { select: { id: true, email: true, name: true, emailVerifiedAt: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return {
      members: rows.map(({ user, ...row }) => ({
        ...row,
        user: { ...user, emailVerified: Boolean(user.emailVerifiedAt), emailVerifiedAt: undefined },
      })),
    };
  }

  async invite(
    actorId: string,
    actorRole: OrganizationRole,
    organizationId: string,
    actorEmailVerifiedAt: Date | null,
    emailInput: string,
    role: OrganizationRole,
    rateKey: string,
  ) {
    this.requireVerified(actorEmailVerifiedAt);
    if (role === OrganizationRole.OWNER || role === OrganizationRole.CUSTOMER) {
      throw new BadRequestException(
        'Owner transfer and customer access cannot be granted through an invitation.',
      );
    }
    if (actorRole === OrganizationRole.ADMIN && !BASIC_MEMBER_ROLES.includes(role)) {
      throw new ForbiddenException('Admins may only invite Agents and Viewers.');
    }
    await this.consumeLimit(rateKey, 10, 3600);
    const email = normalizeEmail(emailInput);
    const existingMember = await this.prisma.membership.findFirst({
      where: { organizationId, user: { email } },
    });
    if (existingMember) throw new ConflictException('This user is already a member.');
    const activeInvite = await this.prisma.invitation.findFirst({
      where: {
        organizationId,
        email,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    if (activeInvite)
      throw new ConflictException('An active invitation already exists for this email.');

    const token = createSecret();
    const invitation = await this.prisma.invitation.create({
      data: {
        organizationId,
        email,
        role,
        tokenHash: hashSecret(token),
        expiresAt: new Date(Date.now() + INVITATION_LIFETIME_DAYS * 86400_000),
      },
      include: { organization: { select: { name: true } } },
    });
    const url = new URL(
      `/invitations/accept#token=${token}`,
      process.env.WEB_ORIGIN ?? 'http://localhost:3000',
    ).toString();
    const roleLabel = role.charAt(0).toUpperCase() + role.slice(1).toLowerCase();
    try {
      await this.email.send({
        to: email,
        subject: `Invitation to join ${invitation.organization.name} on HelpFlow`,
        text: `You were invited to join ${invitation.organization.name} on HelpFlow as ${roleLabel}. Sign in or create and verify your HelpFlow account using ${email}, then accept within ${INVITATION_LIFETIME_DAYS} days: ${url}`,
        html: renderBrandedEmailHtml({
          title: `Join ${invitation.organization.name} on HelpFlow`,
          paragraphs: [
            `You have been invited to join ${invitation.organization.name} as ${roleLabel}.`,
            `Sign in or create and verify a HelpFlow account with ${email}, then review this invitation within ${INVITATION_LIFETIME_DAYS} days.`,
          ],
          ctaLabel: 'Review invitation',
          ctaUrl: url,
          footerNote: `This invitation expires in ${INVITATION_LIFETIME_DAYS} days and can only be accepted by ${email}.`,
        }),
      });
    } catch (error) {
      await this.prisma.invitation
        .deleteMany({ where: { id: invitation.id } })
        .catch(() => undefined);
      throw error;
    }
    await this.audit(organizationId, actorId, 'invitation.created', invitation.id);
    return { invitation: { id: invitation.id, email, role, expiresAt: invitation.expiresAt } };
  }

  async revoke(actorId: string, organizationId: string, invitationId: string) {
    const result = await this.prisma.invitation.updateMany({
      where: {
        id: invitationId,
        organizationId,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { revokedAt: new Date() },
    });
    if (result.count !== 1) throw new NotFoundException('Active invitation not found.');
    await this.audit(organizationId, actorId, 'invitation.revoked', invitationId);
    return { message: 'Invitation revoked.' };
  }

  async invitations(organizationId: string) {
    const rows = await this.prisma.invitation.findMany({
      where: { organizationId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    return { invitations: rows };
  }

  async acceptInvitation(
    userId: string,
    email: string,
    emailVerifiedAt: Date | null,
    token: string,
    rateKey: string,
  ) {
    this.requireVerified(emailVerifiedAt);
    await this.consumeLimit(rateKey, 15, 900);
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash: hashSecret(token) },
      select: {
        id: true,
        organizationId: true,
        email: true,
        role: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
        organization: { select: { deletedAt: true } },
      },
    });
    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.revokedAt ||
      invitation.organization.deletedAt ||
      invitation.expiresAt <= new Date()
    ) {
      throw new NotFoundException('Invitation is invalid, expired, or already used.');
    }
    if (normalizeEmail(email) !== invitation.email)
      throw new ForbiddenException('This invitation belongs to a different email address.');
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.invitation.updateMany({
        where: {
          id: invitation.id,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          organization: { is: { deletedAt: null } },
        },
        data: { acceptedAt: new Date() },
      });
      if (claimed.count !== 1) throw new ConflictException('Invitation has already been used.');
      await tx.membership.create({
        data: { organizationId: invitation.organizationId, userId, role: invitation.role },
      });
      await tx.auditEvent.create({
        data: {
          organizationId: invitation.organizationId,
          actorUserId: userId,
          action: 'invitation.accepted',
          targetType: 'invitation',
          targetId: invitation.id,
        },
      });
    });
    return { organizationId: invitation.organizationId, role: invitation.role };
  }

  async rejectInvitation(emailInput: string, token: string, rateKey: string) {
    await this.consumeLimit(rateKey, 15, 900);
    const result = await this.prisma.invitation.updateMany({
      where: {
        tokenHash: hashSecret(token),
        email: normalizeEmail(emailInput),
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { revokedAt: new Date() },
    });
    if (result.count !== 1)
      throw new NotFoundException('Invitation is invalid, expired, or already used.');
    return { message: 'Invitation declined.' };
  }

  async updateMemberRole(
    actorId: string,
    organizationId: string,
    memberId: string,
    requestedRole: OrganizationRole,
    actorRole: OrganizationRole,
  ) {
    const target = await this.prisma.membership.findFirst({
      where: { id: memberId, organizationId },
    });
    if (!target) throw new NotFoundException('Member not found.');
    if (
      target.role === OrganizationRole.OWNER ||
      requestedRole === OrganizationRole.OWNER ||
      target.userId === actorId
    ) {
      throw new ForbiddenException('Ownership changes use the dedicated transfer action.');
    }
    if (
      actorRole === OrganizationRole.ADMIN &&
      (!BASIC_MEMBER_ROLES.includes(target.role) || !BASIC_MEMBER_ROLES.includes(requestedRole))
    ) {
      throw new ForbiddenException('Admins may only manage Agent and Viewer memberships.');
    }
    if (requestedRole === OrganizationRole.CUSTOMER)
      throw new BadRequestException(
        'Customer identity is not assigned through team membership management.',
      );
    const updated = await this.prisma.membership.update({
      where: { id: memberId },
      data: { role: requestedRole },
    });
    await this.audit(organizationId, actorId, 'membership.role_changed', memberId);
    return { member: { id: updated.id, role: updated.role } };
  }

  async removeMember(
    actorId: string,
    organizationId: string,
    memberId: string,
    actorRole: OrganizationRole,
  ) {
    const target = await this.prisma.membership.findFirst({
      where: { id: memberId, organizationId },
    });
    if (!target) throw new NotFoundException('Member not found.');
    if (target.role === OrganizationRole.OWNER)
      throw new ForbiddenException('Transfer ownership before removing an Owner.');
    if (actorRole === OrganizationRole.ADMIN && !BASIC_MEMBER_ROLES.includes(target.role)) {
      throw new ForbiddenException('Admins may only remove Agent and Viewer memberships.');
    }
    await this.prisma.membership.delete({ where: { id: memberId } });
    await this.audit(organizationId, actorId, 'membership.removed', memberId);
    return { message: 'Member removed.' };
  }

  async transferOwnership(actorId: string, organizationId: string, targetUserId: string) {
    if (actorId === targetUserId)
      throw new BadRequestException('Choose another organization member.');
    const target = await this.prisma.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId: targetUserId } },
    });
    if (!target) throw new NotFoundException('Target member not found.');
    if (target.role === OrganizationRole.CUSTOMER)
      throw new BadRequestException('Customer accounts cannot own organizations.');
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.membership.updateMany({
        where: { organizationId, userId: actorId, role: OrganizationRole.OWNER },
        data: { role: OrganizationRole.ADMIN },
      });
      if (changed.count !== 1)
        throw new ForbiddenException('Only the current Owner can transfer ownership.');
      await tx.membership.update({
        where: { id: target.id },
        data: { role: OrganizationRole.OWNER },
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId: actorId,
          action: 'organization.ownership_transferred',
          targetType: 'membership',
          targetId: target.id,
        },
      });
    });
    return { message: 'Organization ownership transferred.' };
  }

  async deleteSelf(userId: string, organizationId: string) {
    const membership = await this.prisma.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
    });
    if (!membership) throw new NotFoundException('Organization not found.');
    if (membership.role === OrganizationRole.OWNER)
      throw new ForbiddenException('Transfer ownership before leaving this organization.');
    await this.prisma.membership.delete({ where: { id: membership.id } });
    await this.audit(organizationId, userId, 'membership.left', membership.id);
    return { message: 'You left the organization.' };
  }

  private requireVerified(value: Date | null) {
    if (!value) throw new ForbiddenException('Verify your email before this action.');
  }

  private async consumeLimit(key: string, limit: number, seconds: number) {
    if (!(await this.redis.consumeRateLimit(key, limit, seconds))) {
      throw new HttpException(
        'Too many invitations. Try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private audit(organizationId: string, actorUserId: string, action: string, targetId: string) {
    return this.prisma.auditEvent.create({
      data: {
        organizationId,
        actorUserId,
        action,
        targetType: action.startsWith('invitation.')
          ? 'invitation'
          : action.startsWith('organization.')
            ? 'organization'
            : 'membership',
        targetId,
      },
    });
  }
}
