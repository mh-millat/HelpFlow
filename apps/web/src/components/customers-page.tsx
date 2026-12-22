'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { downloadTicketAttachment, uploadTicketAttachment } from './attachment-actions';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Role = 'OWNER' | 'ADMIN' | 'SUPERVISOR' | 'AGENT' | 'VIEWER' | 'CUSTOMER';
type Organization = { id: string; name: string; slug: string; role: Role };
type Contact = { id?: string; kind: 'EMAIL' | 'PHONE'; value: string; isPrimary?: boolean };
type Customer = {
  id: string;
  name: string;
  company: string | null;
  notes: string | null;
  tags: string[];
  contacts: Contact[];
  createdAt: string;
  updatedAt: string;
};
type HistoryEvent = {
  id: string;
  eventType: string;
  summary: string;
  occurredAt: string;
  resourceId: string | null;
};
type PortalTicket = {
  id: string;
  title: string;
  description: string;
  status: 'OPEN' | 'PENDING' | 'RESOLVED';
  priority: string;
  updatedAt: string;
  satisfaction?: { score: number; comment: string | null; submittedAt: string } | null;
  replies: Array<{
    id: string;
    body: string;
    createdAt: string;
    attachments?: Array<{ id: string; fileName: string; mediaType: string; byteSize: number }>;
  }>;
};
type CoBrowsingConsent = {
  id: string;
  status: 'REQUESTED' | 'CONSENTED' | 'WITHDRAWN' | 'CLOSED' | 'EXPIRED';
  expiresAt: string;
  requestedAt: string;
};
type PublicKnowledgeSuggestion = { id: string; title: string; slug: string; summary: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const payload = (await response.json().catch(() => ({}))) as { message?: string | string[] };
  if (!response.ok)
    throw new Error(
      Array.isArray(payload.message)
        ? payload.message.join(', ')
        : (payload.message ?? 'Request failed.'),
    );
  return payload as T;
}

