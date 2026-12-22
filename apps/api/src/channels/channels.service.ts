import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class ChannelsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string) {
    const channels = await this.prisma.organizationChannel.findMany({
      where: { organizationId },
      orderBy: [{ kind: 'asc' }, { displayName: 'asc' }],
      select: {
        id: true,
        kind: true,
        provider: true,
        displayName: true,
        status: true,
        lastErrorCode: true,
        lastCheckedAt: true,
      },
    });
    return { channels };
  }
}
