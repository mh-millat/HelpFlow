'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Org = { id: string; name: string; role: string };
type Result = {
  timezone: string;
  metrics: {
    createdTickets: number;
    currentlyResolved: number;
    openAtQueryTime: number;
    breachedSla: number;
    averageFirstResponseMinutes: number | null;
    averageResolutionMinutes: number | null;
    csatResponses: number;
    averageCsatScore: number | null;
    positiveCsatResponses: number;
    csatEligibleResolvedTickets: number;
    csatResponseRatePercent: number | null;
  };
  series: Array<{
    date: string;
    created: number;
    resolved: number;
    csatResponses: number;
    csatAverageScore: number | null;
  }>;
  metricDefinitions: Record<string, string>;
};
async function request<T>(path: string): Promise<T> {
  const response = await fetch(`${api}${path}`, { credentials: 'include' });
  const body = (await response.json().catch(() => ({}))) as { message?: string };
  if (!response.ok) throw new Error(body.message ?? 'Request failed.');
  return body as T;
}

export function AnalyticsPage() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [orgId, setOrgId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    void request<{ organizations: Org[] }>('/api/v1/organizations')
      .then((body) => {
        const eligible = body.organizations.filter(
          (org) => org.role !== 'CUSTOMER' && org.role !== 'AGENT',
        );
        setOrgs(eligible);
        setOrgId(eligible[0]?.id ?? '');
        setFrom(new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10));
        setTo(new Date().toISOString().slice(0, 10));
      })
      .catch((cause: unknown) =>
        setError(cause instanceof Error ? cause.message : 'Could not load organizations.'),
      );
  }, []);
  const load = useCallback(
    async (event?: React.FormEvent) => {
      event?.preventDefault();
      if (!orgId || !from || !to) return;
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ from, to });
        setResult(
          await request<Result>(`/api/v1/organizations/${orgId}/analytics/summary?${params}`),
        );
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not load analytics.');
      } finally {
        setLoading(false);
      }
    },
    [from, orgId, to],
  );
  useEffect(() => {
    if (orgId && from && to) {
      const timer = window.setTimeout(() => {
        void load();
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [from, load, orgId, to]);
  const maximum = Math.max(
    1,
    ...(result?.series.map((item) => Math.max(item.created, item.resolved)) ?? []),
  );
  return (
    <main className="container py-4">
      <nav className="d-flex gap-3 mb-4">
        <Link href="/workspace">Workspace</Link>
        <Link href="/inbox">Inbox</Link>
        <Link href="/sla">Routing and SLA</Link>
      </nav>
      <h1 className="h2">Analytics</h1>
      <p className="text-secondary">
        Ticket and SLA metrics use organization-local date boundaries. Reports are limited to 31
        days.
      </p>
      <form className="row g-2 align-items-end mb-4" onSubmit={(event) => void load(event)}>
        <label className="col-12 col-md form-label">
          Organization
          <select className="form-select" value={orgId} onChange={(e) => setOrgId(e.target.value)}>
            {orgs.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
        </label>
        <label className="col form-label">
          From
          <input
            className="form-control"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            required
          />
        </label>
        <label className="col form-label">
          Through
          <input
            className="form-control"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            required
          />
        </label>
        <div className="col">
          <button className="btn btn-primary" disabled={loading}>
            {loading ? 'Loading…' : 'Apply filters'}
          </button>
        </div>
      </form>
      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}
      {result && (
        <>
          <p className="small text-secondary">Timezone: {result.timezone}</p>
          <section className="row g-3" aria-label="Analytics summary">
            {[
              ['Created tickets', result.metrics.createdTickets, 'createdTickets'],
              ['Currently resolved', result.metrics.currentlyResolved, 'currentlyResolved'],
              ['Open at query time', result.metrics.openAtQueryTime, 'openAtQueryTime'],
              ['Breached SLA', result.metrics.breachedSla, 'breachedSla'],
              [
                'Average first response',
                result.metrics.averageFirstResponseMinutes === null
                  ? 'No data'
                  : `${result.metrics.averageFirstResponseMinutes} min`,
                'averageFirstResponseMinutes',
              ],
              [
                'Average resolution',
                result.metrics.averageResolutionMinutes === null
                  ? 'No data'
                  : `${result.metrics.averageResolutionMinutes} min`,
                'averageResolutionMinutes',
              ],
              [
                'Average CSAT score',
                result.metrics.averageCsatScore === null
                  ? 'No data'
                  : `${result.metrics.averageCsatScore} / 5`,
                'averageCsatScore',
              ],
              ['CSAT responses', result.metrics.csatResponses, 'csatResponses'],
              [
                'CSAT response rate',
                result.metrics.csatResponseRatePercent === null
                  ? 'No eligible resolutions'
                  : `${result.metrics.csatResponseRatePercent}%`,
                'csatResponseRatePercent',
              ],
              [
                'Positive ratings (4–5)',
                result.metrics.positiveCsatResponses,
                'positiveCsatResponses',
              ],
            ].map(([label, value, definition]) => (
              <article className="col-6 col-lg-4" key={String(definition)}>
                <div className="card h-100 p-3">
                  <span className="small text-secondary">{label}</span>
                  <strong className="fs-4">{value}</strong>
                  <small className="text-secondary">
                    {result.metricDefinitions[String(definition)]}
                  </small>
                </div>
              </article>
            ))}
          </section>
          <section className="card p-3 mt-4">
            <h2 className="h5">Daily CSAT trend</h2>
            {result.series.every((item) => item.csatResponses === 0) ? (
              <p>No satisfaction ratings for tickets resolved in this period.</p>
            ) : (
              <div
                className="d-flex align-items-end gap-2 overflow-auto"
                style={{ minHeight: 150 }}
              >
                {result.series.map((item) => (
                  <div
                    className="d-flex flex-column align-items-center justify-content-end gap-1"
                    key={item.date}
                    style={{ minWidth: 52, height: 132 }}
                  >
                    <span className="small" title={`${item.csatResponses} responses`}>
                      {item.csatAverageScore === null ? '—' : item.csatAverageScore.toFixed(1)}
                    </span>
                    <span
                      className="bg-info rounded-top"
                      title={`${item.csatResponses} responses; mean ${item.csatAverageScore ?? 'no data'} out of 5`}
                      style={{
                        width: 24,
                        height: `${item.csatAverageScore ? item.csatAverageScore * 18 : 0}px`,
                      }}
                    />
                    <small>{item.date.slice(5)}</small>
                  </div>
                ))}
              </div>
            )}
            <p className="small text-secondary mb-0">
              Mean rating by local resolution date; each ticket contributes at most one response.
            </p>
          </section>
          <section className="card p-3 mt-4">
            <h2 className="h5">Daily ticket volume</h2>
            {result.series.every((item) => item.created === 0 && item.resolved === 0) ? (
              <p>No ticket activity for this period.</p>
            ) : (
              <div
                className="d-flex align-items-end gap-2 overflow-auto"
                style={{ minHeight: 220 }}
              >
                {result.series.map((item) => (
                  <div
                    className="d-flex flex-column align-items-center justify-content-end gap-1"
                    key={item.date}
                    style={{ minWidth: 42, height: 200 }}
                  >
                    <div className="d-flex align-items-end gap-1" style={{ height: 160 }}>
                      <span
                        title={`${item.created} created`}
                        className="bg-primary rounded-top"
                        style={{
                          width: 12,
                          height: `${Math.max(item.created ? 4 : 0, (item.created / maximum) * 150)}px`,
                        }}
                      />
                      <span
                        title={`${item.resolved} resolved`}
                        className="bg-success rounded-top"
                        style={{
                          width: 12,
                          height: `${Math.max(item.resolved ? 4 : 0, (item.resolved / maximum) * 150)}px`,
                        }}
                      />
                    </div>
                    <small>{item.date.slice(5)}</small>
                  </div>
                ))}
              </div>
            )}
            <p className="small text-secondary mb-0">
              Blue: created · green: resolved during the local date.
            </p>
          </section>
        </>
      )}
    </main>
  );
}