export function CustomersPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [events, setEvents] = useState<HistoryEvent[]>([]);
  const [query, setQuery] = useState('');
  const [contactKind, setContactKind] = useState('');
  const [contactValue, setContactValue] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(false);

  const organization = organizations.find((item) => item.id === organizationId);
  const canCreate = organization ? ['OWNER', 'ADMIN'].includes(organization.role) : false;
  const canRead = organization ? ['OWNER', 'ADMIN', 'VIEWER'].includes(organization.role) : false;
  const canUpdate = canCreate;
  const canDelete = organization ? ['OWNER', 'ADMIN'].includes(organization.role) : false;

  const loadOrganizations = useCallback(async () => {
    try {
      const result = await request<{ organizations: Organization[] }>('/api/v1/organizations');
      setOrganizations(result.organizations);
      setOrganizationId((current) => current || result.organizations[0]?.id || '');
      if (!result.organizations.length)
        setError('Create or join an organization to manage its customers.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load organizations.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCustomers = useCallback(
    async (reset = true, pageCursor?: string | null, clearSelection = false) => {
      if (!organizationId) return;
      setLoading(true);
      setError('');
      try {
        const activeCursor = reset ? '' : (pageCursor ?? '');
        const params = new URLSearchParams({ limit: '25' });
        if (query.trim()) params.set('q', query.trim());
        if (contactKind && contactValue.trim()) {
          params.set('contactKind', contactKind);
          params.set('contact', contactValue.trim());
        }
        if (activeCursor) params.set('cursor', activeCursor);
        const result = await request<{ customers: Customer[]; nextCursor: string | null }>(
          `/api/v1/organizations/${organizationId}/customers?${params}`,
        );
        setCustomers((current) => (reset ? result.customers : [...current, ...result.customers]));
        setNextCursor(result.nextCursor);
        if (clearSelection) setSelected(null);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not load customers.');
      } finally {
        setLoading(false);
      }
    },
    [contactKind, contactValue, organizationId, query],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void loadOrganizations(), 0);
    return () => window.clearTimeout(timer);
  }, [loadOrganizations]);
  useEffect(() => {
    if (organization?.role === 'CUSTOMER') return;
    const timer = window.setTimeout(() => void loadCustomers(true, null, true), 0);
    return () => window.clearTimeout(timer);
    // Organization changes trigger a new initial directory request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationId]);

  async function selectCustomer(customer: Customer) {
    setSelected(customer);
    setEditing(false);
    try {
      const [detail, history] = await Promise.all([
        request<{ customer: Customer }>(
          `/api/v1/organizations/${organizationId}/customers/${customer.id}`,
        ),
        request<{ events: HistoryEvent[] }>(
          `/api/v1/organizations/${organizationId}/customers/${customer.id}/history`,
        ),
      ]);
      setSelected(detail.customer);
      setEvents(history.events);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load customer details.');
    }
  }

  async function saveCustomer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const contacts = [
      ...String(data.get('email') ?? '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
        .map((value) => ({ kind: 'EMAIL', value })),
      ...String(data.get('phone') ?? '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
        .map((value) => ({ kind: 'PHONE', value })),
    ];
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const body = {
        name: String(data.get('name') ?? '').trim(),
        company: String(data.get('company') ?? '').trim() || null,
        notes: String(data.get('notes') ?? '').trim() || null,
        tags: String(data.get('tags') ?? '')
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
        contacts,
      };
      const route = `/api/v1/organizations/${organizationId}/customers${selected && editing ? `/${selected.id}` : ''}`;
      const result = await request<{ customer: Customer }>(route, {
        method: selected && editing ? 'PATCH' : 'POST',
        body: JSON.stringify(body),
      });
      setSelected(result.customer);
      setEditing(false);
      setNotice(selected ? 'Customer profile saved.' : 'Customer created.');
      await loadCustomers(true, null, false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save customer.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteCustomer() {
    if (!selected || !window.confirm(`Delete ${selected.name} and its customer profile?`)) return;
    setBusy(true);
    setError('');
    try {
      await request(`/api/v1/organizations/${organizationId}/customers/${selected.id}`, {
        method: 'DELETE',
      });
      setSelected(null);
      setEvents([]);
      setNotice('Customer deleted.');
      await loadCustomers(true, null, false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete customer.');
    } finally {
      setBusy(false);
    }
  }

  if (organization?.role === 'CUSTOMER') return <CustomerSelfPage organizations={organizations} />;

  return (
    <div className="app-shell min-h-screen flex flex-col md:flex-row">
      <aside className="sidebar flex flex-col p-3 lg:p-4">
        <Link className="flex items-center gap-2 mb-4" href="/workspace">
          <span className="brand-mark">H</span>
          <span className="brand-name">HelpFlow</span>
        </Link>
        <nav aria-label="Workspace" className="sidebar-nav grid gap-2">
          <Link className="sidebar-link p-2" href="/workspace">
            Workspace
          </Link>
          <span aria-current="page" className="sidebar-link active p-2">
            Customers
          </span>
          <Link className="sidebar-link p-2" href="/knowledge">
            Knowledge base
          </Link>
        </nav>
      </aside>
      <main className="main-content grow p-3 lg:p-5">
        <header className="topbar flex flex-wrap items-center justify-between gap-3 rounded-2xl px-3 px-lg-4 py-3">
          <div>
            <p className="eyebrow mb-1">Organization workspace</p>
            <h1 className="page-title mb-0">Customers</h1>
          </div>
          <label className="hf-label mb-0">
            Organization
            <select
              className="hf-select mt-1"
              onChange={(event) => setOrganizationId(event.target.value)}
              value={organizationId}
            >
              {organizations.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.role}
                </option>
              ))}
            </select>
          </label>
          <Link className="hf-button hf-button-outline-secondary" href="/workspace">
            Back to workspace
          </Link>
        </header>
        {error && (
          <div className="hf-alert hf-alert-danger mt-3" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="hf-alert hf-alert-success mt-3" role="status">
            {notice}
          </div>
        )}
        {!canRead && organization && (
          <div className="hf-alert hf-alert-info mt-3" role="status">
            Customer directory access is limited to Owner, Admin, and Viewer roles. Supervisor and
            Agent access will be scoped to assigned resources when assignment models are available.
          </div>
        )}
        {canRead && (
          <section className="grid grid-cols-12 gap-3 mt-1">
            <div className="col-span-12 xl:col-span-5">
              <section className="panel p-3 lg:p-4" aria-labelledby="directory-title">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <h2 className="text-xl font-semibold tracking-tight mb-0" id="directory-title">
                    Customer directory
                  </h2>
                  {canCreate && (
                    <button
                      className="hf-button primary-button"
                      onClick={() => {
                        setSelected(null);
                        setEditing(true);
                      }}
                      type="button"
                    >
                      Add customer
                    </button>
                  )}
                </div>
                <form
                  className="grid grid-cols-12 gap-2 mt-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void loadCustomers(true, null, true);
                  }}
                >
                  <label className="col-span-12 sr-only" htmlFor="customer-search">
                    Search customers
                  </label>
                  <div className="col-span-12">
                    <input
                      className="hf-input"
                      id="customer-search"
                      maxLength={120}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Search name, company, email or phone"
                      value={query}
                    />
                  </div>
                  <label className="md:col-span-4">
                    <span className="sr-only">Contact type filter</span>
                    <select
                      aria-label="Contact type filter"
                      className="hf-select"
                      onChange={(event) => setContactKind(event.target.value)}
                      value={contactKind}
                    >
                      <option value="">Any contact type</option>
                      <option value="EMAIL">Email</option>
                      <option value="PHONE">Phone</option>
                    </select>
                  </label>
                  <div className="md:col-span-5">
                    <label className="sr-only" htmlFor="contact-filter">
                      Contact contains
                    </label>
                    <input
                      className="hf-input"
                      id="contact-filter"
                      maxLength={320}
                      onChange={(event) => setContactValue(event.target.value)}
                      placeholder="Filter by contact value"
                      value={contactValue}
                    />
                  </div>
                  <div className="md:col-span-3">
                    <button
                      className="hf-button hf-button-outline-primary w-full"
                      disabled={loading}
                      type="submit"
                    >
                      Search
                    </button>
                  </div>
                </form>
                {loading ? (
                  <p className="mt-3" role="status">
                    Loading customers…
                  </p>
                ) : customers.length === 0 ? (
                  <p className="mt-3 text-secondary">
                    No customers match this search. Add a customer to start a profile.
                  </p>
                ) : (
                  <ul className="hf-list-flush mt-3">
                    {customers.map((customer) => (
                      <li key={customer.id} className="hf-list-item px-0">
                        <button
                          className={`hf-button text-left w-full ${selected?.id === customer.id ? 'bg-slate-50' : ''}`}
                          onClick={() => void selectCustomer(customer)}
                          type="button"
                        >
                          <span className="block font-semibold">{customer.name}</span>
                          <span className="text-sm text-secondary">
                            {customer.company ||
                              customer.contacts[0]?.value ||
                              'No company or contact'}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {nextCursor && (
                  <button
                    className="hf-button hf-button-outline-secondary mt-3"
                    disabled={loading}
                    onClick={() => {
                      void loadCustomers(false, nextCursor);
                    }}
                    type="button"
                  >
                    Load more
                  </button>
                )}
              </section>
            </div>
            <div className="col-span-12 xl:col-span-7">
              <section className="panel p-3 lg:p-4" aria-labelledby="detail-title">
                <h2 className="text-xl font-semibold tracking-tight" id="detail-title">
                  {editing
                    ? selected
                      ? 'Edit customer'
                      : 'New customer'
                    : (selected?.name ?? 'Customer profile')}
                </h2>
                {editing && (
                  <form
                    className="grid grid-cols-12 gap-3"
                    onSubmit={(event) => void saveCustomer(event)}
                  >
                    <label className="md:col-span-6 hf-label">
                      Full name
                      <input
                        className="hf-input mt-1"
                        maxLength={120}
                        minLength={1}
                        name="name"
                        required
                        defaultValue={selected?.name ?? ''}
                      />
                    </label>
                    <label className="md:col-span-6 hf-label">
                      Company
                      <input
                        className="hf-input mt-1"
                        maxLength={160}
                        name="company"
                        defaultValue={selected?.company ?? ''}
                      />
                    </label>
                    <label className="md:col-span-6 hf-label">
                      Email addresses
                      <input
                        className="hf-input mt-1"
                        name="email"
                        placeholder="Separate multiple with commas"
                        defaultValue={
                          selected?.contacts
                            .filter((item) => item.kind === 'EMAIL')
                            .map((item) => item.value)
                            .join(', ') ?? ''
                        }
                      />
                    </label>
                    <label className="md:col-span-6 hf-label">
                      Phone numbers
                      <input
                        className="hf-input mt-1"
                        name="phone"
                        placeholder="Separate multiple with commas"
                        defaultValue={
                          selected?.contacts
                            .filter((item) => item.kind === 'PHONE')
                            .map((item) => item.value)
                            .join(', ') ?? ''
                        }
                      />
                    </label>
                    <label className="col-span-12 hf-label">
                      Tags
                      <input
                        className="hf-input mt-1"
                        name="tags"
                        placeholder="Separate tags with commas"
                        defaultValue={selected?.tags.join(', ') ?? ''}
                      />
                    </label>
                    <label className="col-span-12 hf-label">
                      Internal notes
                      <textarea
                        className="hf-input mt-1"
                        maxLength={4000}
                        name="notes"
                        rows={4}
                        defaultValue={selected?.notes ?? ''}
                      />
                    </label>
                    <div className="col-span-12 flex gap-2">
                      <button className="hf-button primary-button" disabled={busy} type="submit">
                        {busy ? 'Saving…' : 'Save customer'}
                      </button>
                      <button
                        className="hf-button hf-button-outline-secondary"
                        onClick={() => setEditing(false)}
                        type="button"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
                {!editing && !selected && (
                  <p className="text-secondary">
                    Select a customer to view contact information and support history, or create a
                    new profile.
                  </p>
                )}
                {!editing && selected && (
                  <>
                    <p className="text-secondary">
                      {selected.company || 'No company'} · Updated{' '}
                      {new Date(selected.updatedAt).toLocaleString()}
                    </p>
                    <h3 className="text-base font-semibold tracking-tight mt-4">
                      Contact information
                    </h3>
                    {selected.contacts.length ? (
                      <ul>
                        {selected.contacts.map((contact) => (
                          <li key={contact.id ?? `${contact.kind}-${contact.value}`}>
                            {contact.kind === 'EMAIL' ? (
                              <a href={`mailto:${contact.value}`}>{contact.value}</a>
                            ) : (
                              <a href={`tel:${contact.value}`}>{contact.value}</a>
                            )}{' '}
                            {contact.isPrimary && (
                              <span className="hf-badge bg-slate-100 text-slate-700">Primary</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-secondary">No contact information has been added.</p>
                    )}
                    {selected.tags.length > 0 && (
                      <p>
                        {selected.tags.map((tag) => (
                          <span className="hf-badge bg-slate-100 text-slate-700 me-1" key={tag}>
                            {tag}
                          </span>
                        ))}
                      </p>
                    )}
                    <h3 className="text-base font-semibold tracking-tight mt-4">Internal notes</h3>
                    <p className="text-secondary">{selected.notes || 'No internal notes.'}</p>
                    <h3 className="text-base font-semibold tracking-tight mt-4">Support history</h3>
                    {events.length ? (
                      <ol className="hf-list-flush">
                        {events.map((item) => (
                          <li className="hf-list-item px-0" key={item.id}>
                            <span className="font-semibold">{item.summary}</span>
                            <span className="block text-sm text-secondary">
                              {new Date(item.occurredAt).toLocaleString()}
                            </span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="text-secondary">
                        No support history has been recorded yet. Conversation and ticket history
                        will appear here when those support records are available.
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 mt-4">
                      {canUpdate && (
                        <button
                          className="hf-button hf-button-outline-primary"
                          onClick={() => setEditing(true)}
                          type="button"
                        >
                          Edit profile
                        </button>
                      )}
                      {canDelete && (
                        <button
                          className="hf-button hf-button-outline-danger"
                          disabled={busy}
                          onClick={() => void deleteCustomer()}
                          type="button"
                        >
                          Delete customer
                        </button>
                      )}
                    </div>
                  </>
                )}
              </section>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function CustomerSelfPage({ organizations }: { organizations: Organization[] }) {
  const customerOrganizations = organizations.filter((item) => item.role === 'CUSTOMER');
  const [organizationId, setOrganizationId] = useState(customerOrganizations[0]?.id ?? '');
  const activeOrganization = customerOrganizations.find((item) => item.id === organizationId);
  const [profile, setProfile] = useState<Customer | null>(null);
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [tickets, setTickets] = useState<PortalTicket[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<PortalTicket | null>(null);
  const [liveConnection, setLiveConnection] = useState<{
    ticketId: string;
    status: 'connected' | 'disconnected';
  } | null>(null);
  const [coBrowsingRequests, setCoBrowsingRequests] = useState<CoBrowsingConsent[]>([]);
  const [coBrowsingForTicketId, setCoBrowsingForTicketId] = useState('');
  const [suggestionQuery, setSuggestionQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PublicKnowledgeSuggestion[]>([]);
  const [suggestionsFor, setSuggestionsFor] = useState('');
  const [suggestionsOrganizationId, setSuggestionsOrganizationId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    if (!organizationId) return;
    setLoading(true);
    try {
      const result = await request<{ customer: Customer }>(
        `/api/v1/organizations/${organizationId}/customers/me`,
      );
      setProfile(result.customer);
      const events = await request<{ events: HistoryEvent[] }>(
        `/api/v1/organizations/${organizationId}/customers/me/history`,
      );
      setHistory(events.events);
      const ticketResult = await request<{ tickets: PortalTicket[] }>(
        `/api/v1/organizations/${organizationId}/customers/me/tickets`,
      );
      setTickets(ticketResult.tickets);
      setSelectedTicket((current) =>
        current ? (ticketResult.tickets.find((item) => item.id === current.id) ?? null) : null,
      );
      setError('');
    } catch (cause) {
      setProfile(null);
      setHistory([]);
      setError(cause instanceof Error ? cause.message : 'Could not load your profile.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
    // Organization selection is the input to this customer-scoped request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationId]);

  const selectedTicketId = selectedTicket?.id;
  const liveStatus = !selectedTicketId
    ? 'disconnected'
    : liveConnection?.ticketId === selectedTicketId
      ? liveConnection.status
      : 'connecting';
  useEffect(() => {
    if (!organizationId || !selectedTicketId) return;
    let activeEffect = true;
    const socket = io(api, { withCredentials: true, transports: ['websocket'] });
    socket.on('connect', () => {
      if (activeEffect) setLiveConnection({ ticketId: selectedTicketId, status: 'connected' });
      socket.emit(
        'ticket:join',
        { organizationId, ticketId: selectedTicketId },
        (result: { ok: boolean }) => {
          if (!result.ok) socket.disconnect();
        },
      );
    });
    socket.on('disconnect', () => {
      if (activeEffect) setLiveConnection({ ticketId: selectedTicketId, status: 'disconnected' });
    });
    socket.on('connect_error', () => {
      if (activeEffect) setLiveConnection({ ticketId: selectedTicketId, status: 'disconnected' });
    });
    socket.on(
      'ticket:reply-created',
      (event: { organizationId: string; ticketId: string; visibility: string }) => {
        if (
          !activeEffect ||
          event.organizationId !== organizationId ||
          event.ticketId !== selectedTicketId ||
          event.visibility !== 'PUBLIC'
        )
          return;
        void request<{ ticket: PortalTicket }>(
          `/api/v1/organizations/${organizationId}/customers/me/tickets/${selectedTicketId}`,
        )
          .then(({ ticket }) => {
            if (activeEffect) setSelectedTicket(ticket);
          })
          .catch(() => undefined);
      },
    );
    return () => {
      activeEffect = false;
      socket.disconnect();
    };
  }, [organizationId, selectedTicketId]);

  useEffect(() => {
    if (!organizationId || !selectedTicketId) return;
    let active = true;
    void request<{ requests: CoBrowsingConsent[] }>(
      `/api/v1/organizations/${organizationId}/tickets/${selectedTicketId}/cobrowsing/customer-requests`,
    )
      .then((result) => {
        if (active) {
          setCoBrowsingRequests(result.requests);
          setCoBrowsingForTicketId(selectedTicketId);
        }
      })
      .catch(() => {
        if (active) {
          setCoBrowsingRequests([]);
          setCoBrowsingForTicketId(selectedTicketId);
        }
      });
    return () => {
      active = false;
    };
  }, [organizationId, selectedTicketId]);

  async function respondToCoBrowsing(requestId: string, action: 'consent' | 'withdraw') {
    if (!selectedTicket) return;
    setBusy(true);
    setError('');
    try {
      await request(
        `/api/v1/organizations/${organizationId}/tickets/${selectedTicket.id}/cobrowsing/requests/${requestId}/${action}`,
        { method: 'POST' },
      );
      setNotice(
        action === 'consent'
          ? 'Consent recorded. Live capture is currently disabled.'
          : 'Consent withdrawn.',
      );
      const result = await request<{ requests: CoBrowsingConsent[] }>(
        `/api/v1/organizations/${organizationId}/tickets/${selectedTicket.id}/cobrowsing/customer-requests`,
      );
      setCoBrowsingRequests(result.requests);
      setCoBrowsingForTicketId(selectedTicket.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update co-browsing consent.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!activeOrganization || suggestionQuery.trim().length < 3) {
      return;
    }
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q: suggestionQuery.trim(), limit: '5' });
      void fetch(
        `${api}/api/v1/public/organizations/${activeOrganization.slug}/knowledge/articles?${params}`,
      )
        .then(async (response) => {
          const result = (await response.json()) as { articles?: PublicKnowledgeSuggestion[] };
          if (!response.ok) throw new Error('Could not load article suggestions.');
          setSuggestions(result.articles ?? []);
          setSuggestionsFor(suggestionQuery.trim());
          setSuggestionsOrganizationId(activeOrganization.id);
        })
        .catch(() => setSuggestions([]));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [activeOrganization, suggestionQuery]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const contacts = [
      ...String(data.get('email') ?? '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
        .map((value) => ({ kind: 'EMAIL', value })),
      ...String(data.get('phone') ?? '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
        .map((value) => ({ kind: 'PHONE', value })),
    ];
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request<{ customer: Customer }>(
        `/api/v1/organizations/${organizationId}/customers/me`,
        {
          method: profile ? 'PATCH' : 'POST',
          body: JSON.stringify({
            name: String(data.get('name') ?? '').trim(),
            company: String(data.get('company') ?? '').trim() || null,
            contacts,
          }),
        },
      );
      setProfile(result.customer);
      setEditing(false);
      setNotice('Your profile was saved.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save your profile.');
    } finally {
      setBusy(false);
    }
  }

  async function submitTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request<{ ticket: PortalTicket }>(
        `/api/v1/organizations/${organizationId}/customers/me/tickets`,
        {
          method: 'POST',
          body: JSON.stringify({ title: data.get('title'), description: data.get('description') }),
        },
      );
      setNotice('Your support request was submitted.');
      setSelectedTicket(result.ticket);
      form.reset();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not submit your support request.');
    } finally {
      setBusy(false);
    }
  }

  async function replyToTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTicket) return;
    const form = event.currentTarget;
    const data = new FormData(event.currentTarget);
    const files = data
      .getAll('attachments')
      .filter((value): value is File => value instanceof File && value.size > 0);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request<{ ticket: PortalTicket }>(
        `/api/v1/organizations/${organizationId}/customers/me/tickets/${selectedTicket.id}/replies`,
        {
          method: 'POST',
          body: JSON.stringify({ body: data.get('body') }),
        },
      );
      const createdReply = result.ticket.replies.at(-1);
      if (files.length && !createdReply)
        throw new Error('Reply was saved, but its attachment target could not be loaded.');
      for (const file of files) {
        await uploadTicketAttachment(
          `/api/v1/organizations/${organizationId}/customers/me/tickets/${selectedTicket.id}/replies/${createdReply!.id}/attachments`,
          file,
        );
      }
      const refreshed = files.length
        ? await request<{ ticket: PortalTicket }>(
            `/api/v1/organizations/${organizationId}/customers/me/tickets/${selectedTicket.id}`,
          )
        : result;
      setSelectedTicket(refreshed.ticket);
      setNotice(
        `Reply sent.${files.length ? ` ${files.length} attachment(s) scanned and added.` : ''}`,
      );
      form.reset();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not send your reply.');
    } finally {
      setBusy(false);
    }
  }

  async function submitSatisfaction(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTicket) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const result = await request<{
        satisfaction: NonNullable<PortalTicket['satisfaction']>;
      }>(
        `/api/v1/organizations/${organizationId}/customers/me/tickets/${selectedTicket.id}/satisfaction`,
        {
          method: 'POST',
          body: JSON.stringify({ score: Number(data.get('score')), comment: data.get('comment') }),
        },
      );
      const updated = { ...selectedTicket, satisfaction: result.satisfaction };
      setSelectedTicket(updated);
      setTickets((current) =>
        current.map((ticket) => (ticket.id === updated.id ? updated : ticket)),
      );
      setNotice('Thank you for rating your support experience.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not submit feedback.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="container py-4 py-lg-5" aria-busy={loading}>
      <header className="topbar flex flex-wrap justify-between items-center gap-3 rounded-2xl p-3 lg:p-4">
        <div>
          <p className="eyebrow mb-1">Customer portal</p>
          <h1 className="page-title mb-0">Your profile and support history</h1>
        </div>
        {customerOrganizations.length > 1 && (
          <label className="hf-label mb-0">
            Organization
            <select
              className="hf-select mt-1"
              onChange={(event) => setOrganizationId(event.target.value)}
              value={organizationId}
            >
              {customerOrganizations.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {activeOrganization && (
          <Link
            className="hf-button hf-button-outline-primary"
            href={`/help/${activeOrganization.slug}`}
          >
            Browse help center
          </Link>
        )}
        <Link className="hf-button hf-button-outline-secondary" href="/workspace">
          Workspace
        </Link>
      </header>
      {error && !profile && !loading && (
        <div className="hf-alert hf-alert-info mt-3" role="status">
          {error.includes('not been created')
            ? 'Your profile has not been set up yet. Add your contact details to begin.'
            : error}
        </div>
      )}
      {error && profile && (
        <div className="hf-alert hf-alert-danger mt-3" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="hf-alert hf-alert-success mt-3" role="status">
          {notice}
        </div>
      )}
      <section className="panel mx-auto mt-4 p-3 lg:p-4" style={{ maxWidth: 760 }}>
        {loading ? (
          <p role="status">Loading your profile…</p>
        ) : editing || !profile ? (
          <form className="grid grid-cols-12 gap-3" onSubmit={(event) => void save(event)}>
            <h2 className="text-xl font-semibold tracking-tight">
              {profile ? 'Edit your profile' : 'Set up your profile'}
            </h2>
            <label className="md:col-span-6 hf-label">
              Name
              <input
                className="hf-input mt-1"
                maxLength={120}
                name="name"
                required
                defaultValue={profile?.name ?? ''}
              />
            </label>
            <label className="md:col-span-6 hf-label">
              Company
              <input
                className="hf-input mt-1"
                maxLength={160}
                name="company"
                defaultValue={profile?.company ?? ''}
              />
            </label>
            <label className="md:col-span-6 hf-label">
              Email addresses
              <input
                className="hf-input mt-1"
                name="email"
                defaultValue={
                  profile?.contacts
                    .filter((item) => item.kind === 'EMAIL')
                    .map((item) => item.value)
                    .join(', ') ?? ''
                }
              />
            </label>
            <label className="md:col-span-6 hf-label">
              Phone numbers
              <input
                className="hf-input mt-1"
                name="phone"
                defaultValue={
                  profile?.contacts
                    .filter((item) => item.kind === 'PHONE')
                    .map((item) => item.value)
                    .join(', ') ?? ''
                }
              />
            </label>
            <div className="col-span-12 flex gap-2">
              <button className="hf-button primary-button" disabled={busy} type="submit">
                {busy ? 'Saving…' : 'Save profile'}
              </button>
              {profile && (
                <button
                  className="hf-button hf-button-outline-secondary"
                  onClick={() => setEditing(false)}
                  type="button"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        ) : (
          <>
            <div className="flex flex-wrap justify-between items-start gap-2">
              <div>
                <h2 className="text-xl font-semibold tracking-tight">{profile.name}</h2>
                <p className="text-secondary">{profile.company || 'No company added'}</p>
              </div>
              <button
                className="hf-button hf-button-outline-primary"
                onClick={() => setEditing(true)}
                type="button"
              >
                Edit profile
              </button>
            </div>
            <h3 className="text-base font-semibold tracking-tight">Contact information</h3>
            {profile.contacts.length ? (
              <ul>
                {profile.contacts.map((contact) => (
                  <li key={contact.id ?? `${contact.kind}-${contact.value}`}>{contact.value}</li>
                ))}
              </ul>
            ) : (
              <p className="text-secondary">No contact details added.</p>
            )}
            <h3 className="text-base font-semibold tracking-tight mt-4">Support history</h3>
            {history.length ? (
              <ol className="hf-list-flush">
                {history.map((event) => (
                  <li className="hf-list-item px-0" key={event.id}>
                    {event.summary}
                    <span className="block text-sm text-secondary">
                      {new Date(event.occurredAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-secondary">There is no support history to show yet.</p>
            )}
          </>
        )}
      </section>
      {profile && !loading && (
        <section
          className="panel mx-auto mt-4 p-3 lg:p-4"
          style={{ maxWidth: 760 }}
          aria-labelledby="my-tickets-heading"
        >
          <h2 className="text-xl font-semibold tracking-tight" id="my-tickets-heading">
            Your support requests
          </h2>
          <form className="grid grid-cols-12 gap-2" onSubmit={(event) => void submitTicket(event)}>
            <label className="col-span-12 hf-label">
              Subject
              <input
                className="hf-input mt-1"
                maxLength={180}
                minLength={3}
                name="title"
                onChange={(event) => setSuggestionQuery(event.target.value)}
                required
              />
            </label>
            {suggestions.length > 0 &&
              suggestionQuery.trim().length >= 3 &&
              suggestionsFor === suggestionQuery.trim() &&
              suggestionsOrganizationId === activeOrganization?.id &&
              activeOrganization && (
                <div
                  className="col-span-12 rounded-xl bg-slate-50 p-3"
                  aria-label="Suggested help articles"
                >
                  <p className="text-sm font-semibold mb-2">These articles may help</p>
                  <ul className="list-none p-0 mb-0">
                    {suggestions.map((article) => (
                      <li key={article.id}>
                        <Link href={`/help/${activeOrganization.slug}/${article.slug}`}>
                          {article.title}
                        </Link>
                        <span className="block text-sm text-secondary">{article.summary}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            <label className="col-span-12 hf-label">
              How can we help?
              <textarea
                className="hf-input mt-1"
                maxLength={8000}
                minLength={5}
                name="description"
                required
                rows={3}
              />
            </label>
            <div className="col-span-12">
              <button className="hf-button primary-button" disabled={busy} type="submit">
                Submit support request
              </button>
            </div>
          </form>
          {tickets.length === 0 ? (
            <p className="mt-3 text-secondary">You have not submitted a support request yet.</p>
          ) : (
            <ul className="hf-list-flush mt-3">
              {tickets.map((ticket) => (
                <li className="hf-list-item px-0" key={ticket.id}>
                  <button
                    className="hf-button text-left w-full"
                    onClick={() => setSelectedTicket(ticket)}
                    type="button"
                  >
                    <strong>{ticket.title}</strong>
                    <span className="block text-sm text-secondary">
                      {ticket.status} · Updated {new Date(ticket.updatedAt).toLocaleString()}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selectedTicket && (
            <article className="border rounded-xl p-3 mt-3">
              <h3 className="text-lg font-semibold tracking-tight">{selectedTicket.title}</h3>
              <p className="text-sm text-secondary" aria-live="polite" role="status">
                {liveStatus === 'connected'
                  ? 'Live ticket updates connected.'
                  : liveStatus === 'connecting'
                    ? 'Connecting to live ticket updates…'
                    : 'Live ticket updates disconnected. Refresh your requests to see new replies.'}
              </p>
              <p className="text-secondary">{selectedTicket.status}</p>
              {selectedTicket.status === 'RESOLVED' &&
                (selectedTicket.satisfaction ? (
                  <p className="hf-alert hf-alert-success" role="status">
                    Your rating: {selectedTicket.satisfaction.score} out of 5. Thank you.
                  </p>
                ) : (
                  <form
                    className="border rounded-xl p-3 mb-3"
                    onSubmit={(event) => void submitSatisfaction(event)}
                  >
                    <h4 className="text-base font-semibold tracking-tight">
                      Rate this support experience
                    </h4>
                    <label className="hf-label">
                      Rating
                      <select className="hf-select" name="score" defaultValue="5">
                        {[5, 4, 3, 2, 1].map((score) => (
                          <option key={score} value={score}>
                            {score} out of 5
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="hf-label w-full">
                      Optional comment
                      <textarea className="hf-input" name="comment" maxLength={500} rows={2} />
                    </label>
                    <button
                      className="hf-button hf-button-outline-primary"
                      disabled={busy}
                      type="submit"
                    >
                      Submit rating
                    </button>
                  </form>
                ))}
              <div className="flex flex-col gap-3 gap-2">
                {selectedTicket.replies.map((reply) => (
                  <div className="rounded-xl bg-slate-50 p-3" key={reply.id}>
                    <p className="mb-1" style={{ whiteSpace: 'pre-wrap' }}>
                      {reply.body}
                    </p>
                    {reply.attachments?.map((attachment) => (
                      <button
                        className="hf-button hf-button-link hf-button-sm p-0 me-3"
                        key={attachment.id}
                        onClick={() =>
                          void downloadTicketAttachment(
                            `/api/v1/organizations/${organizationId}/customers/me/tickets/${selectedTicket.id}/attachments/${attachment.id}/download`,
                            attachment.fileName,
                          ).catch((cause: unknown) =>
                            setError(
                              cause instanceof Error
                                ? cause.message
                                : 'Could not download attachment.',
                            ),
                          )
                        }
                        type="button"
                      >
                        {attachment.fileName} ({Math.ceil(attachment.byteSize / 1024)} KB)
                      </button>
                    ))}
                    <time className="text-sm text-secondary">
                      {new Date(reply.createdAt).toLocaleString()}
                    </time>
                  </div>
                ))}
              </div>
              {coBrowsingForTicketId === selectedTicket.id &&
                coBrowsingRequests
                  .filter((item) => ['REQUESTED', 'CONSENTED'].includes(item.status))
                  .map((item) => (
                    <section
                      className="hf-alert hf-alert-info mt-3"
                      aria-label="Co-browsing consent request"
                      key={item.id}
                    >
                      <strong>Agent requested guided browser help</strong>
                      <p className="text-sm mb-2">
                        Consent only records your choice. HelpFlow has no live browser capture
                        enabled. You can withdraw consent at any time.
                      </p>
                      {item.status === 'REQUESTED' && (
                        <button
                          className="hf-button hf-button-primary hf-button-sm"
                          disabled={busy || new Date(item.expiresAt) <= new Date()}
                          onClick={() => void respondToCoBrowsing(item.id, 'consent')}
                          type="button"
                        >
                          Consent to guided help
                        </button>
                      )}
                      {item.status === 'CONSENTED' && (
                        <button
                          className="hf-button hf-button-outline-danger hf-button-sm"
                          disabled={busy}
                          onClick={() => void respondToCoBrowsing(item.id, 'withdraw')}
                          type="button"
                        >
                          Withdraw consent
                        </button>
                      )}
                    </section>
                  ))}
              <form className="mt-3" onSubmit={(event) => void replyToTicket(event)}>
                <label className="hf-label w-full">
                  Reply
                  <textarea
                    className="hf-input mt-1"
                    maxLength={8000}
                    minLength={1}
                    name="body"
                    required
                    rows={3}
                  />
                </label>
                <label className="hf-label w-full">
                  Attach files (PDF, PNG, JPG, JPEG, WEBP or TXT; up to 10 MiB each and 25 MiB total
                  per message)
                  <input
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,application/pdf,image/png,image/jpeg,image/webp,text/plain"
                    className="hf-input"
                    disabled={busy}
                    multiple
                    name="attachments"
                    type="file"
                  />
                </label>
                <button
                  className="hf-button hf-button-outline-primary"
                  disabled={busy}
                  type="submit"
                >
                  Send reply
                </button>
              </form>
            </article>
          )}
        </section>
      )}
    </main>
  );
}
