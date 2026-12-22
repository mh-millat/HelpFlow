import { ConflictException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';
import { CustomersService, contactData } from '../src/customers/customers.service';
import { CreateCustomerDto, ListCustomersQueryDto } from '../src/customers/customers.dto';

const orgA = 'db942f29-3ea2-4502-8b24-4196976f8d01';
const orgB = '886f360b-c83e-4444-8523-49f91ae20686';
const customerId = '70f135a3-f9a4-4d16-9b82-37a988d0d11b';

describe('CustomersService', () => {
  it('scopes list search and cursor pagination to the requested organization', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValue([{ id: customerId }, { id: 'second' }, { id: 'third' }]);
    const service = new CustomersService({ customer: { findMany } } as never);
    const result = await service.list(orgA, { q: 'ada', cursor: customerId, limit: 2 });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizationId: orgA, id: { gt: customerId } }),
        take: 3,
      }),
    );
    expect(result.customers).toHaveLength(2);
    expect(result.nextCursor).toBe('second');
    expect(findMany.mock.calls[0]?.[0].where.OR).toBeDefined();
  });

  it('returns not found when the customer belongs to another organization', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const service = new CustomersService({ customer: { findFirst } } as never);
    await expect(service.get(orgA, customerId)).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: customerId, organizationId: orgA } }),
    );
    expect(orgB).not.toBe(orgA);
  });

  it('looks up customer self-service only by the current organization membership', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    const service = new CustomersService({ customer: { findUnique } } as never);
    await expect(service.getSelf(orgA, customerId)).rejects.toBeInstanceOf(NotFoundException);
    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId_accountUserId: { organizationId: orgA, accountUserId: customerId },
        },
      }),
    );
  });

  it('deletes only a profile in the authorized organization', async () => {
    const deleteMany = vi.fn().mockResolvedValue({ count: 0 });
    const service = new CustomersService({ customer: { deleteMany } } as never);
    await expect(service.remove(orgA, customerId)).rejects.toBeInstanceOf(NotFoundException);
    expect(deleteMany).toHaveBeenCalledWith({ where: { id: customerId, organizationId: orgA } });
  });

  it('normalizes contact values and rejects duplicate contact points', () => {
    expect(contactData([{ kind: 'EMAIL', value: ' A@Example.com ' }])).toEqual([
      { kind: 'EMAIL', value: 'A@Example.com', normalized: 'a@example.com', isPrimary: true },
    ]);
    expect(() =>
      contactData([
        { kind: 'PHONE', value: '+1 (555) 111-2222' },
        { kind: 'PHONE', value: '+15551112222' },
      ]),
    ).toThrow(ConflictException);
  });

  it('validates contact formats and trims profile names', async () => {
    const valid = plainToInstance(CreateCustomerDto, {
      name: ' Ada Lovelace ',
      contacts: [
        { kind: 'EMAIL', value: 'ada@example.com' },
        { kind: 'PHONE', value: '+1 555 111 2222' },
      ],
    });
    expect(valid.name).toBe('Ada Lovelace');
    expect(await validate(valid)).toHaveLength(0);
    const invalid = plainToInstance(CreateCustomerDto, {
      name: 'Ada',
      contacts: [{ kind: 'EMAIL', value: 'not-an-email' }],
    });
    expect((await validate(invalid)).some((error) => error.property === 'contacts')).toBe(true);
  });

  it('converts and bounds pagination query input', async () => {
    const query = plainToInstance(ListCustomersQueryDto, { limit: '101' });
    expect(query.limit).toBe(101);
    expect((await validate(query)).some((error) => error.property === 'limit')).toBe(true);
  });

  it('records identity link and history in the same transaction', async () => {
    const createLink = vi.fn().mockResolvedValue({ id: 'link-id' });
    const createEvent = vi.fn().mockResolvedValue({ id: 'event-id' });
    const transaction = vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        customerIdentityLink: { create: createLink },
        customerHistoryEvent: { create: createEvent },
      }),
    );
    const service = new CustomersService({
      customer: { findFirst: vi.fn().mockResolvedValue({ id: customerId }) },
      $transaction: transaction,
    } as never);
    await service.linkIdentity(orgA, customerId, 'anonymous-session-123');
    expect(createLink).toHaveBeenCalledWith({
      data: { organizationId: orgA, customerId, anonymousId: 'anonymous-session-123' },
    });
    expect(createEvent).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId: orgA,
        customerId,
        eventType: 'IDENTITY_LINKED',
      }),
    });
  });
});
