import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPublicKey,
  randomBytes,
  verify,
} from 'node:crypto';
import { isIP } from 'node:net';
import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';

type JsonRecord = Record<string, unknown>;
type ProviderMetadata = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  response_types_supported?: string[];
  id_token_signing_alg_values_supported?: string[];
};
type JsonWebKeySet = {
  keys?: Array<JsonRecord & { kid?: string; kty?: string; use?: string; alg?: string }>;
};
export type VerifiedOidcClaims = { issuer: string; subject: string; email: string };

export function oidcEncryptionKey(): Buffer {
  const value = process.env.OIDC_ENCRYPTION_KEY;
  if (!value || !/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new ServiceUnavailableException('OIDC_ENCRYPTION_KEY is not configured.');
  }
  return Buffer.from(value, 'hex');
}

export function encryptOidcSecret(plaintext: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', oidcEncryptionKey(), nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    cipher: ciphertext.toString('base64url'),
    nonce: nonce.toString('base64url'),
    tag: cipher.getAuthTag().toString('base64url'),
  };
}

export function decryptOidcSecret(ciphertext: string, nonce: string, tag: string): string {
  try {
    const nonceBytes = Buffer.from(nonce, 'base64url');
    const tagBytes = Buffer.from(tag, 'base64url');
    const cipherBytes = Buffer.from(ciphertext, 'base64url');
    if (nonceBytes.length !== 12 || tagBytes.length !== 16 || cipherBytes.length > 2048)
      throw new Error('invalid encrypted value');
    const decipher = createDecipheriv('aes-256-gcm', oidcEncryptionKey(), nonceBytes);
    decipher.setAuthTag(tagBytes);
    return Buffer.concat([decipher.update(cipherBytes), decipher.final()]).toString('utf8');
  } catch {
    throw new ServiceUnavailableException('OIDC secret could not be decrypted.');
  }
}

export function oidcIssuerAllowlist(): Set<string> {
  return new Set(
    (process.env.OIDC_ISSUER_ALLOWLIST ?? '')
      .split(',')
      .map((issuer) => issuer.trim().replace(/\/$/, ''))
      .filter(Boolean),
  );
}

export function validateOidcIssuer(issuer: string): string {
  let parsed: URL;
  try {
    parsed = new URL(issuer);
  } catch {
    throw new UnauthorizedException('The OIDC issuer is invalid.');
  }
  const normalized = issuer.replace(/\/$/, '');
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    parsed.href.replace(/\/$/, '') !== normalized ||
    !oidcIssuerAllowlist().has(normalized)
  ) {
    throw new UnauthorizedException('The OIDC issuer is not deployment-approved.');
  }
  return normalized;
}

