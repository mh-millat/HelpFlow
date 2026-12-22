import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CoBrowsingConsentStatus, OrganizationRole } from '../generated/prisma/enums';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';

const REQUEST_TTL_MS = 10 * 60_000;

@Injectable()
export class CoBrowsingService {
  constructor(private readonly prisma: PrismaService) {}

  private async staffTicket(
    organizationId: string,
    ticketId: string,
    userId: string,
    role: OrganizationRole,
  ) {
    if (role === OrganizationRole.CUSTOMER)
      throw new ForbiddenException('Only organization staff may manage co-browsing requests.');
    const ticket = await this.prisma.ticket.findFirst({
      where: {
        organizationId,
        id: ticketId,
        ...(role === OrganizationRole.AGENT || role === OrganizationRole.SUPERVISOR
          ? { assignee: { is: { userId } } }
          : {}),
      },
      select: { id: true, customerId: true, customer: { select: { accountUserId: true } } },
    });
    if (!ticket) throw new NotFoundException('Ticket not found.');
    return ticket;
  }

  private async customerOwnsTicket(organizationId: string, ticketId: string, userId: string) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { organizationId, id: ticketId, customer: { is: { accountUserId: userId } } },
      select: { customerId: true },
    });
    if (!ticket) throw new NotFoundException('Ticket not found.');
    return ticket.customerId;
  }

  private async expireRequests(organizationId: string, ticketId: string) {
    const expired = await this.prisma.coBrowsingConsent.findMany({
      where: {
        organizationId,
        ticketId,
        status: { in: [CoBrowsingConsentStatus.REQUESTED, CoBrowsingConsentStatus.CONSENTED] },
        expiresAt: { lte: new Date() },
      },
      select: { id: true, requestedByUserId: true },
      take: 100,
    });
    for (const item of expired) {
      await this.prisma.$transaction(async (tx) => {
        const changed = await tx.coBrowsingConsent.updateMany({
          where: {
            id: item.id,
            organizationId,
            status: { in: [CoBrowsingConsentStatus.REQUESTED, CoBrowsingConsentStatus.CONSENTED] },
          },
          data: { status: CoBrowsingConsentStatus.EXPIRED },
        });
        if (changed.count)
          await tx.auditEvent.create({
            data: {
              organizationId,
              actorUserId: item.requestedByUserId,
              action: 'cobrowsing.request_expired',
              targetType: 'cobrowsing_consent',
              targetId: item.id,
            },
          });
      });
    }
  }

  async request(
    organizationId: string,
    ticketId: string,
    actorUserId: string,
    role: OrganizationRole,
  ) {
    const ticket = await this.staffTicket(organizationId, ticketId, actorUserId, role);
    if (!ticket.customer.accountUserId)
      throw new ConflictException('Customer must have a HelpFlow account to provide consent.');
    const expiresAt = new Date(Date.now() + REQUEST_TTL_MS);
    try {
      const record = await this.prisma.$transaction(async (tx) => {
        const created = await tx.coBrowsingConsent.create({
          data: {
            organizationId,
            ticketId,
            customerId: ticket.customerId,
            requestedByUserId: actorUserId,
            expiresAt,
          },
          select: { id: true, status: true, requestedAt: true, expiresAt: true },
        });
        await tx.auditEvent.create({
          data: {
            organizationId,
            actorUserId,
            action: 'cobrowsing.consent_requested',
            targetType: 'cobrowsing_consent',
            targetId: created.id,
          },
        });
        return created;
      });
      return {
        ...record,
        captureAvailable: false,
        message:
          'Consent request recorded. Live capture is disabled until transport and privacy review are complete.',
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException(
          'This ticket already has a pending consent request or session.',
        );
      throw error;
    }
  }

  async listForStaff(
    organizationId: string,
    ticketId: string,
    userId: string,
    role: OrganizationRole,
  ) {
    await this.staffTicket(organizationId, ticketId, userId, role);
    await this.expireRequests(organizationId, ticketId);
    const requests = await this.prisma.coBrowsingConsent.findMany({
      where: { organizationId, ticketId },
      select: {
        id: true,
        status: true,
        requestedAt: true,
        expiresAt: true,
        consentedAt: true,
        withdrawnAt: true,
        closedAt: true,
        requestedBy: { select: { id: true, name: true } },
      },
      orderBy: { requestedAt: 'desc' },
      take: 20,
    });
    return { requests, captureAvailable: false };
  }

  async listForCustomer(organizationId: string, ticketId: string, userId: string) {
    await this.customerOwnsTicket(organizationId, ticketId, userId);
    await this.expireRequests(organizationId, ticketId);
    const requests = await this.prisma.coBrowsingConsent.findMany({
      where: {
        organizationId,
        ticketId,
        ticket: { is: { customer: { is: { accountUserId: userId } } } },
      },
      select: { id: true, status: true, requestedAt: true, expiresAt: true, consentedAt: true },
      orderBy: { requestedAt: 'desc' },
      take: 10,
    });
    return { requests, captureAvailable: false };
  }

  async consent(organizationId: string, ticketId: string, requestId: string, userId: string) {
    await this.customerOwnsTicket(organizationId, ticketId, userId);
    return this.changeCustomerConsent(
      organizationId,
      ticketId,
      requestId,
      userId,
      CoBrowsingConsentStatus.REQUESTED,
      CoBrowsingConsentStatus.CONSENTED,
      'cobrowsing.consent_granted',
      { expiresAt: { gt: new Date() } },
      { consentedAt: new Date() },
    );
  }

  async withdraw(organizationId: string, ticketId: string, requestId: string, userId: string) {
    await this.customerOwnsTicket(organizationId, ticketId, userId);
    return this.changeCustomerConsent(
      organizationId,
      ticketId,
      requestId,
      userId,
      CoBrowsingConsentStatus.CONSENTED,
      CoBrowsingConsentStatus.WITHDRAWN,
      'cobrowsing.consent_withdrawn',
      {},
      { withdrawnAt: new Date() },
    );
  }

  private async changeCustomerConsent(
    organizationId: string,
    ticketId: string,
    requestId: string,
    userId: string,
    from: CoBrowsingConsentStatus,
    to: CoBrowsingConsentStatus,
    action: string,
    extraWhere: { expiresAt?: { gt: Date } },
    timestamps: { consentedAt?: Date; withdrawnAt?: Date },
  ) {
    const changed = await this.prisma.$transaction(async (tx) => {
      const result = await tx.coBrowsingConsent.updateMany({
        where: {
          id: requestId,
          organizationId,
          ticketId,
          status: from,
          ticket: { is: { customer: { is: { accountUserId: userId } } } },
          ...extraWhere,
        },
        data: { status: to, ...timestamps },
      });
      if (result.count !== 1) return false;
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId: userId,
          action,
          targetType: 'cobrowsing_consent',
          targetId: requestId,
        },
      });
      return true;
    });
    if (!changed) throw new ConflictException('This consent request is no longer available.');
    return { status: to, captureAvailable: false };
  }

  async close(
    organizationId: string,
    ticketId: string,
    requestId: string,
    actorUserId: string,
    role: OrganizationRole,
  ) {
    await this.staffTicket(organizationId, ticketId, actorUserId, role);
    const changed = await this.prisma.$transaction(async (tx) => {
      const result = await tx.coBrowsingConsent.updateMany({
        where: {
          id: requestId,
          organizationId,
          ticketId,
          status: { in: [CoBrowsingConsentStatus.REQUESTED, CoBrowsingConsentStatus.CONSENTED] },
        },
        data: { status: CoBrowsingConsentStatus.CLOSED, closedAt: new Date() },
      });
      if (!result.count) return false;
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: 'cobrowsing.request_closed',
          targetType: 'cobrowsing_consent',
          targetId: requestId,
        },
      });
      return true;
    });
    if (!changed) throw new ConflictException('This co-browsing request is already closed.');
    return { status: CoBrowsingConsentStatus.CLOSED, captureAvailable: false };
  }
}
