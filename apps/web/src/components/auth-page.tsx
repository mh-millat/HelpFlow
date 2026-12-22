'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Eye, EyeOff } from 'lucide-react';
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
  const [showPassword, setShowPassword] = useState(false);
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
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [registerModalBusy, setRegisterModalBusy] = useState(false);
  const [registerModalError, setRegisterModalError] = useState('');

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
      } else if (mode === 'login') {
        router.push('/workspace');
      } else if (mode === 'register') {
        setRegisterModalError('');
        setRegisterModalOpen(true);
      } else
        setMessage(typeof payload.message === 'string' ? payload.message : 'Request completed.');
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

  async function enterDashboardAfterRegister() {
    setRegisterModalBusy(true);
    setRegisterModalError('');
    try {
      const response = await fetch(`${api}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });
      const payload = (await response.json().catch(() => ({}))) as { message?: string | string[] };
      if (!response.ok) {
        throw new Error(
          Array.isArray(payload.message)
            ? payload.message.join(', ')
            : (payload.message ?? 'Could not activate workspace session.'),
        );
      }
      router.push('/workspace');
    } catch (cause) {
      setRegisterModalError(
        cause instanceof Error ? cause.message : 'Could not activate workspace session.',
      );
      setRegisterModalBusy(false);
    }
  }

  async function cancelRegisterModal() {
    setRegisterModalBusy(true);
    try {
      await fetch(`${api}/api/v1/auth/logout`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
      }).catch(() => undefined);
    } finally {
      setRegisterModalBusy(false);
      setRegisterModalOpen(false);
      setRegisterModalError('');
      setPassword('');
      setMessage('');
    }
  }

  const inputClass =
    'w-full bg-slate-800/70 border border-white/10 text-white placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 rounded-lg px-3.5 py-2.5 text-sm';

  return (
    <main
      className="min-h-screen w-full relative overflow-y-auto overflow-x-hidden bg-cover bg-center bg-no-repeat flex items-center justify-center py-8 px-4"
      style={{ backgroundImage: "url('/images/bg-image.png')" }}
    >
      <div aria-hidden="true" className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]" />

      {/* Subtle brand framing on desktop */}
      <Link
        aria-label="HelpFlow home"
        className="hidden lg:inline-flex items-center gap-2.5 fixed top-6 left-6 z-10 text-white/90 hover:text-white transition-colors"
        href="/"
      >
        <Image
          alt="HelpFlow"
          className="h-7 w-7 shrink-0 rounded-lg object-contain bg-white/95 p-0.5"
          height={28}
          src="/images/logo.png"
          width={28}
        />
        <span className="font-bold text-base tracking-tight">HelpFlow</span>
      </Link>
      <p className="hidden lg:block fixed bottom-6 left-6 z-10 text-xs text-slate-300/80 mb-0">
        Multi-tenant · Server-verified customer support
      </p>

      <section
        aria-labelledby="auth-title"
        className="relative z-10 w-full max-w-[420px] mx-auto bg-slate-900/75 backdrop-blur-xl border border-white/15 rounded-2xl shadow-2xl shadow-black/40 p-6 sm:p-8 text-slate-100"
      >
        <div className="flex flex-col items-center text-center mb-6">
          <Link
            aria-label="HelpFlow home"
            className="inline-flex items-center gap-2.5 mb-4 text-white hover:text-white"
            href="/"
          >
            <Image
              alt="HelpFlow"
              className="h-8 w-8 shrink-0 rounded-lg object-contain bg-white/95 p-0.5"
              height={32}
              src="/images/logo.png"
              width={32}
            />
            <span className="font-bold text-lg tracking-tight">HelpFlow</span>
          </Link>
          <h1
            className="text-xl sm:text-2xl font-bold tracking-tight text-white mb-1.5"
            id="auth-title"
          >
            {titles[mode]}
          </h1>
          <p className="text-sm text-slate-300 mb-0">{descriptions[mode]}</p>
        </div>

        <form className="flex flex-col gap-3.5" onSubmit={submit}>
          {mode === 'login' && !challengeToken && (
            <div className="rounded-xl border border-white/10 bg-slate-800/40 p-3.5 space-y-2.5">
              <label className="block text-xs font-medium text-slate-300">
                Organization email domain
                <input
                  autoComplete="organization-title"
                  className={`${inputClass} mt-1.5`}
                  onChange={(event) => setSsoDomain(event.target.value)}
                  placeholder="example.com"
                  value={ssoDomain}
                />
              </label>
              <button
                className="w-full rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-50 text-slate-100 font-medium py-2 text-xs sm:text-sm transition"
                disabled={busy || !ssoDomain.trim()}
                onClick={() => void startSso()}
                type="button"
              >
                Continue with organization SSO
              </button>
            </div>
          )}
          {mode === 'register' && (
            <label className="block text-xs font-medium text-slate-200">
              Full name
              <input
                autoComplete="name"
                className={`${inputClass} mt-1.5`}
                maxLength={120}
                onChange={(event) => setName(event.target.value)}
                placeholder="Jane Doe"
                required
                value={name}
              />
            </label>
          )}
          {mode !== 'verify' && mode !== 'reset' && !(mode === 'login' && challengeToken) && (
            <label className="block text-xs font-medium text-slate-200">
              Email
              <input
                autoComplete="email"
                className={`${inputClass} mt-1.5`}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@company.com"
                required
                type="email"
                value={email}
              />
            </label>
          )}
          {((mode === 'login' && !challengeToken) || mode === 'register' || mode === 'reset') && (
            <label className="block text-xs font-medium text-slate-200">
              {mode === 'reset' ? 'New password' : 'Password'}
              <div className="relative mt-1.5">
                <input
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className={`${inputClass} pr-10`}
                  minLength={mode === 'login' ? 1 : 12}
                  maxLength={128}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={mode === 'login' ? 'Enter your password' : 'Minimum 12 characters'}
                  required
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                />
                <button
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-200"
                  onClick={() => setShowPassword((value) => !value)}
                  type="button"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>
          )}
          {(mode === 'verify' || mode === 'reset') && (
            <p className="text-sm text-slate-300 mb-0">
              {linkEmail ? `Account: ${linkEmail}` : 'The link is missing its account details.'}
            </p>
          )}
          {mode === 'login' && challengeToken && !recoveryCodes.length && (
            <>
              {enrollmentRequired && !provisioningUri ? (
                <div
                  className="rounded-xl border border-indigo-400/30 bg-indigo-500/15 p-3 text-xs text-indigo-100"
                  role="status"
                >
                  Your organization requires MFA. Set up an authenticator to continue.
                </div>
              ) : (
                <label className="block text-xs font-medium text-slate-200">
                  {enrollmentRequired ? 'Authenticator code' : 'Authenticator or recovery code'}
                  <input
                    autoComplete="one-time-code"
                    className={`${inputClass} mt-1.5`}
                    maxLength={64}
                    onChange={(event) => setOtpCode(event.target.value)}
                    required
                    value={otpCode}
                  />
                </label>
              )}
              {provisioningUri && (
                <div className="rounded-xl border border-white/10 bg-slate-800/60 p-3 text-xs text-slate-200 space-y-1">
                  <p className="font-medium mb-0">Authenticator setup URI:</p>
                  <p className="break-all text-slate-300 mb-0">{provisioningUri}</p>
                  <p className="mb-0 text-slate-300">Manual secret: {enrollmentSecret}</p>
                </div>
              )}
            </>
          )}
          {mode === 'login' && recoveryCodes.length > 0 && (
            <div
              className="rounded-xl border border-amber-400/30 bg-amber-500/15 p-3 text-xs text-amber-100"
              role="status"
            >
              <p className="mb-2">
                Save these one-time recovery codes in a secure place. They cannot be shown again.
              </p>
              <ul className="font-mono space-y-0.5 mb-0">
                {recoveryCodes.map((code) => (
                  <li key={code}>{code}</li>
                ))}
              </ul>
            </div>
          )}
          {error && (
            <div
              className="rounded-xl border border-rose-400/30 bg-rose-500/15 px-3.5 py-2.5 text-xs sm:text-sm text-rose-100"
              role="alert"
            >
              {error}
            </div>
          )}
          {message && (
            <div
              className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-2.5 text-xs sm:text-sm text-emerald-100"
              role="status"
            >
              <p className="mb-0">{message}</p>
              {process.env.NODE_ENV === 'development' &&
                (mode === 'register' || mode === 'forgot') && (
                  <p className="mt-2 mb-0 text-xs">
                    <Link className="underline text-emerald-200" href="/dev-emails">
                      Local development: open email preview
                    </Link>
                  </p>
                )}
            </div>
          )}
          <button
            className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-medium rounded-lg py-2.5 text-sm transition shadow-sm"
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
        <div className="mt-5 pt-4 border-t border-white/10 flex flex-wrap justify-center gap-4 text-xs sm:text-sm text-slate-300">
          {mode !== 'login' && (
            <Link className="hover:text-white underline-offset-2 hover:underline" href="/login">
              Sign in
            </Link>
          )}
          {mode !== 'register' && (
            <Link className="hover:text-white underline-offset-2 hover:underline" href="/register">
              Create account
            </Link>
          )}
          {mode !== 'forgot' && mode !== 'verify' && mode !== 'reset' && (
            <Link
              className="hover:text-white underline-offset-2 hover:underline"
              href="/forgot-password"
            >
              Forgot password?
            </Link>
          )}
        </div>
      </section>

      {registerModalOpen && (
        <div
          aria-labelledby="register-approval-title"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          role="dialog"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center gap-2.5 mb-3">
              <Image
                alt="HelpFlow"
                className="h-7 w-7 shrink-0 rounded-md object-contain"
                height={28}
                src="/images/logo.png"
                width={28}
              />
              <h2 className="text-lg font-bold text-slate-900 mb-0" id="register-approval-title">
                Account created
              </h2>
            </div>
            <p className="text-sm text-slate-600 mb-3">
              Your HelpFlow account is ready. You can enter your workspace now and complete email
              verification later from the dashboard banner or your verification email.
            </p>
            {process.env.NODE_ENV === 'development' && (
              <p className="text-xs text-slate-500 mb-3">
                Local dev tip: your verification email is available at{' '}
                <Link className="text-[#4b24cf] underline" href="/dev-emails">
                  /dev-emails
                </Link>
                .
              </p>
            )}
            {registerModalError && (
              <div className="hf-alert hf-alert-danger mb-3 text-sm" role="alert">
                {registerModalError}
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                className="hf-button hf-button-outline-secondary"
                disabled={registerModalBusy}
                onClick={() => void cancelRegisterModal()}
                type="button"
              >
                Cancel
              </button>
              <button
                className="hf-button primary-button"
                disabled={registerModalBusy}
                onClick={() => void enterDashboardAfterRegister()}
                type="button"
              >
                {registerModalBusy ? 'Entering workspace…' : 'OK / Enter Dashboard'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
