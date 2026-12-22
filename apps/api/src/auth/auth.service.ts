import {
  ConflictException,
  Injectable,
  HttpException,
  HttpStatus,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AccountStatus, MfaChallengePurpose } from '../generated/prisma/enums';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';
import { DevelopmentEmailSink, EmailSender, renderBrandedEmailHtml } from './email-sender';
import { createSecret, hashPassword, hashSecret, normalizeEmail, verifyPassword } from './security';
import {
  createRecoveryCodes,
  createTotpSecret,
  decryptTotpSecret,
  encryptTotpSecret,
  totpProvisioningUri,
  verifyTotp,
} from './mfa';

const SESSION_DAYS = 14;
const EMAIL_VERIFY_HOURS = 24;
const RESET_MINUTES = 30;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly email: EmailSender,
  ) {}

  async register(input: { email: string; name: string; password: string }, rateKey: string) {
    const email = normalizeEmail(input.email);
    await this.limit(`${rateKey}:${hashSecret(email)}`, 5, 3600);
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, emailVerifiedAt: true, status: true },
    });
    if (existing) {
      if (!existing.emailVerifiedAt && existing.status === AccountStatus.ACTIVE) {
        await this.issueVerificationToken(existing.id, email);
      }
      return { message: 'If registration can proceed, a verification email has been sent.' };
    }
    const user = await this.prisma.user.create({
      data: { email, name: input.name.trim(), passwordHash: await hashPassword(input.password) },
    });
    await this.issueVerificationToken(user.id, email);
    await this.prisma.auditEvent.create({
      data: {
        actorUserId: user.id,
        action: 'account.registered',
        targetType: 'user',
        targetId: user.id,
      },
    });
    return { message: 'If registration can proceed, a verification email has been sent.' };
  }

  async verifyEmail(emailInput: string, token: string, rateKey: string) {
    await this.limit(rateKey, 10, 900);
    const email = normalizeEmail(emailInput);
    const record = await this.prisma.emailToken.findFirst({
      where: {
        tokenHash: hashSecret(token),
        purpose: 'VERIFY_EMAIL',
        consumedAt: null,
        expiresAt: { gt: new Date() },
        user: { email },
      },
    });
    if (!record) throw new UnauthorizedException('Verification link is invalid or expired.');
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.emailToken.updateMany({
        where: { id: record.id, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1)
        throw new UnauthorizedException('Verification link is invalid or expired.');
      await tx.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } });
      await tx.auditEvent.create({
        data: {
          actorUserId: record.userId,
          action: 'account.email_verified',
          targetType: 'user',
          targetId: record.userId,
        },
      });
    });
    return { message: 'Email verified. You can now sign in.' };
  }

  async login(emailInput: string, password: string, rateKey: string) {
    const email = normalizeEmail(emailInput);
    await this.limit(`${rateKey}:${hashSecret(email)}`, 8, 900);
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (
      !user ||
      user.status !== AccountStatus.ACTIVE ||
      !(await verifyPassword(password, user.passwordHash))
    ) {
      throw new UnauthorizedException('Email or password is incorrect.');
    }
    const now = new Date();
    const [factor, enforcedMembership] = await Promise.all([
      this.prisma.mfaFactor.findUnique({ where: { userId: user.id }, select: { enabledAt: true } }),
      this.prisma.membership.findFirst({
        where: {
          userId: user.id,
          organization: { mfaPolicy: { enforcedAfter: { lte: now } } },
        },
        select: { id: true },
      }),
    ]);
    if (factor?.enabledAt || enforcedMembership) {
      const purpose = factor?.enabledAt
        ? MfaChallengePurpose.LOGIN
        : MfaChallengePurpose.REQUIRED_ENROLLMENT;
      const challengeToken = createSecret();
      await this.prisma.mfaChallenge.create({
        data: {
          userId: user.id,
          tokenHash: hashSecret(challengeToken),
          purpose,
          expiresAt: new Date(Date.now() + 5 * 60_000),
        },
      });
      return {
        mfaRequired: true as const,
        enrollmentRequired: purpose === MfaChallengePurpose.REQUIRED_ENROLLMENT,
        challengeToken,
      };
    }
    return this.createSession(user);
  }

  async createDevInboxScope(emailInput: string): Promise<string> {
    if (process.env.NODE_ENV === 'production') {
      throw new NotFoundException();
    }
    const email = normalizeEmail(emailInput);
    const scopeToken = createSecret();
    await this.redis.setExpiring(`dev:email-inbox:${hashSecret(scopeToken)}`, email, 30 * 60);
    return scopeToken;
  }

  async listDevEmails(scopeToken: string | undefined, sessionToken?: string) {
    if (process.env.NODE_ENV === 'production') {
      throw new NotFoundException();
    }
    let email: string | null = null;
    if (scopeToken) {
      email = await this.redis.getValue(`dev:email-inbox:${hashSecret(scopeToken)}`);
    }
    if (!email && sessionToken) {
      const session = await this.prisma.session.findUnique({
        where: { tokenHash: hashSecret(sessionToken) },
        select: {
          expiresAt: true,
          revokedAt: true,
          user: { select: { email: true, status: true } },
        },
      });
      if (
        session &&
        !session.revokedAt &&
        session.expiresAt > new Date() &&
        session.user.status === AccountStatus.ACTIVE
      ) {
        email = session.user.email;
      }
    }
    if (!email) {
      return { enabled: true, email: null, emails: [] };
    }
    if (!(this.email instanceof DevelopmentEmailSink)) {
      return { enabled: false, email: null, emails: [] };
    }
    const emails = await this.email.listForRecipient(email);
    return { enabled: true, email, emails };
  }

  async completeOidcLogin(userId: string, organizationId: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        status: AccountStatus.ACTIVE,
        emailVerifiedAt: { not: null },
        memberships: { some: { organizationId, role: { not: 'CUSTOMER' } } },
      },
    });
    if (!user) throw new UnauthorizedException('The organization account is unavailable.');
    const [factor, enforced] = await Promise.all([
      this.prisma.mfaFactor.findUnique({ where: { userId }, select: { enabledAt: true } }),
      this.prisma.membership.findFirst({
        where: {
          userId,
          organizationId,
          organization: { mfaPolicy: { enforcedAfter: { lte: new Date() } } },
        },
        select: { id: true },
      }),
    ]);
    if (factor?.enabledAt || enforced) {
      const purpose = factor?.enabledAt
        ? MfaChallengePurpose.LOGIN
        : MfaChallengePurpose.REQUIRED_ENROLLMENT;
      const challengeToken = createSecret();
      await this.prisma.mfaChallenge.create({
        data: {
          userId,
          tokenHash: hashSecret(challengeToken),
          purpose,
          expiresAt: new Date(Date.now() + 5 * 60_000),
        },
      });
      return {
        mfaRequired: true as const,
        enrollmentRequired: purpose === MfaChallengePurpose.REQUIRED_ENROLLMENT,
        challengeToken,
      };
    }
    return this.createSession(user);
  }

  async mfaStatus(userId: string) {
    const factor = await this.prisma.mfaFactor.findUnique({
      where: { userId },
      select: {
        enabledAt: true,
        recoveryCodes: { where: { consumedAt: null }, select: { id: true } },
      },
    });
    return {
      enabled: Boolean(factor?.enabledAt),
      enabledAt: factor?.enabledAt ?? null,
      recoveryCodesRemaining: factor?.enabledAt ? factor.recoveryCodes.length : 0,
    };
  }

  async startMfaEnrollment(userId: string, email: string) {
    const current = await this.prisma.mfaFactor.findUnique({
      where: { userId },
      select: { id: true, enabledAt: true },
    });
    if (current?.enabledAt) throw new ConflictException('MFA is already enabled.');
    const secret = createTotpSecret();
    const encryptedSecret = encryptTotpSecret(secret);
    await this.prisma.$transaction(async (tx) => {
      if (current) {
        await tx.mfaRecoveryCode.deleteMany({ where: { factorId: current.id } });
        await tx.mfaFactor.update({
          where: { id: current.id },
          data: { encryptedSecret, enabledAt: null },
        });
      } else {
        await tx.mfaFactor.create({ data: { userId, encryptedSecret } });
      }
      await tx.auditEvent.create({
        data: {
          actorUserId: userId,
          action: 'account.mfa_enrollment_started',
          targetType: 'user',
          targetId: userId,
        },
      });
    });
    return { secret, provisioningUri: totpProvisioningUri(secret, email) };
  }

  async confirmMfaEnrollment(userId: string, code: string, rateKey: string) {
    await this.limit(rateKey, 8, 900);
    const factor = await this.prisma.mfaFactor.findUnique({ where: { userId } });
    if (!factor || factor.enabledAt)
      throw new NotFoundException('Pending MFA enrollment not found.');
    const secret = decryptTotpSecret(factor.encryptedSecret);
    if (!verifyTotp(secret, code))
      throw new UnauthorizedException('The authenticator code is invalid.');
    const recovery = createRecoveryCodes();
    await this.prisma.$transaction(async (tx) => {
      const enabled = await tx.mfaFactor.updateMany({
        where: { id: factor.id, enabledAt: null },
        data: { enabledAt: new Date() },
      });
      if (enabled.count !== 1) throw new ConflictException('MFA enrollment changed; try again.');
      await tx.mfaRecoveryCode.createMany({
        data: recovery.hashes.map((codeHash) => ({ factorId: factor.id, codeHash })),
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: userId,
          action: 'account.mfa_enabled',
          targetType: 'user',
          targetId: userId,
        },
      });
    });
    return { enabled: true, recoveryCodes: recovery.codes };
  }

  async startRequiredMfaEnrollment(challengeToken: string, rateKey: string) {
    await this.limit(`${rateKey}:${hashSecret(challengeToken)}`, 5, 900);
    const challenge = await this.findChallenge(
      challengeToken,
      MfaChallengePurpose.REQUIRED_ENROLLMENT,
    );
    const user = await this.prisma.user.findUnique({
      where: { id: challenge.userId },
      select: { id: true, email: true },
    });
    if (!user) throw new UnauthorizedException('The MFA challenge is invalid or expired.');
    return {
      challengeToken,
      ...(await this.startMfaEnrollment(user.id, user.email)),
    };
  }

  async finishRequiredMfaEnrollment(challengeToken: string, code: string, rateKey: string) {
    await this.limit(`${rateKey}:${hashSecret(challengeToken)}`, 8, 900);
    const challenge = await this.findChallenge(
      challengeToken,
      MfaChallengePurpose.REQUIRED_ENROLLMENT,
    );
    const factor = await this.prisma.mfaFactor.findUnique({ where: { userId: challenge.userId } });
    if (!factor || factor.enabledAt)
      throw new NotFoundException('Pending MFA enrollment not found.');
    if (!verifyTotp(decryptTotpSecret(factor.encryptedSecret), code))
      throw new UnauthorizedException('The authenticator code is invalid.');
    const recovery = createRecoveryCodes();
    const user = await this.prisma.user.findUnique({ where: { id: challenge.userId } });
    if (!user || user.status !== AccountStatus.ACTIVE)
      throw new UnauthorizedException('The MFA challenge is invalid or expired.');
    const session = await this.completeMfaChallenge(
      challenge,
      user,
      factor.id,
      undefined,
      recovery,
    );
    return { ...session, recoveryCodes: recovery.codes };
  }

  async verifyMfaChallenge(challengeToken: string, code: string, rateKey: string) {
    await this.limit(`${rateKey}:${hashSecret(challengeToken)}`, 8, 900);
    const challenge = await this.findChallenge(challengeToken, MfaChallengePurpose.LOGIN);
    const user = await this.prisma.user.findUnique({ where: { id: challenge.userId } });
    if (!user || user.status !== AccountStatus.ACTIVE)
      throw new UnauthorizedException('The MFA challenge is invalid or expired.');
    const factor = await this.prisma.mfaFactor.findUnique({ where: { userId: user.id } });
    if (!factor?.enabledAt) throw new UnauthorizedException('MFA is not enabled for this account.');
    const secret = decryptTotpSecret(factor.encryptedSecret);
    const isTotp = verifyTotp(secret, code);
    let recoveryHash: string | undefined;
    if (!isTotp) {
      const normalized = code.trim().replaceAll('-', '').toUpperCase();
      if (!/^[0-9A-F]{24}$/.test(normalized))
        throw new UnauthorizedException('The authenticator or recovery code is invalid.');
      recoveryHash = hashSecret(normalized);
    }
    return this.completeMfaChallenge(challenge, user, factor.id, recoveryHash);
  }

  async disableMfa(userId: string, password: string, code: string, rateKey: string) {
    await this.limit(rateKey, 8, 900);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await verifyPassword(password, user.passwordHash)))
      throw new UnauthorizedException('Password or MFA code is incorrect.');
    const enforced = await this.prisma.membership.findFirst({
      where: { userId, organization: { mfaPolicy: { enforcedAfter: { lte: new Date() } } } },
      select: { id: true },
    });
    if (enforced)
      throw new ConflictException('An organization currently requires MFA for this account.');
    const factor = await this.prisma.mfaFactor.findUnique({ where: { userId } });
    if (!factor?.enabledAt) throw new NotFoundException('MFA is not enabled.');
    let recoveryHash: string | undefined;
    if (!verifyTotp(decryptTotpSecret(factor.encryptedSecret), code)) {
      const normalized = code.trim().replaceAll('-', '').toUpperCase();
      if (!/^[0-9A-F]{24}$/.test(normalized))
        throw new UnauthorizedException('Password or MFA code is incorrect.');
      recoveryHash = hashSecret(normalized);
    }
    return this.prisma.$transaction(async (tx) => {
      if (recoveryHash) {
        const claimed = await tx.mfaRecoveryCode.updateMany({
          where: { factorId: factor.id, codeHash: recoveryHash, consumedAt: null },
          data: { consumedAt: new Date() },
        });
        if (claimed.count !== 1)
          throw new UnauthorizedException('Password or MFA code is incorrect.');
      }
      await tx.mfaFactor.delete({ where: { id: factor.id } });
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: userId,
          action: 'account.mfa_disabled',
          targetType: 'user',
          targetId: userId,
        },
      });
      return { message: 'MFA disabled. All sessions were signed out.' };
    });
  }

  private async findChallenge(token: string, purpose: MfaChallengePurpose) {
    const challenge = await this.prisma.mfaChallenge.findFirst({
      where: {
        tokenHash: hashSecret(token),
        purpose,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true, userId: true, purpose: true },
    });
    if (!challenge) throw new UnauthorizedException('The MFA challenge is invalid or expired.');
    return challenge;
  }

  private async completeMfaChallenge(
    challenge: { id: string; userId: string; purpose: MfaChallengePurpose },
    user: {
      id: string;
      email: string;
      name: string;
      emailVerifiedAt: Date | null;
      isPlatformOwner: boolean;
    },
    factorId: string,
    recoveryHash?: string,
    recovery?: { codes: string[]; hashes: string[] },
  ) {
    const token = createSecret();
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.mfaChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() },
      });
      if (claimed.count !== 1)
        throw new UnauthorizedException('The MFA challenge is invalid or expired.');
      if (recoveryHash) {
        const consumed = await tx.mfaRecoveryCode.updateMany({
          where: { factorId, codeHash: recoveryHash, consumedAt: null },
          data: { consumedAt: new Date() },
        });
        if (consumed.count !== 1)
          throw new UnauthorizedException('The authenticator or recovery code is invalid.');
      }
      if (recovery) {
        const enabled = await tx.mfaFactor.updateMany({
          where: { id: factorId, enabledAt: null },
          data: { enabledAt: new Date() },
        });
        if (enabled.count !== 1) throw new ConflictException('MFA enrollment changed; try again.');
        await tx.mfaRecoveryCode.createMany({
          data: recovery.hashes.map((codeHash) => ({ factorId, codeHash })),
        });
      }
      const session = await tx.session.create({
        data: { userId: user.id, tokenHash: hashSecret(token), expiresAt },
        select: { id: true },
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: user.id,
          action: recovery ? 'account.mfa_enabled' : 'account.signed_in',
          targetType: recovery ? 'user' : 'session',
          targetId: recovery ? user.id : session.id,
        },
      });
      return { token, expiresAt, sessionId: session.id, user: this.publicUser(user) };
    });
  }

  private async createSession(user: {
    id: string;
    email: string;
    name: string;
    emailVerifiedAt: Date | null;
    isPlatformOwner: boolean;
  }) {
    const token = createSecret();
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
    const session = await this.prisma.session.create({
      data: { userId: user.id, tokenHash: hashSecret(token), expiresAt },
      select: { id: true },
    });
    await this.prisma.auditEvent.create({
      data: {
        actorUserId: user.id,
        action: 'account.signed_in',
        targetType: 'session',
        targetId: session.id,
      },
    });
    return { token, expiresAt, sessionId: session.id, user: this.publicUser(user) };
  }

  async logout(sessionId: string) {
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      select: { userId: true },
    });
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (session)
      await this.prisma.auditEvent.create({
        data: {
          actorUserId: session.userId,
          action: 'account.signed_out',
          targetType: 'session',
          targetId: sessionId,
        },
      });
    return { message: 'Signed out.' };
  }

  async sessions(userId: string, currentSessionId: string) {
    const sessions = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: 'desc' },
    });
    return {
      sessions: sessions.map((session) => ({
        ...session,
        current: session.id === currentSessionId,
      })),
    };
  }

  async revokeSession(userId: string, sessionId: string) {
    const result = await this.prisma.session.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (result.count !== 1)
      throw new UnauthorizedException('Session not found or already revoked.');
    await this.prisma.auditEvent.create({
      data: {
        actorUserId: userId,
        action: 'account.session_revoked',
        targetType: 'session',
        targetId: sessionId,
      },
    });
    return { message: 'Session revoked.' };
  }

  async forgotPassword(emailInput: string, rateKey: string) {
    await this.limit(rateKey, 5, 3600);
    const user = await this.prisma.user.findUnique({
      where: { email: normalizeEmail(emailInput) },
    });
    if (user && user.status === AccountStatus.ACTIVE) {
      const token = createSecret();
      await this.prisma.emailToken.create({
        data: {
          userId: user.id,
          tokenHash: hashSecret(token),
          purpose: 'PASSWORD_RESET',
          expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000),
        },
      });
      const resetUrl = this.webUrl(
        `/reset-password#email=${encodeURIComponent(user.email)}&token=${token}`,
      );
      await this.email.send({
        to: user.email,
        subject: 'Reset your HelpFlow password',
        text: `Reset your HelpFlow password within ${RESET_MINUTES} minutes: ${resetUrl}`,
        html: renderBrandedEmailHtml({
          title: 'Reset your HelpFlow password',
          paragraphs: [
            'A password reset was requested for your HelpFlow account.',
            `This link expires in ${RESET_MINUTES} minutes and can be used once.`,
          ],
          ctaLabel: 'Reset password',
          ctaUrl: resetUrl,
          footerNote: 'If you did not request a password reset, you can safely ignore this email.',
        }),
      });
    }
    return { message: 'If an active account matches that email, a reset link has been sent.' };
  }

  async resetPassword(emailInput: string, token: string, password: string, rateKey: string) {
    await this.limit(rateKey, 10, 900);
    const record = await this.prisma.emailToken.findFirst({
      where: {
        tokenHash: hashSecret(token),
        purpose: 'PASSWORD_RESET',
        consumedAt: null,
        expiresAt: { gt: new Date() },
        user: { email: normalizeEmail(emailInput), status: AccountStatus.ACTIVE },
      },
    });
    if (!record) throw new UnauthorizedException('Reset link is invalid or expired.');
    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.emailToken.updateMany({
        where: { id: record.id, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1)
        throw new UnauthorizedException('Reset link is invalid or expired.');
      await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
      await tx.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: record.userId,
          action: 'account.password_reset',
          targetType: 'user',
          targetId: record.userId,
        },
      });
    });
    return { message: 'Password reset. Sign in with your new password.' };
  }

  async updateProfile(userId: string, name: string) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { name: name.trim() },
    });
    return this.publicUser(user);
  }

  private async limit(key: string, count: number, seconds: number) {
    const allowed = await this.redis.consumeRateLimit(key, count, seconds);
    if (!allowed)
      throw new HttpException('Too many attempts. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
  }

  private async issueVerificationToken(userId: string, email: string) {
    const token = createSecret();
    await this.prisma.$transaction(async (tx) => {
      await tx.emailToken.updateMany({
        where: { userId, purpose: 'VERIFY_EMAIL', consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await tx.emailToken.create({
        data: {
          userId,
          tokenHash: hashSecret(token),
          purpose: 'VERIFY_EMAIL',
          expiresAt: new Date(Date.now() + EMAIL_VERIFY_HOURS * 3600_000),
        },
      });
    });
    const url = this.webUrl(`/verify-email#email=${encodeURIComponent(email)}&token=${token}`);
    await this.email.send({
      to: email,
      subject: 'Verify your HelpFlow email',
      text: `Verify your HelpFlow email within ${EMAIL_VERIFY_HOURS} hours by opening: ${url}`,
      html: renderBrandedEmailHtml({
        title: 'Verify your HelpFlow email',
        paragraphs: [
          'Verify your email address to finish setting up your HelpFlow account.',
          `This verification link expires in ${EMAIL_VERIFY_HOURS} hours and can be used once.`,
        ],
        ctaLabel: 'Verify email',
        ctaUrl: url,
        footerNote: 'If you did not create a HelpFlow account, you can safely ignore this email.',
      }),
    });
  }

  private webUrl(path: string): string {
    return new URL(path, process.env.WEB_ORIGIN ?? 'http://localhost:3000').toString();
  }

  private publicUser(user: {
    id: string;
    email: string;
    name: string;
    emailVerifiedAt: Date | null;
    isPlatformOwner: boolean;
  }) {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: Boolean(user.emailVerifiedAt),
    };
  }
}
