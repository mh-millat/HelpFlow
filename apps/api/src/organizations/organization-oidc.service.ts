import {
  ConflictException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { OrganizationRole } from '../generated/prisma/enums';
import { PrismaService } from '../database/prisma.service';
import { AuthService } from '../auth/auth.service';
import { RedisService } from '../redis/redis.service';
import { createSecret, hashSecret, normalizeEmail } from '../auth/security';
import { normalizeOrganizationDomain } from './organization-domain.service';
import {
  createPkcePair,
  decryptOidcSecret,
  discoverOidcProvider,
  encryptOidcSecret,
  oidcIssuerAllowlist,
  validateOidcIssuer,
  verifyOidcIdentityToken,
} from '../auth/oidc-protocol';

const OIDC_TRANSACTION_TTL_MS = 5 * 60_000;

function callbackUrl(): string {
  const value = process.env.OIDC_CALLBACK_URL;
  if (!value) throw new ServiceUnavailableException('OIDC_CALLBACK_URL is not configured.');
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new ServiceUnavailableException('OIDC_CALLBACK_URL is invalid.');
  }
  if (
    !['http:', 'https:'].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:')
  ) {
    throw new ServiceUnavailableException('OIDC_CALLBACK_URL is invalid for this environment.');
  }
  return parsed.toString();
}

function httpError(message: string): never {
  throw new UnauthorizedException(message);
}

function formEncoded(value: string): string {
  return new URLSearchParams({ value }).toString().slice('value='.length);
}

