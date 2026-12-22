'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

type Organization = { id: string; name: string; role: string };
type AuditEvent = {
  id: string;
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  createdAt: string;
};
type Retention = {
  aiSessionDays: number | null;
  resolvedTicketDays: number | null;
  auditEventDays: number | null;
};
const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
async function request<T>(path: string): Promise<T> {
  const response = await fetch(`${api}${path}`, { credentials: 'include' });
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(typeof body.message === 'string' ? body.message : 'Request failed.');
  return body as T;
}

export default function AuditPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retention, setRetention] = useState<Retention>({
    aiSessionDays: null,
    resolvedTicketDays: null,
    auditEventDays: null,
  });
  const load = useCallback(async () => {
    if (!organizationId) return;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (from) params.set('from', `${from}T00:00:00.000Z`);
      if (to) params.set('to', `${to}T23:59:59.999Z`);
      const result = await request<{ events: AuditEvent[]; truncated: boolean }>(
        `/api/v1/organizations/${organizationId}/audit-events?${params}`,
      );
      setEvents(result.events);
      setTruncated(result.truncated);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load audit events.');
    } finally {
      setLoading(false);
    }
  }, [from, organizationId, q, to]);
  useEffect(() => {
    void request<{ organizations: Organization[] }>('/api/v1/organizations')
      .then(({ organizations: rows }) => {
        const allowed = rows.filter((item) => item.role === 'OWNER' || item.role === 'ADMIN');
        setOrganizations(allowed);
        setOrganizationId(allowed[0]?.id ?? '');
      })
      .catch((cause: unknown) =>
        setError(cause instanceof Error ? cause.message : 'Could not load organizations.'),
      );
  }, []);
  useEffect(() => {
    if (!organizationId) return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, organizationId]);
  useEffect(() => {
    if (!organizationId) return;
    const timer = window.setTimeout(() => {
      void request<Retention>(`/api/v1/organizations/${organizationId}/audit-events/retention`)
        .then(setRetention)
        .catch((cause: unknown) =>
          setError(cause instanceof Error ? cause.message : 'Could not load retention settings.'),
        );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [organizationId]);
  async function saveRetention(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    try {
      const response = await fetch(
        `${api}/api/v1/organizations/${organizationId}/audit-events/retention`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(retention),
        },
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          typeof body.message === 'string' ? body.message : 'Could not save retention settings.',
        );
      setRetention(body as Retention);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save retention settings.');
    }
  }
  async function exportCsv() {
    setError('');
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (from) params.set('from', `${from}T00:00:00.000Z`);
      if (to) params.set('to', `${to}T23:59:59.999Z`);
      const response = await fetch(
        `${api}/api/v1/organizations/${organizationId}/audit-events/export.csv?${params}`,
        { credentials: 'include' },
      );
      if (!response.ok) throw new Error('Audit export failed.');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'helpflow-audit.csv';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not export audit events.');
    }
  }
  return (
    <main className="container py-4">
      <nav className="flex gap-3 mb-4">
        <Link href="/workspace">Workspace</Link>
      </nav>
      <h1 className="text-2xl font-bold tracking-tight">Audit events</h1>
      <p className="text-secondary">
        Tenant-scoped audit metadata. Exports are bounded to 10,000 rows and contain no secrets or
        event payloads.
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
      <form
        className="grid grid-cols-12 gap-2 items-end mb-3"
        onSubmit={(event) => {
          event.preventDefault();
          void load();
        }}
      >
        <label className="col-span-12 md:col-span-4 hf-label">
          Search
          <input
            className="hf-input"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Action or target"
          />
        </label>
        <label className="col-span-12 sm:col-span-6 lg:col-span-3 hf-label">
          From
          <input
            className="hf-input"
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label className="col-span-12 sm:col-span-6 lg:col-span-3 hf-label">
          To
          <input
            className="hf-input"
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
        <div className="col-span-12 sm:col-span-6 lg:col-span-3">
          <button className="hf-button hf-button-primary" disabled={loading}>
            Search
          </button>{' '}
          <button
            type="button"
            className="hf-button hf-button-outline-secondary"
            onClick={() => void exportCsv()}
          >
            Export CSV
          </button>
        </div>
      </form>
      {error && (
        <div className="hf-alert hf-alert-danger" role="alert">
          {error}
        </div>
      )}
      {truncated && (
        <div className="hf-alert hf-alert-info">
          Showing the newest 500 events. Add a date filter for a complete view.
        </div>
      )}
      {organizations.length > 0 && (
        <form className="hf-card p-3 my-4" onSubmit={(event) => void saveRetention(event)}>
          <h2 className="text-lg font-semibold tracking-tight">Configurable retention</h2>
          <p className="text-sm text-secondary">
            Leave a field blank to disable deletion for that data type. No legal period is
            preselected. Configured data is automatically removed after its age limit.
          </p>
          <div className="grid grid-cols-12 gap-2">
            {(
              [
                ['aiSessionDays', 'AI session days'],
                ['resolvedTicketDays', 'Resolved ticket days'],
                ['auditEventDays', 'Audit event days'],
              ] as const
            ).map(([key, label]) => (
              <label className="col-span-12 md:col-span-4 hf-label" key={key}>
                {label}
                <input
                  className="hf-input"
                  type="number"
                  min="1"
                  value={retention[key] ?? ''}
                  onChange={(event) =>
                    setRetention((value) => ({
                      ...value,
                      [key]: event.target.value ? Number(event.target.value) : null,
                    }))
                  }
                />
              </label>
            ))}
          </div>
          <button className="hf-button hf-button-outline-primary self-start">
            Save retention policy
          </button>
        </form>
      )}
      {loading && <p role="status">Loading…</p>}
      {!loading && !events.length && <p>No audit events found.</p>}
      <section className="hf-list">
        {events.map((event) => (
          <article key={event.id} className="hf-list-item">
            <strong>{event.action}</strong>
            <div className="text-sm text-secondary">
              {event.targetType}
              {event.targetId ? ` · ${event.targetId}` : ''} · Actor {event.actorUserId ?? 'system'}{' '}
              · {new Date(event.createdAt).toLocaleString()}
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
