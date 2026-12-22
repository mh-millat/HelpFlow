'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

type Organization = { id: string; name: string; role: string };
type Channel = {
  id: string;
  kind: string;
  provider: string;
  displayName: string;
  status: string;
  lastErrorCode: string | null;
  lastCheckedAt: string | null;
};
const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${api}${path}`, { credentials: 'include' });
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(typeof body.message === 'string' ? body.message : 'Request failed.');
  return body as T;
}

export default function ChannelsPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    void get<{ organizations: Organization[] }>('/api/v1/organizations')
      .then(({ organizations: rows }) => {
        const eligible = rows.filter((row) => row.role === 'OWNER' || row.role === 'ADMIN');
        setOrganizations(eligible);
        setOrganizationId(eligible[0]?.id ?? '');
      })
      .catch((cause: unknown) =>
        setError(cause instanceof Error ? cause.message : 'Could not load organizations.'),
      )
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!organizationId) return;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError('');
      void get<{ channels: Channel[] }>(`/api/v1/organizations/${organizationId}/channels`)
        .then((result) => setChannels(result.channels))
        .catch((cause: unknown) =>
          setError(cause instanceof Error ? cause.message : 'Could not load channel connections.'),
        )
        .finally(() => setLoading(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [organizationId]);

  return (
    <main className="container py-4">
      <nav className="d-flex gap-3 mb-4">
        <Link href="/workspace">Workspace</Link>
        <Link href="/inbox">Inbox</Link>
      </nav>
      <h1 className="h2">Channel connections</h1>
      <p className="text-secondary">
        Connection inventory is tenant-scoped. Provider credentials are held by secret references
        and never returned by this API.
      </p>
      {organizations.length > 1 && (
        <label className="form-label">
          Organization
          <select
            className="form-select"
            value={organizationId}
            onChange={(event) => setOrganizationId(event.target.value)}
          >
            {organizations.map((organization) => (
              <option key={organization.id} value={organization.id}>
                {organization.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}
      {loading && <p role="status">Loading connections…</p>}
      {!loading && !organizations.length && !error && (
        <p>No organization with channel administration access is available.</p>
      )}
      {!loading && organizations.length > 0 && channels.length === 0 && (
        <div className="alert alert-info">
          No external provider is configured. Website chat remains the initial channel; provider
          activation requires the approvals recorded in ANSWER.md.
        </div>
      )}
      <section className="row g-3">
        {channels.map((channel) => (
          <article className="col-12 col-md-6" key={channel.id}>
            <div className="card p-3 h-100">
              <h2 className="h5">{channel.displayName}</h2>
              <p>
                {channel.kind} · {channel.provider}
              </p>
              <p className="mb-1">Status: {channel.status}</p>
              {channel.lastErrorCode && (
                <p className="text-danger">Last error: {channel.lastErrorCode}</p>
              )}
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
