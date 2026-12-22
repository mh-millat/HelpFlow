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
      <nav className="d-flex gap-3 mb-4">
        <Link href="/workspace">Workspace</Link>
      </nav>
      <h1 className="h2">Audit events</h1>
      <p className="text-secondary">
        Tenant-scoped audit metadata. Exports are bounded to 10,000 rows and contain no secrets or
        event payloads.
      </p>
      {organizations.length > 1 && (
        <label className="form-label">
          Organization
          <select
            className="form-select"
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
        className="row g-2 align-items-end mb-3"
        onSubmit={(event) => {
          event.preventDefault();
          void load();
        }}
      >
        <label className="col-12 col-md-4 form-label">
          Search
          <input
            className="form-control"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Action or target"
          />
        </label>
        <label className="col form-label">
          From
          <input
            className="form-control"
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label className="col form-label">
          To
          <input
            className="form-control"
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
        <div className="col">
          <button className="btn btn-primary" disabled={loading}>
            Search
          </button>{' '}
          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={() => void exportCsv()}
          >
            Export CSV
          </button>
        </div>
      </form>
      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}
      {truncated && (
        <div className="alert alert-info">
          Showing the newest 500 events. Add a date filter for a complete view.
        </div>
      )}
      {organizations.length > 0 && (
        <form className="card p-3 my-4" onSubmit={(event) => void saveRetention(event)}>
          <h2 className="h5">Configurable retention</h2>
          <p className="small text-secondary">
            Leave a field blank to disable deletion for that data type. No legal period is
            preselected. Configured data is automatically removed after its age limit.
          </p>
          <div className="row g-2">
            {(
              [
                ['aiSessionDays', 'AI session days'],
                ['resolvedTicketDays', 'Resolved ticket days'],
                ['auditEventDays', 'Audit event days'],
              ] as const
            ).map(([key, label]) => (
              <label className="col-12 col-md-4 form-label" key={key}>
                {label}
                <input
                  className="form-control"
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
          <button className="btn btn-outline-primary align-self-start">
            Save retention policy
          </button>
        </form>
      )}
      {loading && <p role="status">Loading…</p>}
      {!loading && !events.length && <p>No audit events found.</p>}
      <section className="list-group">
        {events.map((event) => (
          <article key={event.id} className="list-group-item">
            <strong>{event.action}</strong>
            <div className="small text-secondary">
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
