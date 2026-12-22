'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

type Organization = { id: string; name: string; role: string };
type Hook = {
  id: string;
  name: string;
  endpointUrl: string;
  events: string[];
  active: boolean;
  createdAt: string;
};
type Delivery = {
  id: string;
  eventName: string;
  eventKey: string;
  status: string;
  attempt: number;
  responseCode: number | null;
  failureCode: string | null;
  createdAt: string;
  attempts: Array<{
    attempt: number;
    responseCode: number | null;
    failureCode: string | null;
    completedAt: string | null;
  }>;
};
const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const supportedEvents = [
  'ticket.created',
  'ticket.updated',
  'ticket.status_changed',
  'ticket.assigned',
  'ticket.reply_created',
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

export default function WebhooksPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [hooks, setHooks] = useState<Hook[]>([]);
  const [deliveries, setDeliveries] = useState<Record<string, Delivery[]>>({});
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<string[]>(['ticket.created']);
  const [signingSecret, setSigningSecret] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (id: string) => {
    setHooks(await request<Hook[]>(`/api/v1/organizations/${id}/webhooks`));
  }, []);
  useEffect(() => {
    void request<{ organizations: Organization[] }>('/api/v1/organizations')
      .then(({ organizations: rows }) => {
        const eligible = rows.filter((row) => row.role === 'OWNER' || row.role === 'ADMIN');
        setOrganizations(eligible);
        setOrganizationId(eligible[0]?.id ?? '');
      })
      .catch((cause: unknown) =>
        setError(cause instanceof Error ? cause.message : 'Could not load organizations.'),
      );
  }, []);
  useEffect(() => {
    if (!organizationId) return;
    const timer = window.setTimeout(() => {
      setBusy(true);
      setError('');
      void load(organizationId)
        .catch((cause: unknown) =>
          setError(
            cause instanceof Error ? cause.message : 'Could not load webhook subscriptions.',
          ),
        )
        .finally(() => setBusy(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load, organizationId]);
  async function create(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    setSigningSecret('');
    try {
      const result = await request<{ signingSecret: string }>(
        `/api/v1/organizations/${organizationId}/webhooks`,
        { method: 'POST', body: JSON.stringify({ name, endpointUrl: url, events }) },
      );
      setSigningSecret(result.signingSecret);
      setNotice('Subscription created. Copy the signing secret now; it will not be shown again.');
      setName('');
      setUrl('');
      await load(organizationId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create webhook.');
    } finally {
      setBusy(false);
    }
  }
  async function showDeliveries(id: string) {
    setBusy(true);
    setError('');
    try {
      const result = await request<Delivery[]>(
        `/api/v1/organizations/${organizationId}/webhooks/${id}/deliveries`,
      );
      setDeliveries((value) => ({ ...value, [id]: result }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load delivery history.');
    } finally {
      setBusy(false);
    }
  }
  async function disable(id: string) {
    setBusy(true);
    setError('');
    try {
      await request(`/api/v1/organizations/${organizationId}/webhooks/${id}`, { method: 'DELETE' });
      await load(organizationId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not disable webhook.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="container py-4">
      <nav className="flex gap-3 mb-4">
        <Link href="/workspace">Workspace</Link>
      </nav>
      <h1 className="text-2xl font-bold tracking-tight">Signed webhooks</h1>
      <p className="text-secondary">
        Deliveries are tenant-scoped and retried up to five times. Secrets are encrypted at rest;
        configure a server-side 32-byte hex `WEBHOOK_ENCRYPTION_KEY` before creating subscriptions.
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
      {signingSecret && (
        <div className="hf-alert hf-alert-warning">
          <label className="hf-label" htmlFor="webhook-secret">
            Copy signing secret now
          </label>
          <input
            id="webhook-secret"
            className="hf-input font-mono"
            readOnly
            value={signingSecret}
          />
        </div>
      )}
      {organizations.length > 0 && (
        <form className="hf-card p-3 mb-4" onSubmit={(event) => void create(event)}>
          <h2 className="text-lg font-semibold tracking-tight">Subscribe endpoint</h2>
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
            HTTPS endpoint
            <input
              className="hf-input"
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://hooks.example.com/helpflow"
              required
            />
          </label>
          <fieldset>
            <legend className="text-base">Events</legend>
            {supportedEvents.map((item) => (
              <label className="hf-check" key={item}>
                <input
                  className="hf-check-input"
                  type="checkbox"
                  checked={events.includes(item)}
                  onChange={(event) =>
                    setEvents((value) =>
                      event.target.checked
                        ? [...value, item]
                        : value.filter((entry) => entry !== item),
                    )
                  }
                />
                <span className="hf-check-label">{item}</span>
              </label>
            ))}
          </fieldset>
          <button
            className="hf-button hf-button-primary self-start"
            disabled={busy || !events.length}
          >
            Create subscription
          </button>
        </form>
      )}
      <section>
        <h2 className="text-lg font-semibold tracking-tight">Subscriptions</h2>
        {!busy && organizations.length > 0 && !hooks.length && (
          <p>No webhook subscriptions configured.</p>
        )}
        {hooks.map((hook) => (
          <article className="hf-card p-3 mb-3" key={hook.id}>
            <div className="flex flex-wrap justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold tracking-tight">{hook.name}</h3>
                <p className="text-sm break-words">{hook.endpointUrl}</p>
                <p className="text-sm">
                  Events: {hook.events.join(', ')} · {hook.active ? 'Active' : 'Disabled'}
                </p>
              </div>
              {hook.active && (
                <div className="flex gap-2 self-start">
                  <button
                    className="hf-button hf-button-outline-primary hf-button-sm"
                    disabled={busy}
                    onClick={() => void showDeliveries(hook.id)}
                  >
                    Delivery history
                  </button>
                  <button
                    className="hf-button hf-button-outline-danger hf-button-sm"
                    disabled={busy}
                    onClick={() => void disable(hook.id)}
                  >
                    Disable
                  </button>
                </div>
              )}
            </div>
            {deliveries[hook.id]?.map((delivery) => (
              <div className="border-t pt-2 mt-2" key={delivery.id}>
                <p className="text-sm mb-1">
                  {delivery.eventName} · {delivery.status} · attempts {delivery.attempt}/5 ·
                  response {delivery.responseCode ?? 'none'} {delivery.failureCode ?? ''}
                </p>
                {delivery.attempts.map((attempt) => (
                  <small className="block text-secondary" key={attempt.attempt}>
                    Attempt {attempt.attempt}:{' '}
                    {attempt.responseCode ?? attempt.failureCode ?? 'interrupted'}
                  </small>
                ))}
              </div>
            ))}
          </article>
        ))}
      </section>
    </main>
  );
}
