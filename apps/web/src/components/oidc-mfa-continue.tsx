'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = (await response.json().catch(() => ({}))) as {
    message?: string | string[];
  };
  if (!response.ok)
    throw new Error(
      Array.isArray(result.message)
        ? result.message.join(', ')
        : (result.message ?? 'Request failed.'),
    );
  return result as T;
}

export function OidcMfaContinue() {
  const router = useRouter();
  const hash = useSyncExternalStore(
    (callback) => {
      window.addEventListener('hashchange', callback);
      return () => window.removeEventListener('hashchange', callback);
    },
    () => window.location.hash,
    () => '',
  );
  const params = new URLSearchParams(hash.slice(1));
  const challenge = params.get('challenge') ?? '';
  const enrollment = params.get('enrollment') === 'true';
  const [setup, setSetup] = useState<{ provisioningUri: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function beginEnrollment() {
    setBusy(true);
    setError('');
    try {
      setSetup(
        await post('/api/v1/auth/mfa/required-enrollment/start', { challengeToken: challenge }),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start MFA enrollment.');
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await post<{ recoveryCodes?: string[] }>(
        enrollment
          ? '/api/v1/auth/mfa/required-enrollment/confirm'
          : '/api/v1/auth/mfa/login/verify',
        { challengeToken: challenge, code },
      );
      if (result.recoveryCodes?.length) setRecoveryCodes(result.recoveryCodes);
      else router.push('/workspace');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not complete MFA.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-layout w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-center py-6 md:py-10">
      <section aria-labelledby="sso-mfa-title" className="auth-card panel p-4 md:p-5">
        <Link aria-label="HelpFlow home" className="inline-flex items-center gap-2.5 mb-4" href="/">
          <Image
            alt="HelpFlow"
            className="h-6 w-6 sm:h-7 sm:w-7 shrink-0 rounded-lg object-contain"
            height={28}
            src="/images/logo.png"
            width={28}
          />
          <span className="brand-name">HelpFlow</span>
        </Link>
        <p className="eyebrow mb-2">Organization SSO</p>
        <h1 className="text-2xl font-bold tracking-tight mb-3" id="sso-mfa-title">
          Complete account security
        </h1>
        {!challenge && (
          <div className="hf-alert-danger" role="alert">
            The SSO security challenge is missing or expired. Start sign-in again.
          </div>
        )}
        {challenge && enrollment && !setup && (
          <>
            <p className="text-secondary">
              Your organization requires MFA. Set up an authenticator to continue.
            </p>
            <button
              className="hf-button-primary"
              disabled={busy}
              onClick={() => void beginEnrollment()}
              type="button"
            >
              Set up authenticator
            </button>
          </>
        )}
        {setup && (
          <div className="hf-alert-secondary text-sm">
            <p className="mb-1">Add this setup URI to your authenticator:</p>
            <p className="break-words mb-2">{setup.provisioningUri}</p>
            <p className="mb-0">Manual secret: {setup.secret}</p>
          </div>
        )}
        {challenge && (!enrollment || setup) && !recoveryCodes.length && (
          <form className="flex flex-col gap-3 gap-3 mt-3" onSubmit={submit}>
            <label className="hf-label">
              {enrollment ? 'Authenticator code' : 'Authenticator or recovery code'}
              <input
                autoComplete="one-time-code"
                className="hf-input mt-1"
                maxLength={64}
                onChange={(event) => setCode(event.target.value)}
                required
                value={code}
              />
            </label>
            {error && (
              <div className="hf-alert-danger mb-0" role="alert">
                {error}
              </div>
            )}
            <button className="hf-button primary-button" disabled={busy} type="submit">
              Verify and continue
            </button>
          </form>
        )}
        {recoveryCodes.length > 0 && (
          <>
            <div className="hf-alert-warning" role="status">
              <p>
                Save these one-time recovery codes in a secure place. They will not be shown again.
              </p>
              <ul className="font-mono mb-0">
                {recoveryCodes.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <button
              className="hf-button-primary"
              onClick={() => router.push('/workspace')}
              type="button"
            >
              Continue to workspace
            </button>
          </>
        )}
        {error && enrollment && !setup && (
          <div className="hf-alert-danger mt-3" role="alert">
            {error}
          </div>
        )}
      </section>
    </main>
  );
}
