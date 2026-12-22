import 'reflect-metadata';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

async function run() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(
      'Usage: node apps/api/dist/commands/provision-platform-owner.js <verified-account-email>',
    );
  }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must be configured.');

  const prompt = createInterface({ input: stdin, output: stdout });
  const confirmation = await prompt.question(
    `Type ${email} to confirm one-time Platform Owner provisioning: `,
  );
  prompt.close();
  if (confirmation.trim().toLowerCase() !== email)
    throw new Error('Confirmation did not match; no change was made.');

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(70420261221)`;
      const current = await tx.user.findUnique({
        where: { email },
        select: { id: true, emailVerifiedAt: true, status: true },
      });
      if (!current || !current.emailVerifiedAt || current.status !== 'ACTIVE') {
        throw new Error('Target must be an existing active, email-verified account.');
      }
      const existing = await tx.user.findFirst({
        where: { isPlatformOwner: true },
        select: { id: true },
      });
      if (existing)
        throw new Error('A Platform Owner is already provisioned; this command is one-time.');
      await tx.user.update({ where: { id: current.id }, data: { isPlatformOwner: true } });
      await tx.auditEvent.create({
        data: {
          actorUserId: current.id,
          action: 'platform.owner_provisioned',
          targetType: 'platform_user',
          targetId: current.id,
        },
      });
    });
    stdout.write('Platform Owner provisioned. Platform Support remains disabled.\n');
  } finally {
    await prisma.$disconnect();
  }
}

void run().catch((error: unknown) => {
  const safeMessage = error instanceof Error ? error.message : 'Provisioning failed.';
  process.stderr.write(`${safeMessage}\n`);
  process.exitCode = 1;
});
