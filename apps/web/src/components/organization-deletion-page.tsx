'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Organization = { id: string; name: string; role: string; deletedAt: string | null };
type DeletionStatus = {
  deletedAt: string | null;
  policy: { gracePeriodDays: number | null; updatedAt: string | null };
  request: {
    status: 'SCHEDULED' | 'CANCELLED' | 'SOFT_DELETED' | 'RESTORED';
    scheduledAt: string;
    attemptCount: number;
    lastErrorCode: string | null;
  } | null;
};
type ExportResult = { export: { id: string; expiresAt: string }; bundle: unknown };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const payload = (await response.json().catch(() => ({}))) as { message?: string | string[] };
  if (!response.ok) {
    const message = Array.isArray(payload.message) ? payload.message.join(', ') : payload.message;
    throw new Error(message ?? 'Request failed.');
  }
  return payload as T;
}

export function OrganizationDeletionPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [status, setStatus] = useState<DeletionStatus | null>(null);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [gracePeriodDays, setGracePeriodDays] = useState('');
  const [exportId, setExportId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const current = organizations.find((item) => item.id === organizationId);
  const root = `/api/v1/organizations/${organizationId}`;

  const load = useCallback(async () => {
    if (!organizationId) return;
    try {
      const next = await request<DeletionStatus>(`${root}/deletion/status`);
      setStatus(next);
      setGracePeriodDays(next.policy.gracePeriodDays?.toString() ?? '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load deletion status.');
    }
  }, [organizationId, root]);

  useEffect(() => {
    let active = true;
    void request<{ organizations: Organization[] }>('/api/v1/organizations')
      .then(({ organizations: items }) => {
        if (!active) return;
        const owned = items.filter((item) => item.role === 'OWNER');
        setOrganizations(owned);
        const queryId = new URLSearchParams(window.location.search).get('organizationId');
        setOrganizationId(
          (existing) =>
            existing ||
            (owned.some((item) => item.id === queryId) ? queryId! : (owned[0]?.id ?? '')),
        );
      })
      .catch((cause: unknown) =>
        setError(cause instanceof Error ? cause.message : 'Could not load organizations.'),
      );
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setPassword('');
      setNotice(success);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setBusy(false);
    }
  }

  async function savePolicy(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(async () => {
      await request(`${root}/deletion-policy`, {
        method: 'PATCH',
        body: JSON.stringify({ gracePeriodDays: gracePeriodDays ? Number(gracePeriodDays) : null }),
      });
    }, 'Recovery grace period saved.');
  }

  async function createExport() {
    await run(async () => {
      const result = await request<ExportResult>(`${root}/deletion/export`, {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      const blob = new Blob([JSON.stringify(result.bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${current?.name.replace(/[^a-z0-9-]+/gi, '-') ?? 'organization'}-export.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      setExportId(result.export.id);
      setNotice(
        `Export downloaded. It can authorize a deletion request until ${new Date(result.export.expiresAt).toLocaleString()}.`,
      );
    }, 'Organization export downloaded.');
  }

  async function scheduleDeletion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(async () => {
      await request(`${root}/deletion/request`, {
        method: 'POST',
        body: JSON.stringify({ password, confirmation, exportId }),
      });
      setConfirmation('');
      setExportId('');
    }, 'Organization deletion scheduled. It can be cancelled during the configured grace period.');
  }

  const deleted = Boolean(status?.deletedAt);
  const scheduled = status?.request?.status === 'SCHEDULED';

  return (
    <div className="app-shell min-h-screen flex flex-col md:flex-row">
      <aside className="sidebar flex flex-col p-3 lg:p-4">
        <Link className="brand-name mb-4" href="/workspace">
          HelpFlow
        </Link>
        <nav aria-label="Main navigation" className="sidebar-nav">
          <Link className="sidebar-link block px-3 py-2" href="/workspace">
            Organizations
          </Link>
          <Link className="sidebar-link active block px-3 py-2 mt-1" href="/organization-deletion">
            Organization deletion
          </Link>
        </nav>
      </aside>
      <main className="main-content grow p-3 lg:p-4">
        <div className="w-full px-3 px-0" style={{ maxWidth: 880 }}>
          <header className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <p className="eyebrow mb-1">Owner controls</p>
              <h1 className="page-title mb-0">Organization deletion and recovery</h1>
            </div>
            <label className="hf-label mb-0">
              Organization
              <select
                className="hf-select"
                value={organizationId}
                onChange={(event) => setOrganizationId(event.target.value)}
              >
                {organizations.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.deletedAt ? ' (recoverable)' : ''}
                  </option>
                ))}
              </select>
            </label>
          </header>
          {error && (
            <div className="hf-alert-danger" role="alert">
              {error}
            </div>
          )}
          {notice && (
            <div className="hf-alert-success" role="status">
              {notice}
            </div>
          )}
          {!organizations.length && (
            <div className="hf-card p-4">
              Only organization Owners can manage deletion and recovery.
            </div>
          )}
          {current && status && (
            <>
              <section
                className="hf-card border-0 shadow-sm p-4 mb-4"
                aria-labelledby="status-heading"
              >
                <h2 className="text-lg font-semibold tracking-tight" id="status-heading">
                  Current state
                </h2>
                <p className="mb-1">
                  {deleted
                    ? `Soft deleted ${new Date(status.deletedAt!).toLocaleString()}. Organization data is retained and recoverable.`
                    : scheduled
                      ? `Deletion scheduled for ${new Date(status.request!.scheduledAt).toLocaleString()}.`
                      : status.request
                        ? `Deletion request: ${status.request.status.toLowerCase()}.`
                        : 'Organization is active.'}
                </p>
                {status.request?.lastErrorCode && (
                  <p className="text-red-700 text-sm">
                    Worker status: {status.request.lastErrorCode} (attempt{' '}
                    {status.request.attemptCount}).
                  </p>
                )}
                {scheduled && (
                  <button
                    className="hf-button-outline-danger"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await request(`${root}/deletion/cancel`, {
                          method: 'POST',
                          body: JSON.stringify({ password }),
                        });
                      }, 'Pending deletion cancelled.')
                    }
                    type="button"
                  >
                    Cancel deletion (password required)
                  </button>
                )}
              </section>
              {!deleted && (
                <>
                  <section
                    className="hf-card border-0 shadow-sm p-4 mb-4"
                    aria-labelledby="policy-heading"
                  >
                    <h2 className="text-lg font-semibold tracking-tight" id="policy-heading">
                      Recovery grace period
                    </h2>
                    <p className="text-secondary">
                      No default is selected. Set 1–3650 days before a deletion request can be
                      scheduled. Data is soft deleted only; permanent purge and backup expiry are
                      not claimed.
                    </p>
                    <form
                      className="flex flex-wrap items-end gap-3"
                      onSubmit={(event) => void savePolicy(event)}
                    >
                      <label className="hf-label">
                        Grace period in days
                        <input
                          className="hf-input"
                          type="number"
                          min="1"
                          max="3650"
                          value={gracePeriodDays}
                          onChange={(event) => setGracePeriodDays(event.target.value)}
                        />
                      </label>
                      <button className="hf-button-primary" disabled={busy} type="submit">
                        Save policy
                      </button>
                    </form>
                  </section>
                  {!scheduled && (
                    <section
                      className="hf-card border-0 shadow-sm p-4"
                      aria-labelledby="delete-heading"
                    >
                      <h2 className="text-lg font-semibold tracking-tight" id="delete-heading">
                        Export and schedule deletion
                      </h2>
                      <p className="text-secondary">
                        A current export is required. Re-enter your account password for sensitive
                        actions. Authentication factors, password hashes, signing secrets, tokens,
                        channel credentials and email bodies containing authentication links are
                        excluded.
                      </p>
                      <label className="hf-label">
                        Account password
                        <input
                          className="hf-input"
                          type="password"
                          autoComplete="current-password"
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                        />
                      </label>
                      <div className="flex flex-wrap gap-2 mb-3">
                        <button
                          className="hf-button-outline-primary"
                          disabled={busy || password.length < 12}
                          onClick={() => void createExport()}
                          type="button"
                        >
                          Generate and download export
                        </button>
                        {exportId && (
                          <span className="self-center text-sm text-emerald-700">
                            Current export ready for this session.
                          </span>
                        )}
                      </div>
                      <form
                        className="flex flex-col gap-3 gap-3"
                        onSubmit={(event) => void scheduleDeletion(event)}
                      >
                        <label className="hf-label">
                          Type the exact organization name: <strong>{current.name}</strong>
                          <input
                            className="hf-input"
                            value={confirmation}
                            onChange={(event) => setConfirmation(event.target.value)}
                            required
                          />
                        </label>
                        <button
                          className="hf-button-danger self-start"
                          disabled={busy || !exportId || !gracePeriodDays || !password}
                          type="submit"
                        >
                          Schedule soft deletion
                        </button>
                      </form>
                    </section>
                  )}
                </>
              )}
              {deleted && (
                <section
                  className="hf-card border-0 shadow-sm p-4"
                  aria-labelledby="restore-heading"
                >
                  <h2 className="text-lg font-semibold tracking-tight" id="restore-heading">
                    Restore organization
                  </h2>
                  <p className="text-secondary">
                    Restoration reactivates the retained organization records. It does not restore
                    external provider data or backups.
                  </p>
                  <label className="hf-label">
                    Account password
                    <input
                      className="hf-input"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                  </label>
                  <form
                    className="flex flex-col gap-3 gap-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void run(async () => {
                        await request(`${root}/deletion/restore`, {
                          method: 'POST',
                          body: JSON.stringify({ password, confirmation }),
                        });
                        setConfirmation('');
                      }, 'Organization restored.');
                    }}
                  >
                    <label className="hf-label">
                      Type the exact organization name: <strong>{current.name}</strong>
                      <input
                        className="hf-input"
                        value={confirmation}
                        onChange={(event) => setConfirmation(event.target.value)}
                        required
                      />
                    </label>
                    <button
                      className="hf-button-primary self-start"
                      disabled={busy || !password}
                      type="submit"
                    >
                      Restore organization
                    </button>
                  </form>
                </section>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