function publicHttpsEndpoint(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    const hostname = url.hostname
      .toLowerCase()
      .replace(/^\[|\]$/g, '')
      .replace(/\.$/, '');
    const reserved = ['localhost', 'local', 'internal', 'test', 'invalid', 'example'];
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.hash &&
      !isIP(hostname) &&
      !reserved.some((suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`))
    );
  } catch {
    return false;
  }
}

async function getJson<T>(url: string): Promise<T> {
  try {
    const response = await fetch(url, {
      redirect: 'error',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('unexpected status');
    const contentLength = Number(response.headers.get('content-length') ?? 0);
    if (contentLength > 1_000_000) throw new Error('response too large');
    const body = await response.text();
    if (body.length > 1_000_000) throw new Error('response too large');
    const value: unknown = JSON.parse(body);
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error('invalid JSON response');
    return value as T;
  } catch {
    throw new ServiceUnavailableException('The approved OIDC provider is unavailable.');
  }
}

export async function discoverOidcProvider(issuer: string): Promise<ProviderMetadata> {
  const normalized = validateOidcIssuer(issuer);
  const issuerUrl = new URL(normalized);
  const discoveryPath = `/.well-known/openid-configuration${issuerUrl.pathname === '/' ? '' : issuerUrl.pathname}`;
  const metadata = await getJson<ProviderMetadata>(`${issuerUrl.origin}${discoveryPath}`);
  if (
    metadata.issuer !== normalized ||
    !publicHttpsEndpoint(metadata.authorization_endpoint) ||
    !publicHttpsEndpoint(metadata.token_endpoint) ||
    !publicHttpsEndpoint(metadata.jwks_uri) ||
    !metadata.response_types_supported?.includes('code') ||
    !metadata.id_token_signing_alg_values_supported?.includes('RS256')
  ) {
    throw new ServiceUnavailableException('The OIDC provider metadata is invalid or unsupported.');
  }
  return metadata;
}

export function createPkcePair() {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

function decodeBase64UrlJson(value: string): JsonRecord {
  try {
    const decoded: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (decoded && typeof decoded === 'object' && !Array.isArray(decoded))
      return decoded as JsonRecord;
  } catch {
    // Return the same public token error as other invalid JWT shapes.
  }
  throw new UnauthorizedException('The OIDC identity token is invalid.');
}

export async function verifyOidcIdentityToken(
  token: string,
  expected: { issuer: string; clientId: string; nonceHash: string },
): Promise<VerifiedOidcClaims> {
  if (token.length > 16_384) throw new UnauthorizedException('The OIDC identity token is invalid.');
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => !part))
    throw new UnauthorizedException('The OIDC identity token is invalid.');
  const header = decodeBase64UrlJson(parts[0]);
  const claims = decodeBase64UrlJson(parts[1]);
  const kid = header.kid;
  if (
    header.alg !== 'RS256' ||
    typeof kid !== 'string' ||
    typeof claims.sub !== 'string' ||
    !claims.sub ||
    claims.sub.length > 255 ||
    header.crit !== undefined ||
    header.b64 === false
  )
    throw new UnauthorizedException('The OIDC identity token is invalid.');
  const metadata = await discoverOidcProvider(expected.issuer);
  const keySet = await getJson<JsonWebKeySet>(metadata.jwks_uri);
  if (!Array.isArray(keySet.keys) || keySet.keys.length > 100 || kid.length > 256)
    throw new UnauthorizedException('The OIDC provider signing keys are invalid.');
  const jwk = keySet.keys.find(
    (key) =>
      key.kid === kid &&
      key.kty === 'RSA' &&
      (!key.use || key.use === 'sig') &&
      (!key.alg || key.alg === 'RS256'),
  );
  if (!jwk) throw new UnauthorizedException('The OIDC identity token signing key is unknown.');
  let signatureValid = false;
  try {
    const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
    const modulusLength = publicKey.asymmetricKeyDetails?.modulusLength ?? 0;
    if (modulusLength < 2048 || modulusLength > 8192) throw new Error('unsupported RSA key size');
    signatureValid = verify(
      'RSA-SHA256',
      Buffer.from(`${parts[0]}.${parts[1]}`),
      publicKey,
      Buffer.from(parts[2], 'base64url'),
    );
  } catch {
    signatureValid = false;
  }
  const now = Math.floor(Date.now() / 1000);
  const audiences = typeof claims.aud === 'string' ? [claims.aud] : claims.aud;
  const audienceOkay = Array.isArray(audiences) && audiences.includes(expected.clientId);
  const authorizedPartyOkay =
    !Array.isArray(audiences) || audiences.length <= 1 || claims.azp === expected.clientId;
  const nonceOkay =
    typeof claims.nonce === 'string' &&
    createHash('sha256').update(claims.nonce).digest('hex') === expected.nonceHash;
  if (
    !signatureValid ||
    claims.iss !== expected.issuer ||
    !audienceOkay ||
    !authorizedPartyOkay ||
    typeof claims.exp !== 'number' ||
    claims.exp <= now ||
    typeof claims.iat !== 'number' ||
    claims.iat > now + 60 ||
    claims.iat < now - 600 ||
    claims.exp - claims.iat > 3600 ||
    !nonceOkay ||
    claims.email_verified !== true ||
    typeof claims.email !== 'string' ||
    claims.email.length > 320
  ) {
    throw new UnauthorizedException('The OIDC identity token failed validation.');
  }
  return { issuer: expected.issuer, subject: claims.sub, email: claims.email };
}