@Injectable()
export class OrganizationOidcService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly redis: RedisService,
  ) {}

  private requireOwner(role: OrganizationRole) {
    if (role !== OrganizationRole.OWNER)
      throw new ForbiddenException('Only the organization Owner may configure SSO.');
  }

  async config(organizationId: string, role: OrganizationRole) {
    this.requireOwner(role);
    const config = await this.prisma.organizationOidcConfig.findUnique({
      where: { organizationId },
      select: { issuer: true, clientId: true, enabled: true, updatedAt: true },
    });
    return {
      configured: Boolean(config),
      issuer: config?.issuer ?? null,
      clientId: config?.clientId ?? null,
      enabled: config?.enabled ?? false,
      deploymentReady: Boolean(
        process.env.OIDC_CALLBACK_URL &&
        process.env.OIDC_ENCRYPTION_KEY &&
        oidcIssuerAllowlist().size,
      ),
      updatedAt: config?.updatedAt ?? null,
    };
  }

  async disable(organizationId: string, actorUserId: string, role: OrganizationRole) {
    this.requireOwner(role);
    const changed = await this.prisma.$transaction(async (tx) => {
      const result = await tx.organizationOidcConfig.updateMany({
        where: { organizationId },
        data: { enabled: false },
      });
      if (result.count) {
        await tx.auditEvent.create({
          data: {
            organizationId,
            actorUserId,
            action: 'organization.oidc_disabled',
            targetType: 'organization_oidc_config',
            targetId: organizationId,
          },
        });
      }
      return result.count > 0;
    });
    return { disabled: changed };
  }

  async configure(
    organizationId: string,
    actorUserId: string,
    role: OrganizationRole,
    input: { issuer: string; clientId: string; clientSecret: string; enabled: boolean },
  ) {
    this.requireOwner(role);
    const issuer = validateOidcIssuer(input.issuer);
    callbackUrl();
    const verifiedDomains = await this.prisma.organizationDomain.count({
      where: { organizationId, verifiedAt: { not: null } },
    });
    if (!verifiedDomains)
      throw new ConflictException(
        'Verify at least one organization domain before configuring SSO.',
      );
    if (input.enabled) await discoverOidcProvider(issuer);
    const encrypted = encryptOidcSecret(input.clientSecret);
    const config = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.organizationOidcConfig.upsert({
        where: { organizationId },
        create: {
          organizationId,
          issuer,
          clientId: input.clientId.trim(),
          secretCipher: encrypted.cipher,
          secretNonce: encrypted.nonce,
          secretTag: encrypted.tag,
          enabled: input.enabled,
        },
        update: {
          issuer,
          clientId: input.clientId.trim(),
          secretCipher: encrypted.cipher,
          secretNonce: encrypted.nonce,
          secretTag: encrypted.tag,
          enabled: input.enabled,
        },
        select: { issuer: true, clientId: true, enabled: true, updatedAt: true },
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorUserId,
          action: input.enabled ? 'organization.oidc_enabled' : 'organization.oidc_configured',
          targetType: 'organization_oidc_config',
          targetId: organizationId,
        },
      });
      return updated;
    });
    return { configured: true, ...config };
  }

  async start(domainInput: string, rateKey: string) {
    await this.limit(`${rateKey}:oidc-start`, 10, 900);
    await this.prisma.oidcLoginTransaction.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date() } },
          { consumedAt: { lt: new Date(Date.now() - OIDC_TRANSACTION_TTL_MS) } },
        ],
      },
    });
    const domain = normalizeOrganizationDomain(domainInput);
    const verifiedDomain = await this.prisma.organizationDomain.findFirst({
      where: { domain, verifiedAt: { not: null }, organization: { is: { deletedAt: null } } },
      select: { organizationId: true },
    });
    if (!verifiedDomain)
      throw new ConflictException('Organization SSO is unavailable for this domain.');
    const organizationId = verifiedDomain.organizationId;
    const config = await this.prisma.organizationOidcConfig.findUnique({
      where: { organizationId },
    });
    if (!config?.enabled) throw new ConflictException('Organization SSO is not enabled.');
    const issuer = validateOidcIssuer(config.issuer);
    const domains = await this.prisma.organizationDomain.count({
      where: { organizationId, verifiedAt: { not: null } },
    });
    if (!domains) throw new ConflictException('Organization SSO has no verified email domain.');
    const metadata = await discoverOidcProvider(issuer);
    const state = createSecret();
    const nonce = createSecret();
    const browserBindingToken = createSecret();
    const pkce = createPkcePair();
    const encryptedVerifier = encryptOidcSecret(pkce.verifier);
    const redirectUri = callbackUrl();
    const expiresAt = new Date(Date.now() + OIDC_TRANSACTION_TTL_MS);
    await this.prisma.oidcLoginTransaction.create({
      data: {
        organizationId,
        stateHash: hashSecret(state),
        browserBindingHash: hashSecret(browserBindingToken),
        nonceHash: hashSecret(nonce),
        verifierCipher: encryptedVerifier.cipher,
        verifierNonce: encryptedVerifier.nonce,
        verifierTag: encryptedVerifier.tag,
        redirectUri,
        expiresAt,
      },
    });
    const authorization = new URL(metadata.authorization_endpoint);
    authorization.searchParams.set('client_id', config.clientId);
    authorization.searchParams.set('redirect_uri', redirectUri);
    authorization.searchParams.set('response_type', 'code');
    authorization.searchParams.set('scope', 'openid email profile');
    authorization.searchParams.set('state', state);
    authorization.searchParams.set('nonce', nonce);
    authorization.searchParams.set('code_challenge', pkce.challenge);
    authorization.searchParams.set('code_challenge_method', 'S256');
    return { authorizationUrl: authorization.toString(), browserBindingToken };
  }

  async callback(state: string, code: string, browserBindingToken: string, rateKey: string) {
    await this.limit(`${rateKey}:oidc-callback`, 12, 900);
    if (
      state.length < 40 ||
      state.length > 100 ||
      code.length < 1 ||
      code.length > 4096 ||
      browserBindingToken.length < 40 ||
      browserBindingToken.length > 100
    )
      httpError('The OIDC sign-in request is invalid or expired.');
    const transaction = await this.prisma.oidcLoginTransaction.findFirst({
      where: {
        stateHash: hashSecret(state),
        browserBindingHash: hashSecret(browserBindingToken),
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: { organization: { include: { oidcConfig: true } } },
    });
    if (
      !transaction ||
      transaction.organization.deletedAt ||
      !transaction.organization.oidcConfig?.enabled
    )
      httpError('The OIDC sign-in request is invalid or expired.');
    const claimed = await this.prisma.oidcLoginTransaction.updateMany({
      where: { id: transaction.id, consumedAt: null, expiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() },
    });
    if (claimed.count !== 1) httpError('The OIDC sign-in request is invalid or expired.');

    const config = transaction.organization.oidcConfig;
    const issuer = validateOidcIssuer(config.issuer);
    const metadata = await discoverOidcProvider(issuer);
    const clientSecret = decryptOidcSecret(
      config.secretCipher,
      config.secretNonce,
      config.secretTag,
    );
    const verifier = decryptOidcSecret(
      transaction.verifierCipher,
      transaction.verifierNonce,
      transaction.verifierTag,
    );
    const tokenResponse = await this.exchangeCode({
      endpoint: metadata.token_endpoint,
      clientId: config.clientId,
      clientSecret,
      code,
      redirectUri: transaction.redirectUri,
      verifier,
    });
    const identity = await verifyOidcIdentityToken(tokenResponse, {
      issuer,
      clientId: config.clientId,
      nonceHash: transaction.nonceHash,
    });
    const email = normalizeEmail(identity.email);
    const at = email.lastIndexOf('@');
    const emailDomain = email.slice(at + 1);
    if (
      at < 1 ||
      !(await this.prisma.organizationDomain.findFirst({
        where: {
          organizationId: transaction.organizationId,
          domain: emailDomain,
          verifiedAt: { not: null },
        },
        select: { id: true },
      }))
    ) {
      httpError('The identity email is outside the organization’s verified domains.');
    }
    const membership = await this.prisma.membership.findFirst({
      where: {
        organizationId: transaction.organizationId,
        role: { not: 'CUSTOMER' },
        user: { email, emailVerifiedAt: { not: null }, status: 'ACTIVE' },
      },
      select: { userId: true },
    });
    if (!membership) httpError('No active organization account matches the verified identity.');
    const linked = await this.prisma.organizationOidcIdentity.findFirst({
      where: { organizationId: transaction.organizationId, issuer, subject: identity.subject },
      select: { userId: true },
    });
    if (linked && linked.userId !== membership.userId)
      httpError('The OIDC identity is already linked to another organization account.');
    if (!linked) {
      try {
        await this.prisma.organizationOidcIdentity.create({
          data: {
            organizationId: transaction.organizationId,
            userId: membership.userId,
            issuer,
            subject: identity.subject,
          },
        });
      } catch {
        const raced = await this.prisma.organizationOidcIdentity.findFirst({
          where: { organizationId: transaction.organizationId, issuer, subject: identity.subject },
          select: { userId: true },
        });
        if (raced?.userId !== membership.userId)
          httpError('The OIDC identity is already linked to another organization account.');
      }
    }
    await this.prisma.auditEvent.create({
      data: {
        organizationId: transaction.organizationId,
        actorUserId: membership.userId,
        action: 'account.oidc_signed_in',
        targetType: 'organization_oidc_identity',
        targetId: membership.userId,
      },
    });
    return this.auth.completeOidcLogin(membership.userId, transaction.organizationId);
  }

  private async exchangeCode(input: {
    endpoint: string;
    clientId: string;
    clientSecret: string;
    code: string;
    redirectUri: string;
    verifier: string;
  }): Promise<string> {
    try {
      const response = await fetch(input.endpoint, {
        method: 'POST',
        redirect: 'error',
        headers: {
          authorization: `Basic ${Buffer.from(`${formEncoded(input.clientId)}:${formEncoded(input.clientSecret)}`).toString('base64')}`,
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: input.code,
          redirect_uri: input.redirectUri,
          code_verifier: input.verifier,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) httpError('The OIDC authorization code could not be exchanged.');
      const length = Number(response.headers.get('content-length') ?? 0);
      if (length > 1_000_000) throw new Error('response too large');
      const text = await response.text();
      if (text.length > 1_000_000) throw new Error('response too large');
      const payload = JSON.parse(text) as { id_token?: unknown };
      if (typeof payload.id_token !== 'string') throw new Error('identity token missing');
      return payload.id_token;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new ServiceUnavailableException('The approved OIDC provider is unavailable.');
    }
  }

  private async limit(key: string, maximum: number, windowSeconds: number) {
    try {
      if (!(await this.redis.consumeRateLimit(key, maximum, windowSeconds)))
        throw new ConflictException('Too many SSO attempts. Try again later.');
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException('SSO rate limiting is temporarily unavailable.');
    }
  }
}
