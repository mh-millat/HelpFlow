'use client';

import Link from 'next/link';
import { FormEvent, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'verify';
const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export function AuthPage({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const hash = useSyncExternalStore(
    (callback) => {
      window.addEventListener('hashchange', callback);
      return () => window.removeEventListener('hashchange', callback);
    },
    () => window.location.hash,
    () => '',
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [ssoDomain, setSsoDomain] = useState('');
  const [password, setPassword] = useState('');
  const linkData = new URLSearchParams(hash.slice(1));
  const token = mode === 'verify' || mode === 'reset' ? (linkData.get('token') ?? '') : '';
  const linkEmail = mode === 'verify' || mode === 'reset' ? (linkData.get('email') ?? '') : '';
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [enrollmentRequired, setEnrollmentRequired] = useState(false);
  const [provisioningUri, setProvisioningUri] = useState('');
  const [enrollmentSecret, setEnrollmentSecret] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);

  async function startSso() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(`${api}/api/v1/auth/sso/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ domain: ssoDomain }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        message?: string | string[];
        authorizationUrl?: string;
      };
      if (!response.ok || !payload.authorizationUrl)
        throw new Error(
          Array.isArray(payload.message)
            ? payload.message.join(', ')
            : (payload.message ?? 'Organization SSO is unavailable.'),
        );
      window.location.assign(payload.authorizationUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start organization SSO.');
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === 'login' && recoveryCodes.length) {
      router.push('/workspace');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    const routes: Record<AuthMode, string> = {
      login: '/api/v1/auth/login',
      register: '/api/v1/auth/register',
      forgot: '/api/v1/auth/forgot-password',
      reset: '/api/v1/auth/reset-password',
      verify: '/api/v1/auth/verify-email',
    };
    const route =
      mode === 'login' && challengeToken
        ? enrollmentRequired
          ? provisioningUri
            ? '/api/v1/auth/mfa/required-enrollment/confirm'
            : '/api/v1/auth/mfa/required-enrollment/start'
          : '/api/v1/auth/mfa/login/verify'
        : routes[mode];
    const body =
      mode === 'login' && challengeToken
        ? provisioningUri || !enrollmentRequired
          ? { challengeToken, code: otpCode }
          : { challengeToken }
        : mode === 'login'
          ? { email, password }
          : mode === 'register'
            ? { email, name, password }
            : mode === 'forgot'
              ? { email }
              : mode === 'reset' || mode === 'verify'
                ? { email: linkEmail, token, ...(mode === 'reset' ? { password } : {}) }
                : {};
    try {
      const response = await fetch(`${api}${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        message?: string | string[];
        mfaRequired?: boolean;
        enrollmentRequired?: boolean;
        challengeToken?: string;
        provisioningUri?: string;
        secret?: string;
        recoveryCodes?: string[];
      };
      if (!response.ok)
        throw new Error(
          Array.isArray(payload.message)
            ? payload.message.join(', ')
            : (payload.message ?? 'Request failed.'),
        );
      if (mode === 'login' && !challengeToken && payload.mfaRequired && payload.challengeToken) {
        setChallengeToken(payload.challengeToken);
        setEnrollmentRequired(Boolean(payload.enrollmentRequired));
        setMessage(
          payload.enrollmentRequired
            ? 'Your organization requires MFA. Set up an authenticator to continue.'
            : 'Enter an authenticator or unused recovery code to continue.',
        );
      } else if (mode === 'login' && challengeToken && enrollmentRequired && !provisioningUri) {
        setProvisioningUri(payload.provisioningUri ?? '');
        setEnrollmentSecret(payload.secret ?? '');
        setMessage('Add this account to your authenticator app and enter its current code.');
      } else if (mode === 'login' && payload.recoveryCodes) {
        setRecoveryCodes(payload.recoveryCodes);
        setMessage('Save these recovery codes now. They will not be shown again.');
      } else if (mode === 'login') router.push('/workspace');
      else setMessage(typeof payload.message === 'string' ? payload.message : 'Request completed.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The API is unavailable. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const titles: Record<AuthMode, string> = {
    login: 'Welcome back',
    register: 'Create your account',
    forgot: 'Reset your password',
    reset: 'Choose a new password',
    verify: 'Verify your email',
  };
  const descriptions: Record<AuthMode, string> = {
    login: 'Sign in to access your organizations.',
    register: 'Create an account, verify your email, then create a workspace.',
    forgot: 'Enter your email and we will send a reset link if an account matches.',
    reset: 'Set a new password for your account.',
    verify: 'Confirm the email address used for your HelpFlow account.',
  };

  return (
    <main className="auth-layout w-full px-3 flex items-center justify-center p-3 md:p-5">
      <section aria-labelledby="auth-title" className="auth-card panel p-4 md:p-5">
        <Link aria-label="HelpFlow home" className="flex items-center gap-2 mb-4" href="/">
          <span aria-hidden="true" className="brand-mark">
            H
          </span>
          <span className="brand-name">HelpFlow</span>
        </Link>
        <p className="eyebrow mb-2">Account security</p>
        <h1 className="text-2xl font-bold tracking-tight mb-2" id="auth-title">
          {titles[mode]}
        </h1>
        <p className="text-secondary mb-4">{descriptions[mode]}</p>
        <form className="flex flex-col gap-3 gap-3" onSubmit={submit}>
          {mode === 'login' && !challengeToken && (
            <div className="border rounded-xl p-3">
              <label className="hf-label">
                Organization email domain
                <input
                  autoComplete="organization-title"
                  className="hf-input mt-1"
                  onChange={(event) => setSsoDomain(event.target.value)}
                  placeholder="example.com"
                  value={ssoDomain}
                />
              </label>
              <button
                className="hf-button hf-button-outline-primary w-full"
                disabled={busy || !ssoDomain.trim()}
                onClick={() => void startSso()}
                type="button"
              >
                Continue with organization SSO
              </button>
            </div>
          )}
          {mode === 'register' && (
            <label className="hf-label">
              Full name
              <input
                autoComplete="name"
                className="hf-input mt-1"
                maxLength={120}
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </label>
          )}
          {mode !== 'verify' && mode !== 'reset' && !(mode === 'login' && challengeToken) && (
            <label className="hf-label">
              Email
              <input
                autoComplete="email"
                className="hf-input mt-1"
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                value={email}
              />
            </label>
          )}
          {((mode === 'login' && !challengeToken) || mode === 'register' || mode === 'reset') && (
            <label className="hf-label">
              {mode === 'reset' ? 'New password' : 'Password'}
              <input
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                className="hf-input mt-1"
                minLength={mode === 'login' ? 1 : 12}
                maxLength={128}
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </label>
          )}
          {(mode === 'verify' || mode === 'reset') && (
            <p className="text-sm text-secondary mb-0">
              {linkEmail ? `Account: ${linkEmail}` : 'The link is missing its account details.'}
            </p>
          )}
          {mode === 'login' && challengeToken && !recoveryCodes.length && (
            <>
              {enrollmentRequired && !provisioningUri ? (
                <div className="hf-alert hf-alert-info" role="status">
                  Your organization requires MFA. Set up an authenticator to continue.
                </div>
              ) : (
                <label className="hf-label">
                  {enrollmentRequired ? 'Authenticator code' : 'Authenticator or recovery code'}
                  <input
                    autoComplete="one-time-code"
                    className="hf-input mt-1"
                    maxLength={64}
                    onChange={(event) => setOtpCode(event.target.value)}
                    required
                    value={otpCode}
                  />
                </label>
              )}
              {provisioningUri && (
                <div className="hf-alert hf-alert-secondary text-sm">
                  <p className="mb-1">Authenticator setup URI:</p>
                  <p className="break-words mb-2">{provisioningUri}</p>
                  <p className="mb-0">Manual secret: {enrollmentSecret}</p>
                </div>
              )}
            </>
          )}
          {mode === 'login' && recoveryCodes.length > 0 && (
            <div className="hf-alert hf-alert-warning" role="status">
              <p>
                Save these one-time recovery codes in a secure place. They cannot be shown again.
              </p>
              <ul className="font-mono mb-0">
                {recoveryCodes.map((code) => (
                  <li key={code}>{code}</li>
                ))}
              </ul>
            </div>
          )}
          {error && (
            <div className="hf-alert hf-alert-danger mb-0" role="alert">
              {error}
            </div>
          )}
          {message && (
            <div className="hf-alert hf-alert-success mb-0" role="status">
              {message}
            </div>
          )}
          <button
            className="hf-button primary-button rounded-xl py-2"
            disabled={busy || ((mode === 'verify' || mode === 'reset') && (!linkEmail || !token))}
            type="submit"
          >
            {busy
              ? 'Working…'
              : mode === 'login' && recoveryCodes.length > 0
                ? 'Continue to workspace'
                : mode === 'login' && challengeToken && enrollmentRequired && !provisioningUri
                  ? 'Set up authenticator'
                  : mode === 'login' && challengeToken && enrollmentRequired
                    ? 'Enable MFA and sign in'
                    : mode === 'login' && challengeToken
                      ? 'Verify and sign in'
                      : mode === 'login'
                        ? 'Sign in'
                        : mode === 'register'
                          ? 'Create account'
                          : mode === 'forgot'
                            ? 'Send reset link'
                            : mode === 'verify'
                              ? 'Verify email'
                              : 'Reset password'}
          </button>
        </form>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          {mode !== 'login' && <Link href="/login">Sign in</Link>}
          {mode !== 'register' && <Link href="/register">Create account</Link>}
          {mode !== 'forgot' && mode !== 'verify' && mode !== 'reset' && (
            <Link href="/forgot-password">Forgot password?</Link>
          )}
        </div>
      </section>
    </main>
  );
}
