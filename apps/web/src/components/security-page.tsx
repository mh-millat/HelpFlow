'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type MfaStatus = { enabled: boolean; enabledAt: string | null; recoveryCodesRemaining: number };
type Organization = { id: string; name: string; role: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const payload = (await response.json().catch(() => ({}))) as { message?: string | string[] };
  if (!response.ok) {
    throw new Error(
      Array.isArray(payload.message)
        ? payload.message.join(', ')
        : (payload.message ?? 'Request failed.'),
    );
  }
  return payload as T;
}

function localDateTime(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export default function SecurityPage() {
  const router = useRouter();
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [enforcedAfter, setEnforcedAfter] = useState('');
  const [setup, setSetup] = useState<{ secret: string; provisioningUri: string } | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadPolicy = useCallback(async (id: string) => {
    if (!id) return;
    const policy = await request<{ enforcedAfter: string | null }>(
      `/api/v1/organizations/${id}/security/mfa-policy`,
    );
    setEnforcedAfter(localDateTime(policy.enforcedAfter));
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([
      request<MfaStatus>('/api/v1/auth/mfa'),
      request<{ organizations: Organization[] }>('/api/v1/organizations'),
    ])
      .then(([mfa, result]) => {
        if (!active) return;
        setStatus(mfa);
        const ownerOrganizations = result.organizations.filter((item) => item.role === 'OWNER');
        setOrganizations(ownerOrganizations);
        setOrganizationId(ownerOrganizations[0]?.id ?? '');
      })
      .catch((cause: unknown) => {
        if (active)
          setError(cause instanceof Error ? cause.message : 'Could not load security settings.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!organizationId) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void loadPolicy(organizationId).catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load MFA policy.');
      });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadPolicy, organizationId]);

  async function action(message: string, operation: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation();
      setNotice(message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="container py-4" style={{ maxWidth: 960 }}>
      <nav aria-label="Page navigation" className="mb-3">
        <Link href="/workspace">Back to workspace</Link>
      </nav>
      <h1 className="h2">Account security</h1>
      <p className="text-secondary">
        Set up TOTP authentication and manage organization enforcement.
      </p>
      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}
      {loading ? (
        <p role="status">Loading security settings…</p>
      ) : (
        <div className="vstack gap-4 mt-4">
          <section aria-labelledby="personal-mfa-heading" className="panel p-3 p-lg-4">
            <h2 className="h4" id="personal-mfa-heading">
              Authenticator app
            </h2>
            <p>
              Status: <strong>{status?.enabled ? 'Enabled' : 'Not enabled'}</strong>
              {status?.enabledAt && ` since ${new Date(status.enabledAt).toLocaleString()}`}
            </p>
            {status?.enabled && (
              <p className="small text-secondary">
                {status.recoveryCodesRemaining} unused recovery codes remain. Signing out and in
                again will test the second-factor flow.
              </p>
            )}
            {!status?.enabled && !setup && (
              <button
                className="btn btn-primary"
                disabled={busy}
                onClick={() =>
                  void action('Authenticator setup started.', async () => {
                    const result = await request<{ secret: string; provisioningUri: string }>(
                      '/api/v1/auth/mfa/enrollment/start',
                      { method: 'POST' },
                    );
                    setSetup(result);
                  })
                }
                type="button"
              >
                Set up authenticator
              </button>
            )}
            {setup && !status?.enabled && (
              <form
                className="vstack gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void action('MFA enabled. Save the recovery codes below.', async () => {
                    const result = await request<{ enabled: true; recoveryCodes: string[] }>(
                      '/api/v1/auth/mfa/enrollment/confirm',
                      { method: 'POST', body: JSON.stringify({ code: otpCode }) },
                    );
                    setStatus({
                      enabled: result.enabled,
                      enabledAt: new Date().toISOString(),
                      recoveryCodesRemaining: result.recoveryCodes.length,
                    });
                    setRecoveryCodes(result.recoveryCodes);
                    setSetup(null);
                    setOtpCode('');
                  });
                }}
              >
                <div className="alert alert-secondary small">
                  <p className="mb-1">Setup URI for your authenticator:</p>
                  <p className="text-break mb-2">{setup.provisioningUri}</p>
                  <p className="mb-0">Manual secret: {setup.secret}</p>
                </div>
                <label className="form-label">
                  Current six-digit code
                  <input
                    autoComplete="one-time-code"
                    className="form-control mt-1"
                    maxLength={6}
                    onChange={(event) => setOtpCode(event.target.value)}
                    pattern="[0-9]{6}"
                    required
                    value={otpCode}
                  />
                </label>
                <button className="btn btn-primary align-self-start" disabled={busy} type="submit">
                  Confirm and enable MFA
                </button>
              </form>
            )}
            {status?.enabled && (
              <form
                className="row g-2 align-items-end mt-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void action('MFA disabled. Signing out.', async () => {
                    await request('/api/v1/auth/mfa/disable', {
                      method: 'POST',
                      body: JSON.stringify({ password, code: otpCode }),
                    });
                    router.push('/login');
                  });
                }}
              >
                <label className="col-12 col-md-4 form-label">
                  Confirm password
                  <input
                    autoComplete="current-password"
                    className="form-control mt-1"
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    type="password"
                    value={password}
                  />
                </label>
                <label className="col-12 col-md-4 form-label">
                  Authenticator or recovery code
                  <input
                    className="form-control mt-1"
                    maxLength={64}
                    onChange={(event) => setOtpCode(event.target.value)}
                    required
                    value={otpCode}
                  />
                </label>
                <div className="col-12 col-md-4">
                  <button className="btn btn-outline-danger mb-3" disabled={busy} type="submit">
                    Disable MFA and sign out
                  </button>
                </div>
              </form>
            )}
            {recoveryCodes.length > 0 && (
              <div className="alert alert-warning mt-3" role="status">
                <p>Save these one-time recovery codes now. They will not be shown again.</p>
                <ul className="font-monospace mb-0">
                  {recoveryCodes.map((code) => (
                    <li key={code}>{code}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {organizations.length > 0 && (
            <section aria-labelledby="organization-mfa-heading" className="panel p-3 p-lg-4">
              <h2 className="h4" id="organization-mfa-heading">
                Organization MFA requirement
              </h2>
              <p className="text-secondary">
                Members must enable TOTP by the selected date. A date in the past enforces MFA at
                the next login; clearing the date removes this organization’s requirement. Users
                with MFA enabled are always prompted at sign-in.
              </p>
              {organizations.length > 1 && (
                <label className="form-label" htmlFor="mfa-organization">
                  Organization
                  <select
                    className="form-select mt-1"
                    id="mfa-organization"
                    onChange={(event) => setOrganizationId(event.target.value)}
                    value={organizationId}
                  >
                    {organizations.map((organization) => (
                      <option key={organization.id} value={organization.id}>
                        {organization.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <form
                className="row g-2 align-items-end"
                onSubmit={(event) => {
                  event.preventDefault();
                  const isoDate = enforcedAfter ? new Date(enforcedAfter).toISOString() : null;
                  void action('Organization MFA policy saved.', () =>
                    request(`/api/v1/organizations/${organizationId}/security/mfa-policy`, {
                      method: 'PATCH',
                      body: JSON.stringify({ enforcedAfter: isoDate }),
                    }),
                  );
                }}
              >
                <label className="col-12 col-md-8 form-label">
                  Enforcement date and time ({Intl.DateTimeFormat().resolvedOptions().timeZone})
                  <input
                    className="form-control mt-1"
                    onChange={(event) => setEnforcedAfter(event.target.value)}
                    type="datetime-local"
                    value={enforcedAfter}
                  />
                </label>
                <div className="col-12 col-md-4">
                  <button className="btn btn-outline-primary mb-3" disabled={busy} type="submit">
                    Save MFA policy
                  </button>
                </div>
              </form>
            </section>
          )}
        </div>
      )}
    </main>
  );
}
