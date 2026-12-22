'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

type Organization = { id: string; name: string; role: string };
type Summary = {
  subscription: {
    status: string;
    plan: { code: string; displayName: string } | null;
    periodEnd: string | null;
  };
  usage: Array<{ metric: string; quantity: string }>;
  usageWindow: { from: string; through: string };
  billingProviderConfigured: boolean;
  commercialTermsConfigured: boolean;
};
const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${api}${path}`, { credentials: 'include' });
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(typeof body.message === 'string' ? body.message : 'Request failed.');
  return body as T;
}

export default function BillingPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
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
      void get<Summary>(`/api/v1/organizations/${organizationId}/billing/summary`)
        .then(setSummary)
        .catch((cause: unknown) =>
          setError(cause instanceof Error ? cause.message : 'Could not load billing information.'),
        )
        .finally(() => setLoading(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [organizationId]);

  return (
    <main className="container py-4">
      <nav className="flex gap-3 mb-4">
        <Link href="/workspace">Workspace</Link>
        <Link href="/analytics">Analytics</Link>
      </nav>
      <h1 className="text-2xl font-bold tracking-tight">Billing and usage</h1>
      <p className="text-secondary">
        Provider-independent account and usage view. No plan price, quota, or payment method is
        configured.
      </p>
      {organizations.length > 1 && (
        <label className="hf-label">
          Organization
          <select
            className="hf-select"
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
        <div className="hf-alert hf-alert-danger" role="alert">
          {error}
        </div>
      )}
      {loading && <p role="status">Loading billing information…</p>}
      {!loading && !organizations.length && !error && (
        <p>No organization with billing access is available.</p>
      )}
      {summary && !loading && (
        <>
          <section className="hf-card p-3 mb-3">
            <h2 className="text-lg font-semibold tracking-tight">Subscription</h2>
            <p className="mb-1">Status: {summary.subscription.status}</p>
            <p className="mb-0">
              Plan: {summary.subscription.plan?.displayName ?? 'Not configured'}
            </p>
          </section>
          <section className="hf-card p-3">
            <h2 className="text-lg font-semibold tracking-tight">
              Usage recorded in the last 30 days
            </h2>
            {summary.usage.length ? (
              <ul className="mb-0">
                {summary.usage.map((item) => (
                  <li key={item.metric}>
                    {item.metric}: {item.quantity}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-0">No usage events recorded in this period.</p>
            )}
          </section>
          <p className="text-sm text-secondary mt-3">
            Payment provider: {summary.billingProviderConfigured ? 'Configured' : 'Not configured'}{' '}
            · Commercial terms:{' '}
            {summary.commercialTermsConfigured ? 'Configured' : 'Not configured'}
          </p>
        </>
      )}
    </main>
  );
}
