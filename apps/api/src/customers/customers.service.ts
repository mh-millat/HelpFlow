import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import type { CreateCustomerDto, CustomerContactDto, UpdateCustomerDto } from './customers.dto';

const customerSelect = {
  id: true,
  organizationId: true,
  name: true,
  company: true,
  notes: true,
  tags: true,
  createdAt: true,
  updatedAt: true,
  contacts: { orderBy: [{ isPrimary: 'desc' as const }, { kind: 'asc' as const }] },
};

export function contactData(contacts: CustomerContactDto[] = []) {
  const normalized = contacts.map((contact) => ({
    kind: contact.kind,
    value: contact.value.trim(),
    normalized:
      contact.kind === 'EMAIL'
        ? contact.value.trim().toLocaleLowerCase('en-US')
        : contact.value.replace(/[^+\d]/g, ''),
  }));
  for (const kind of ['EMAIL', 'PHONE']) {
    const values = normalized
      .filter((contact) => contact.kind === kind)
      .map((contact) => contact.normalized);
    if (new Set(values).size !== values.length)
      throw new ConflictException(`Duplicate ${kind.toLowerCase()} contact.`);
  }
  return normalized.map((contact, index) => ({ ...contact, isPrimary: index === 0 }));
}

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    organizationId: string,
    query: {
      q?: string;
      contact?: string;
      contactKind?: 'EMAIL' | 'PHONE';
      cursor?: string;
      limit?: number;
    },
  ) {
    const limit = query.limit ?? 25;
    const search = query.q?.trim();
    const rows = await this.prisma.customer.findMany({
      where: {
        organizationId,
        ...(query.cursor ? { id: { gt: query.cursor } } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { company: { contains: search, mode: 'insensitive' } },
                { contacts: { some: { value: { contains: search, mode: 'insensitive' } } } },
              ],
            }
          : {}),
        ...(query.contact && query.contactKind
          ? {
              contacts: {
                some: {
                  kind: query.contactKind,
                  normalized:
                    query.contactKind === 'EMAIL'
                      ? query.contact.trim().toLowerCase()
                      : query.contact.replace(/[^+\d]/g, ''),
                },
              },
            }
          : {}),
      },
      take: limit + 1,
      orderBy: { id: 'asc' },
      select: customerSelect,
    });
    const hasMore = rows.length > limit;
    const customers = hasMore ? rows.slice(0, limit) : rows;
    return { customers, nextCursor: hasMore ? (customers.at(-1)?.id ?? null) : null };
  }

  async create(organizationId: string, input: CreateCustomerDto) {
    const contacts = contactData(input.contacts);
    return {
      customer: await this.prisma.customer.create({
        data: {
          organizationId,
          name: input.name.trim(),
          company: input.company?.trim() || null,
          notes: input.notes?.trim() || null,
          tags: [...new Set((input.tags ?? []).map((tag) => tag.trim()).filter(Boolean))],
          contacts: { create: contacts },
        },
        select: customerSelect,
      }),
    };
  }

  async get(organizationId: string, customerId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, organizationId },
      select: {
        ...customerSelect,
        identityLinks: {
          orderBy: { linkedAt: 'desc' },
          select: { id: true, anonymousId: true, linkedAt: true },
        },
      },
    });
    if (!customer) throw new NotFoundException('Customer not found.');
    return { customer };
  }

  async getSelf(organizationId: string, userId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { organizationId_accountUserId: { organizationId, accountUserId: userId } },
      select: {
        id: true,
        name: true,
        company: true,
        tags: true,
        contacts: { orderBy: [{ isPrimary: 'desc' }, { kind: 'asc' }] },
        createdAt: true,
        updatedAt: true,
      },
    });
    if (!customer) throw new NotFoundException('Your customer profile has not been created yet.');
    return { customer };
  }

  async createSelf(organizationId: string, userId: string, input: CreateCustomerDto) {
    const contacts = contactData(input.contacts);
    try {
      const customer = await this.prisma.customer.create({
        data: {
          organizationId,
          accountUserId: userId,
          name: input.name.trim(),
          company: input.company?.trim() || null,
          tags: [...new Set((input.tags ?? []).map((tag) => tag.trim()).filter(Boolean))],
          contacts: { create: contacts },
          historyEvents: {
            create: { eventType: 'PROFILE_CREATED', summary: 'Customer profile created.' },
          },
        },
        select: {
          id: true,
          name: true,
          company: true,
          tags: true,
          contacts: { orderBy: [{ isPrimary: 'desc' }, { kind: 'asc' }] },
          createdAt: true,
          updatedAt: true,
        },
      });
      return { customer };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Your customer profile already exists.');
      }
      throw error;
    }
  }

  async updateSelf(organizationId: string, userId: string, input: UpdateCustomerDto) {
    const existing = await this.prisma.customer.findUnique({
      where: { organizationId_accountUserId: { organizationId, accountUserId: userId } },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Your customer profile has not been created yet.');
    const { contacts, tags } = input;
    const customer = await this.prisma.customer.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.company !== undefined ? { company: input.company?.trim() || null } : {}),
        ...(tags !== undefined
          ? { tags: [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))] }
          : {}),
        ...(contacts !== undefined
          ? { contacts: { deleteMany: {}, create: contactData(contacts) } }
          : {}),
      },
      select: {
        id: true,
        name: true,
        company: true,
        tags: true,
        contacts: { orderBy: [{ isPrimary: 'desc' }, { kind: 'asc' }] },
        createdAt: true,
        updatedAt: true,
      },
    });
    return { customer };
  }

  async selfHistory(organizationId: string, userId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { organizationId_accountUserId: { organizationId, accountUserId: userId } },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Your customer profile has not been created yet.');
    return this.history(organizationId, customer.id);
  }

  async update(organizationId: string, customerId: string, input: UpdateCustomerDto) {
    const exists = await this.prisma.customer.findFirst({
      where: { id: customerId, organizationId },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Customer not found.');
    const { contacts, ...fields } = input;
    const data: Prisma.CustomerUpdateInput = {
      ...(fields.name !== undefined ? { name: fields.name.trim() } : {}),
      ...(fields.company !== undefined ? { company: fields.company?.trim() || null } : {}),
      ...(fields.notes !== undefined ? { notes: fields.notes?.trim() || null } : {}),
      ...(fields.tags !== undefined
        ? { tags: [...new Set(fields.tags.map((tag) => tag.trim()).filter(Boolean))] }
        : {}),
      ...(contacts !== undefined
        ? { contacts: { deleteMany: {}, create: contactData(contacts) } }
        : {}),
    };
    try {
      return {
        customer: await this.prisma.customer.update({
          where: { id: customerId },
          data,
          select: customerSelect,
        }),
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025')
        throw new NotFoundException('Customer not found.');
      throw error;
    }
  }

  async remove(organizationId: string, customerId: string) {
    const result = await this.prisma.customer.deleteMany({
      where: { id: customerId, organizationId },
    });
    if (result.count === 0) throw new NotFoundException('Customer not found.');
    return { deleted: true };
  }

  async history(organizationId: string, customerId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, organizationId },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Customer not found.');
    const events = await this.prisma.customerHistoryEvent.findMany({
      where: { organizationId, customerId },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
    return { events };
  }

  async linkIdentity(organizationId: string, customerId: string, anonymousId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, organizationId },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Customer not found.');
    try {
      const link = await this.prisma.$transaction(async (transaction) => {
        const created = await transaction.customerIdentityLink.create({
          data: { organizationId, customerId, anonymousId: anonymousId.trim() },
        });
        await transaction.customerHistoryEvent.create({
          data: {
            organizationId,
            customerId,
            eventType: 'IDENTITY_LINKED',
            summary: 'Anonymous support identity linked to this customer.',
          },
        });
        return created;
      });
      return { link };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(
          'This anonymous identity is already linked in this organization.',
        );
      }
      throw error;
    }
  }
}
