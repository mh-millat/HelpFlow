'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Org = { id: string; name: string; role: string };
type Version = { id: string; version: number; snapshot: unknown; createdAt: string };
type Execution = {
  id: string;
  eventType: string;
  status: string;
  attempt: number;
  failureReason: string | null;
  createdAt: string;
  completedAt: string | null;
};
export default function Page() {
  const params = useParams<{ ruleId: string }>();
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [orgId, setOrgId] = useState('');
  const [rows, setRows] = useState<Execution[]>([]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [error, setError] = useState('');
  const role = orgs.find((org) => org.id === orgId)?.role ?? '';
  useEffect(() => {
    void fetch(`${api}/api/v1/organizations`, { credentials: 'include' })
      .then((r) => r.json())
      .then((body: { organizations: Org[] }) => {
        const eligible = body.organizations.filter(
          (o) => o.role !== 'CUSTOMER' && o.role !== 'VIEWER',
        );
        setOrgs(eligible);
        setOrgId(eligible[0]?.id ?? '');
      })
      .catch(() => setError('Could not load organizations.'));
  }, []);
  useEffect(() => {
    if (!orgId) return;
    void Promise.all([
      fetch(`${api}/api/v1/organizations/${orgId}/automation/rules/${params.ruleId}/executions`, {
        credentials: 'include',
      }),
      fetch(`${api}/api/v1/organizations/${orgId}/automation/rules/${params.ruleId}/versions`, {
        credentials: 'include',
      }),
    ])
      .then(async ([executionResponse, versionResponse]) => {
        const [executionBody, versionBody] = (await Promise.all([
          executionResponse.json(),
          versionResponse.json(),
        ])) as [Execution[] | { message?: string }, Version[] | { message?: string }];
        if (!executionResponse.ok || !Array.isArray(executionBody))
          throw new Error(
            !Array.isArray(executionBody) ? executionBody.message : 'Could not load executions.',
          );
        if (!versionResponse.ok || !Array.isArray(versionBody))
          throw new Error(
            !Array.isArray(versionBody) ? versionBody.message : 'Could not load versions.',
          );
        setRows(executionBody);
        setVersions(versionBody);
      })
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : 'Could not load execution history.'),
      );
  }, [orgId, orgs, params.ruleId]);
  async function retry(id: string) {
    setError('');
    try {
      const response = await fetch(
        `${api}/api/v1/organizations/${orgId}/automation/rules/executions/${id}/retry`,
        { method: 'POST', credentials: 'include' },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message ?? 'Could not retry execution.');
      }
      const refreshed = await fetch(
        `${api}/api/v1/organizations/${orgId}/automation/rules/${params.ruleId}/executions`,
        { credentials: 'include' },
      );
      setRows((await refreshed.json()) as Execution[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not retry execution.');
    }
  }
  return (
    <main className="container py-4">
      <Link href="/automation">← Automation</Link>
      <h1 className="text-2xl font-bold tracking-tight mt-3">Execution history</h1>
      {orgs.length > 1 && (
        <select
          className="hf-select mb-3"
          aria-label="Organization"
          value={orgId}
          onChange={(e) => setOrgId(e.target.value)}
        >
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )}
      {error && (
        <div className="hf-alert hf-alert-danger" role="alert">
          {error}
        </div>
      )}
      {!error && rows.length === 0 && <p>No executions recorded for this rule.</p>}
      <div className="hf-list">
        {rows.map((row) => (
          <article className="hf-list-item" key={row.id}>
            <div className="flex justify-between">
              <strong>{row.eventType}</strong>
              <span>{row.status}</span>
            </div>
            <div className="text-sm text-secondary">
              {new Date(row.createdAt).toLocaleString()} · attempt {row.attempt}
              {row.completedAt ? ` · completed ${new Date(row.completedAt).toLocaleString()}` : ''}
            </div>
            {row.failureReason && <p className="text-red-700 mb-0">{row.failureReason}</p>}
            {row.status === 'FAILED' && (role === 'OWNER' || role === 'ADMIN') && (
              <button
                className="hf-button-sm hf-button-outline-primary mt-2"
                onClick={() => void retry(row.id)}
              >
                Retry failed execution
              </button>
            )}
          </article>
        ))}
      </div>
      <h2 className="text-lg font-semibold tracking-tight mt-4">Rule versions</h2>
      {!versions.length ? (
        <p>No saved versions.</p>
      ) : (
        <div className="hf-list">
          {versions.map((version) => (
            <article className="hf-list-item" key={version.id}>
              <strong>Version {version.version}</strong>
              <span className="ms-2 text-secondary">
                {new Date(version.createdAt).toLocaleString()}
              </span>
              <pre className="text-sm mt-2 mb-0 text-wrap">
                {JSON.stringify(version.snapshot, null, 2)}
              </pre>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
