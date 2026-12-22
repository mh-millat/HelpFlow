'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

type Organization = { id: string; name: string; role: string };
type ApiKey = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  rotatedFromId: string | null;
};
const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const scopes = [
  'support.read',
  'support.update',
  'support.resolve',
  'support.assign',
  'customers.read',
  'knowledge.read',
  'analytics.read',
];
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(typeof body.message === 'string' ? body.message : 'Request failed.');
  return body as T;
}

export default function ApiKeysPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [name, setName] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [selected, setSelected] = useState<string[]>(['support.read']);
  const [secret, setSecret] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const loadKeys = useCallback(async (id: string) => {
    const result = await request<{ keys: ApiKey[] }>(`/api/v1/organizations/${id}/api-keys`);
    setKeys(result.keys);
  }, []);
  useEffect(() => {
    void request<{ organizations: Organization[] }>('/api/v1/organizations')
      .then(({ organizations: rows }) => {
        const eligible = rows.filter((row) => row.role === 'OWNER' || row.role === 'ADMIN');
        setOrganizations(eligible);
        setOrganizationId(eligible[0]?.id ?? '');
        setExpiresAt(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
      })
      .catch((cause: unknown) =>
        setError(cause instanceof Error ? cause.message : 'Could not load organizations.'),
      );
  }, []);
  useEffect(() => {
    if (!organizationId) return;
    const timer = window.setTimeout(() => {
      setBusy(true);
      void loadKeys(organizationId)
        .catch((cause: unknown) =>
          setError(cause instanceof Error ? cause.message : 'Could not load keys.'),
        )
        .finally(() => setBusy(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadKeys, organizationId]);
  async function create(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    setSecret('');
    try {
      const result = await request<{ secret: string }>(
        `/api/v1/organizations/${organizationId}/api-keys`,
        {
          method: 'POST',
          body: JSON.stringify({
            name,
            scopes: selected,
            expiresAt: new Date(`${expiresAt}T23:59:59.000Z`).toISOString(),
          }),
        },
      );
      setSecret(result.secret);
      setName('');
      setNotice('Key created. Copy the secret now; it will not be shown again.');
      await loadKeys(organizationId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create key.');
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id: string) {
    setBusy(true);
    setError('');
    try {
      await request(`/api/v1/organizations/${organizationId}/api-keys/${id}`, { method: 'DELETE' });
      await loadKeys(organizationId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not revoke key.');
    } finally {
      setBusy(false);
    }
  }
  async function rotate(id: string) {
    setBusy(true);
    setError('');
    setSecret('');
    setNotice('');
    try {
      const result = await request<{ secret: string }>(
        `/api/v1/organizations/${organizationId}/api-keys/${id}/rotate`,
        {
          method: 'POST',
          body: JSON.stringify({ expiresAt: new Date(`${expiresAt}T23:59:59.000Z`).toISOString() }),
        },
      );
      setSecret(result.secret);
      setNotice(
        'Key rotated. The prior key was revoked. Copy the new secret now; it will not be shown again.',
      );
      await loadKeys(organizationId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not rotate key.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="container py-4">
      <nav className="flex gap-3 mb-4">
        <Link href="/workspace">Workspace</Link>
      </nav>
      <h1 className="text-2xl font-bold tracking-tight">Scoped API keys</h1>
      <p className="text-secondary">
        Keys inherit only the creator’s current organization permissions. Secrets are returned once,
        stored as digests, and expire.
      </p>
      {organizations.length > 1 && (
        <label className="hf-label">
          Organization
          <select
            className="hf-select"
            value={organizationId}
            onChange={(event) => setOrganizationId(event.target.value)}
          >
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && (
        <div className="hf-alert hf-alert-danger" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="hf-alert hf-alert-success" role="status">
          {notice}
        </div>
      )}
      {secret && (
        <div className="hf-alert hf-alert-warning">
          <label className="hf-label" htmlFor="new-api-key">
            Copy this secret now
          </label>
          <input id="new-api-key" className="hf-input font-mono" readOnly value={secret} />
        </div>
      )}
      {organizations.length > 0 && (
        <form className="hf-card p-3 mb-4" onSubmit={(event) => void create(event)}>
          <h2 className="text-lg font-semibold tracking-tight">Create key</h2>
          <label className="hf-label">
            Name
            <input
              className="hf-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={120}
            />
          </label>
          <label className="hf-label">
            Expires
            <input
              type="date"
              className="hf-input"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
              required
            />
          </label>
          <fieldset>
            <legend className="text-base">Scopes</legend>
            {scopes.map((scope) => (
              <label className="hf-check" key={scope}>
                <input
                  className="hf-check-input"
                  type="checkbox"
                  checked={selected.includes(scope)}
                  onChange={(event) =>
                    setSelected((value) =>
                      event.target.checked
                        ? [...value, scope]
                        : value.filter((item) => item !== scope),
                    )
                  }
                />
                <span className="hf-check-label">{scope}</span>
              </label>
            ))}
          </fieldset>
          <button
            disabled={busy || !name || !selected.length}
            className="hf-button hf-button-primary self-start"
          >
            Create key
          </button>
        </form>
      )}
      <section>
        <h2 className="text-lg font-semibold tracking-tight">Keys</h2>
        {busy && <p role="status">Loading…</p>}
        {!busy && !keys.length && <p>No API keys.</p>}
        {keys.map((key) => (
          <article className="hf-card p-3 mb-2" key={key.id}>
            <div className="flex justify-between gap-3">
              <div>
                <strong>{key.name}</strong>
                <p className="text-sm mb-1 font-mono">{key.prefix}…</p>
                <p className="text-sm mb-1">Scopes: {key.scopes.join(', ')}</p>
                <p className="text-sm mb-0">
                  Expires: {new Date(key.expiresAt).toLocaleDateString()} · Last used:{' '}
                  {key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleString() : 'Never'} ·{' '}
                  {key.revokedAt ? 'Revoked' : 'Active'}
                </p>
                {key.rotatedFromId && (
                  <p className="text-sm mb-0">Rotated from key {key.rotatedFromId}</p>
                )}
              </div>
              {!key.revokedAt && (
                <div className="flex gap-2 self-start">
                  <button
                    className="hf-button hf-button-outline-primary hf-button-sm"
                    disabled={busy || !expiresAt}
                    onClick={() => void rotate(key.id)}
                  >
                    Rotate
                  </button>
                  <button
                    className="hf-button hf-button-outline-danger hf-button-sm"
                    disabled={busy}
                    onClick={() => void revoke(key.id)}
                  >
                    Revoke
                  </button>
                </div>
              )}
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
