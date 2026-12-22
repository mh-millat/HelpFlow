'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { downloadTicketAttachment, uploadTicketAttachment } from './attachment-actions';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Role = 'OWNER' | 'ADMIN' | 'SUPERVISOR' | 'AGENT' | 'VIEWER' | 'CUSTOMER';
type Organization = { id: string; name: string; role: Role };
type Customer = { id: string; name: string; company: string | null };
type Member = { user: { id: string; name: string; email: string }; role: Role };
type Team = {
  id: string;
  name: string;
  members: { userId: string; membership: { user: { id: string; name: string } } }[];
};
type Tag = { id: string; name: string; color: string };
type SavedView = {
  id: string;
  name: string;
  filters: {
    status?: string;
    priority?: string;
    category?: string;
    assignedUserId?: string;
    tagId?: string;
  };
};
type CoBrowsingConsent = { id: string; status: string; requestedAt: string; expiresAt: string };
type Reply = {
  id: string;
  body: string;
  visibility: 'PUBLIC' | 'INTERNAL';
  createdAt: string;
  author?: { name: string } | null;
  attachments?: Array<{ id: string; fileName: string; mediaType: string; byteSize: number }>;
};
type Ticket = {
  id: string;
  title: string;
  description: string;
  status: 'OPEN' | 'PENDING' | 'RESOLVED';
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  category: 'BILLING' | 'TECHNICAL' | 'ACCOUNT' | 'FEATURE_REQUEST' | 'OTHER';
  updatedAt: string;
  customer: {
    id: string;
    name: string;
    company: string | null;
    contacts: Array<{ kind: string; value: string }>;
  };
  assignee: {
    userId: string;
    membership: { user: { id: string; name: string; email: string } };
  } | null;
  tags: Array<{ tag: Tag }>;
  replies: Reply[];
  events?: Array<{ id: string; type: string; summary: string; createdAt: string }>;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const data = (await response.json().catch(() => ({}))) as { message?: string | string[] };
  if (!response.ok)
    throw new Error(
      Array.isArray(data.message) ? data.message.join(', ') : (data.message ?? 'Request failed.'),
    );
  return data as T;
}

export function InboxPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selected, setSelected] = useState<Ticket | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [handoffTeamId, setHandoffTeamId] = useState('');
  const [handoffUserId, setHandoffUserId] = useState('');
  const [handoffReason, setHandoffReason] = useState('');
  const [tags, setTags] = useState<Tag[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [category, setCategory] = useState('');
  const [assignedUserId, setAssignedUserId] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [tagId, setTagId] = useState('');
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  const [selectedViewId, setSelectedViewId] = useState('');
  const [viewName, setViewName] = useState('');
  const [sortBy, setSortBy] = useState('updatedAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [liveConnection, setLiveConnection] = useState<{
    ticketId: string;
    status: 'connected' | 'disconnected';
  } | null>(null);
  const liveStatus = !selected?.id
    ? 'disconnected'
    : liveConnection?.ticketId === selected.id
      ? liveConnection.status
      : 'connecting';
  const [collisionHolder, setCollisionHolder] = useState('');
  const [coBrowsingRequests, setCoBrowsingRequests] = useState<CoBrowsingConsent[]>([]);
  const [coBrowsingForTicketId, setCoBrowsingForTicketId] = useState('');

  const active = organizations.find((item) => item.id === organizationId);
  const manager = active?.role === 'OWNER' || active?.role === 'ADMIN';
  const canCreate = manager;
  const canUpdate = manager || active?.role === 'SUPERVISOR' || active?.role === 'AGENT';
  const canAssign = manager || active?.role === 'SUPERVISOR';
  const canManageTags = manager;

  useEffect(() => {
    if (!organizationId || !selected || !active || active.role === 'VIEWER') {
      const timer = window.setTimeout(() => setTypingUsers([]), 0);
      return () => window.clearTimeout(timer);
    }
    let disposed = false;
    const refresh = () => {
      void request<string[]>(
        `/api/v1/organizations/${organizationId}/teams/tickets/${selected.id}/typing`,
      )
        .then((ids) => {
          if (!disposed) setTypingUsers(ids);
        })
        .catch(() => undefined);
    };
    refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [active, organizationId, selected]);

  const selectedTicketId = selected?.id;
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
    socket.on('ticket:reply-created', (event: { organizationId: string; ticketId: string }) => {
      if (
        !activeEffect ||
        event.organizationId !== organizationId ||
        event.ticketId !== selectedTicketId
      )
        return;
      void request<{ ticket: Ticket }>(
        `/api/v1/organizations/${organizationId}/tickets/${selectedTicketId}`,
      )
        .then(({ ticket }) => {
          if (activeEffect) setSelected(ticket);
        })
        .catch(() => undefined);
    });
    return () => {
      activeEffect = false;
      socket.disconnect();
    };
  }, [organizationId, selectedTicketId]);

  useEffect(() => {
    if (!organizationId || !selectedTicketId || !active) return;
    let activeEffect = true;
    void request<{ requests: CoBrowsingConsent[] }>(
      `/api/v1/organizations/${organizationId}/tickets/${selectedTicketId}/cobrowsing/requests`,
    )
      .then((result) => {
        if (activeEffect) {
          setCoBrowsingRequests(result.requests);
          setCoBrowsingForTicketId(selectedTicketId);
        }
      })
      .catch(() => {
        if (activeEffect) {
          setCoBrowsingRequests([]);
          setCoBrowsingForTicketId(selectedTicketId);
        }
      });
    return () => {
      activeEffect = false;
    };
  }, [active, organizationId, selectedTicketId]);

  async function setTyping(ticketId: string, typing: boolean) {
    try {
      await request(`/api/v1/organizations/${organizationId}/teams/tickets/${ticketId}/typing`, {
        method: 'POST',
        body: JSON.stringify({ typing }),
      });
    } catch {
      /* short-lived collaboration state may expire naturally */
    }
  }

  async function claimEdit(ticketId: string) {
    try {
      const result = await request<{ acquired: boolean; holder: string | null }>(
        `/api/v1/organizations/${organizationId}/teams/tickets/${ticketId}/collision-lock`,
        { method: 'POST' },
      );
      setCollisionHolder(result.acquired ? '' : (result.holder ?? 'another teammate'));
    } catch {
      setCollisionHolder('');
    }
  }

  async function releaseEdit(ticketId: string) {
    try {
      await request(
        `/api/v1/organizations/${organizationId}/teams/tickets/${ticketId}/collision-lock`,
        { method: 'DELETE' },
      );
    } catch {
      /* lock expires automatically */
    }
  }

  const loadOrganizations = useCallback(async () => {
    try {
      const result = await request<{ organizations: Organization[] }>('/api/v1/organizations');
      const staff = result.organizations.filter((item) => item.role !== 'CUSTOMER');
      setOrganizations(staff);
      setOrganizationId((old) => old || staff[0]?.id || '');
      if (!staff.length)
        setError(
          'The shared inbox is available to organization support staff. Customers can open their own requests from the Customers page.',
        );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load organizations.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTickets = useCallback(
    async (cursor?: string | null, append = false, clearSelection = true) => {
      if (!organizationId) return;
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ limit: '25', sortBy, sortOrder });
        if (query.trim()) params.set('q', query.trim());
        if (status) params.set('status', status);
        if (priority) params.set('priority', priority);
        if (category) params.set('category', category);
        if (assignedUserId) params.set('assignedUserId', assignedUserId);
        if (tagId) params.set('tagId', tagId);
        if (cursor) params.set('cursor', cursor);
        const result = await request<{ tickets: Ticket[]; nextCursor: string | null }>(
          `/api/v1/organizations/${organizationId}/tickets?${params}`,
        );
        setTickets((current) => (append ? [...current, ...result.tickets] : result.tickets));
        setNextCursor(result.nextCursor);
        if (!append && clearSelection) setSelected(null);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not load inbox.');
      } finally {
        setLoading(false);
      }
    },
    [assignedUserId, category, organizationId, priority, query, sortBy, sortOrder, status, tagId],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void loadOrganizations(), 0);
    return () => window.clearTimeout(timer);
  }, [loadOrganizations]);
  useEffect(() => {
    const timer = window.setTimeout(() => void loadTickets(), 0);
    return () => window.clearTimeout(timer);
  }, [loadTickets]);
  useEffect(() => {
    if (!organizationId) return;
    let current = true;
    void request<{ views: SavedView[] }>(`/api/v1/organizations/${organizationId}/inbox-views`)
      .then(({ views }) => {
        if (current) setSavedViews(views);
      })
      .catch(() => {
        if (current) setSavedViews([]);
      });
    return () => {
      current = false;
    };
  }, [organizationId]);

  async function saveCurrentView() {
    const name = viewName.trim();
    if (!organizationId || !name) return;
    try {
      const result = await request<{ view: SavedView }>(
        `/api/v1/organizations/${organizationId}/inbox-views`,
        {
          method: 'POST',
          body: JSON.stringify({
            name,
            status: status || undefined,
            priority: priority || undefined,
            category: category || undefined,
            assignedUserId: assignedUserId || undefined,
            tagId: tagId || undefined,
          }),
        },
      );
      setSavedViews((current) =>
        [
          ...current.filter((item) => item.id !== result.view.id && item.name !== result.view.name),
          result.view,
        ].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setViewName('');
      setNotice('Shared inbox view saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save inbox view.');
    }
  }
  useEffect(() => {
    if (!organizationId) return;
    const timer = window.setTimeout(() => {
      void request<{ tags: Tag[] }>(`/api/v1/organizations/${organizationId}/tickets/tags`)
        .then((result) => setTags(result.tags))
        .catch((cause: unknown) =>
          setError(cause instanceof Error ? cause.message : 'Could not load tags.'),
        );
      if (
        active?.role === 'OWNER' ||
        active?.role === 'ADMIN' ||
        active?.role === 'SUPERVISOR' ||
        active?.role === 'VIEWER'
      ) {
        void request<{ customers: Customer[] }>(
          `/api/v1/organizations/${organizationId}/customers?limit=100`,
        )
          .then((result) => setCustomers(result.customers))
          .catch(() => setCustomers([]));
        void request<{ members: Member[] }>(`/api/v1/organizations/${organizationId}/members`)
          .then((result) => setMembers(result.members))
          .catch(() => setMembers([]));
      } else {
        setCustomers([]);
        setMembers([]);
      }
      if (active?.role && active.role !== 'CUSTOMER') {
        void request<Team[]>(`/api/v1/organizations/${organizationId}/teams`)
          .then((result) => setTeams(result))
          .catch(() => setTeams([]));
      } else {
        setTeams([]);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [active?.role, organizationId]);

  async function selectTicket(ticketId: string) {
    if (!active) return;
    try {
      const result = await request<{ ticket: Ticket }>(
        `/api/v1/organizations/${organizationId}/tickets/${ticketId}`,
      );
      setSelected(result.ticket);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load ticket details.');
    }
  }

  async function requestCoBrowsing() {
    if (!selected) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(
        `/api/v1/organizations/${organizationId}/tickets/${selected.id}/cobrowsing/requests`,
        { method: 'POST' },
      );
      setNotice(
        'Customer consent requested. Live capture is disabled pending transport and privacy review.',
      );
      const result = await request<{ requests: CoBrowsingConsent[] }>(
        `/api/v1/organizations/${organizationId}/tickets/${selected.id}/cobrowsing/requests`,
      );
      setCoBrowsingRequests(result.requests);
      setCoBrowsingForTicketId(selected.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not request customer consent.');
    } finally {
      setBusy(false);
    }
  }

  async function closeCoBrowsing(requestId: string) {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      await request(
        `/api/v1/organizations/${organizationId}/tickets/${selected.id}/cobrowsing/requests/${requestId}/close`,
        { method: 'POST' },
      );
      const result = await request<{ requests: CoBrowsingConsent[] }>(
        `/api/v1/organizations/${organizationId}/tickets/${selected.id}/cobrowsing/requests`,
      );
      setCoBrowsingRequests(result.requests);
      setCoBrowsingForTicketId(selected.id);
      setNotice('Consent request closed.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not close the consent request.');
    } finally {
      setBusy(false);
    }
  }

  async function updateTicket(body: Record<string, unknown>, message: string) {
    if (!selected) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request<{ ticket: Ticket }>(
        `/api/v1/organizations/${organizationId}/tickets/${selected.id}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      );
      setSelected(result.ticket);
      setNotice(message);
      await loadTickets(undefined, false, false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update ticket.');
    } finally {
      setBusy(false);
    }
  }

  async function assignTicket(assignedUserId: string) {
    if (!selected) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request<{ ticket: Ticket }>(
        `/api/v1/organizations/${organizationId}/tickets/${selected.id}/assignment`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            assignedUserId: assignedUserId || null,
            ...(active?.role === 'SUPERVISOR' && assignedUserId ? { overrideReason } : {}),
          }),
        },
      );
      setSelected(result.ticket);
      setNotice('Assignment saved.');
      await loadTickets(undefined, false, false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not assign ticket.');
    } finally {
      setBusy(false);
    }
  }

  async function handoffTicket() {
    if (!selected || !handoffTeamId || !handoffUserId || !handoffReason) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request<{ ticket: Ticket }>(
        `/api/v1/organizations/${organizationId}/tickets/${selected.id}/handoff`,
        {
          method: 'POST',
          body: JSON.stringify({
            teamId: handoffTeamId,
            assignedUserId: handoffUserId,
            reason: handoffReason,
          }),
        },
      );
      setSelected(result.ticket);
      setNotice('Ticket handed off. The destination team and reason were recorded in its history.');
      await loadTickets(undefined, false, false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not hand off this ticket.');
    } finally {
      setBusy(false);
    }
  }

  async function addReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const form = event.currentTarget;
    const data = new FormData(event.currentTarget);
    const files = data
      .getAll('attachments')
      .filter((value): value is File => value instanceof File && value.size > 0);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request<{ ticket: Ticket }>(
        `/api/v1/organizations/${organizationId}/tickets/${selected.id}/replies`,
        {
          method: 'POST',
          body: JSON.stringify({
            body: String(data.get('body') ?? ''),
            visibility: data.get('visibility'),
            mentionUserIds: String(data.get('mentionUserIds') ?? '')
              .split(',')
              .map((value) => value.trim())
              .filter(Boolean),
          }),
        },
      );
      const createdReply = result.ticket.replies.at(-1);
      if (files.length && !createdReply)
        throw new Error('Reply was saved, but its attachment target could not be loaded.');
      for (const file of files) {
        await uploadTicketAttachment(
          `/api/v1/organizations/${organizationId}/tickets/${selected.id}/replies/${createdReply!.id}/attachments`,
          file,
        );
      }
      const refreshed = files.length
        ? await request<{ ticket: Ticket }>(
            `/api/v1/organizations/${organizationId}/tickets/${selected.id}`,
          )
        : result;
      setSelected(refreshed.ticket);
      setNotice(
        `${data.get('visibility') === 'INTERNAL' ? 'Internal note saved.' : 'Reply sent.'}${files.length ? ` ${files.length} attachment(s) scanned and added.` : ''}`,
      );
      form.reset();
      await loadTickets(undefined, false, false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add reply.');
    } finally {
      setBusy(false);
    }
  }

  async function createTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request<{ ticket: Ticket }>(
        `/api/v1/organizations/${organizationId}/tickets`,
        {
          method: 'POST',
          body: JSON.stringify({
            customerId: data.get('customerId'),
            title: data.get('title'),
            description: data.get('description'),
            priority: data.get('priority'),
            category: data.get('category'),
            assignedUserId: data.get('assignedUserId') || undefined,
          }),
        },
      );
      setShowCreate(false);
      setSelected(result.ticket);
      setNotice('Ticket created.');
      await loadTickets();
      setSelected(result.ticket);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create ticket.');
    } finally {
      setBusy(false);
    }
  }

  async function manageTag(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await request(`/api/v1/organizations/${organizationId}/tickets/tags`, {
        method: 'POST',
        body: JSON.stringify({ name: data.get('name'), color: data.get('color') }),
      });
      const result = await request<{ tags: Tag[] }>(
        `/api/v1/organizations/${organizationId}/tickets/tags`,
      );
      setTags(result.tags);
      setNotice('Tag created.');
      form.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create tag.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteTag(tagId: string) {
    if (!window.confirm('Delete this organization tag from the inbox?')) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(`/api/v1/organizations/${organizationId}/tickets/tags/${tagId}`, {
        method: 'DELETE',
      });
      setTags((current) => current.filter((tag) => tag.id !== tagId));
      if (selected) await selectTicket(selected.id);
      setNotice('Tag deleted.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete tag.');
    } finally {
      setBusy(false);
    }
  }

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
          <Link className="sidebar-link p-2" href="/customers">
            Customers
          </Link>
          <Link className="sidebar-link p-2" href="/knowledge">
            Knowledge base
          </Link>
          <Link className="sidebar-link p-2" href="/ai-assistant">
            Agent assist
          </Link>
          <Link className="sidebar-link p-2" href="/automation">
            Automation
          </Link>
          <Link className="sidebar-link p-2" href="/sla">
            Routing and SLA
          </Link>
          <Link className="sidebar-link p-2" href="/teams">
            Teams
          </Link>
          <span aria-current="page" className="sidebar-link active p-2">
            Shared inbox
          </span>
        </nav>
      </aside>
      <main className="main-content grow p-3 lg:p-4">
        <header className="topbar flex flex-wrap items-center justify-between gap-3 rounded-2xl px-3 px-lg-4 py-3">
          <div>
            <p className="eyebrow mb-1">Support operations</p>
            <h1 className="page-title mb-0">Shared inbox</h1>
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
          {canCreate && (
            <button
              className="hf-button primary-button"
              onClick={() => setShowCreate((value) => !value)}
              type="button"
            >
              {showCreate ? 'Close form' : 'Create ticket'}
            </button>
          )}
        </header>
        {error && (
          <div className="hf-alert-danger mt-3" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="hf-alert-success mt-3" role="status">
            {notice}
          </div>
        )}
        {showCreate && canCreate && (
          <form
            className="panel grid grid-cols-12 gap-3 mx-0 mt-3 p-3 lg:p-4"
            onSubmit={(event) => void createTicket(event)}
          >
            <h2 className="text-xl font-semibold tracking-tight">New ticket</h2>
            <label className="md:col-span-6 hf-label">
              Customer
              <select className="hf-select mt-1" name="customerId" required>
                <option value="">Choose a customer</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                    {customer.company ? ` · ${customer.company}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="md:col-span-6 hf-label">
              Assign to
              <select className="hf-select mt-1" name="assignedUserId">
                <option value="">Unassigned</option>
                {members
                  .filter((member) => member.role === 'AGENT' || member.role === 'SUPERVISOR')
                  .map((member) => (
                    <option key={member.user.id} value={member.user.id}>
                      {member.user.name} · {member.role}
                    </option>
                  ))}
              </select>
            </label>
            <label className="md:col-span-6 hf-label">
              Subject
              <input
                className="hf-input mt-1"
                maxLength={180}
                minLength={1}
                name="title"
                required
              />
            </label>
            <label className="md:col-span-3 hf-label">
              Priority
              <select className="hf-select mt-1" name="priority">
                <option>NORMAL</option>
                <option>LOW</option>
                <option>HIGH</option>
                <option>URGENT</option>
              </select>
            </label>
            <label className="md:col-span-3 hf-label">
              Category
              <select className="hf-select mt-1" name="category">
                <option>OTHER</option>
                <option>BILLING</option>
                <option>TECHNICAL</option>
                <option>ACCOUNT</option>
                <option>FEATURE_REQUEST</option>
              </select>
            </label>
            <label className="col-span-12 hf-label">
              Description
              <textarea
                className="hf-input mt-1"
                maxLength={8000}
                minLength={1}
                name="description"
                required
                rows={4}
              />
            </label>
            <div className="col-span-12">
              <button
                className="hf-button primary-button"
                disabled={busy || customers.length === 0}
                type="submit"
              >
                Create ticket
              </button>
              {customers.length === 0 && (
                <span className="text-sm text-secondary ms-2">
                  Add a customer profile before creating a ticket.
                </span>
              )}
            </div>
          </form>
        )}
        <section className="grid grid-cols-12 gap-3 mt-1">
          <div className="col-span-12 2xl:col-span-5">
            <section className="panel p-3 lg:p-4" aria-labelledby="ticket-list-heading">
              <div className="flex flex-wrap justify-between gap-2 items-center">
                <h2 className="text-xl font-semibold tracking-tight mb-0" id="ticket-list-heading">
                  Tickets
                </h2>
                <span className="hf-badge bg-slate-100 text-slate-700">{active?.role}</span>
              </div>
              <form
                className="grid grid-cols-12 gap-2 mt-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void loadTickets();
                }}
              >
                <label className="sr-only" htmlFor="ticket-search">
                  Search tickets
                </label>
                <div className="col-span-12">
                  <input
                    className="hf-input"
                    id="ticket-search"
                    maxLength={180}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search title, customer or description"
                    value={query}
                  />
                </div>
                <label className="col-span-6">
                  <span className="sr-only">Filter by status</span>
                  <select
                    aria-label="Filter by status"
                    className="hf-select"
                    onChange={(event) => setStatus(event.target.value)}
                    value={status}
                  >
                    <option value="">Any status</option>
                    <option>OPEN</option>
                    <option>PENDING</option>
                    <option>RESOLVED</option>
                  </select>
                </label>
                {(active?.role === 'OWNER' ||
                  active?.role === 'ADMIN' ||
                  active?.role === 'VIEWER') && (
                  <label className="col-span-6">
                    <span className="sr-only">Filter by assignee</span>
                    <select
                      aria-label="Filter by assignee"
                      className="hf-select"
                      onChange={(event) => setAssignedUserId(event.target.value)}
                      value={assignedUserId}
                    >
                      <option value="">Any assignee</option>
                      {members
                        .filter((member) => member.role === 'AGENT' || member.role === 'SUPERVISOR')
                        .map((member) => (
                          <option key={member.user.id} value={member.user.id}>
                            {member.user.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                <label className="col-span-6">
                  <span className="sr-only">Filter by priority</span>
                  <select
                    aria-label="Filter by priority"
                    className="hf-select"
                    onChange={(event) => setPriority(event.target.value)}
                    value={priority}
                  >
                    <option value="">Any priority</option>
                    <option>LOW</option>
                    <option>NORMAL</option>
                    <option>HIGH</option>
                    <option>URGENT</option>
                  </select>
                </label>
                <label className="col-span-6">
                  <span className="sr-only">Filter by category</span>
                  <select
                    aria-label="Filter by category"
                    className="hf-select"
                    onChange={(event) => setCategory(event.target.value)}
                    value={category}
                  >
                    <option value="">Any category</option>
                    <option>BILLING</option>
                    <option>TECHNICAL</option>
                    <option>ACCOUNT</option>
                    <option>FEATURE_REQUEST</option>
                    <option>OTHER</option>
                  </select>
                </label>
                <label className="col-span-6">
                  <span className="sr-only">Filter by tag</span>
                  <select
                    aria-label="Filter by tag"
                    className="hf-select"
                    onChange={(event) => setTagId(event.target.value)}
                    value={tagId}
                  >
                    <option value="">Any tag</option>
                    {tags.map((tag) => (
                      <option key={tag.id} value={tag.id}>
                        {tag.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="col-span-6">
                  <span className="sr-only">Sort tickets by</span>
                  <select
                    aria-label="Sort tickets by"
                    className="hf-select"
                    onChange={(event) => {
                      const [field, direction] = event.target.value.split(':');
                      setSortBy(field ?? 'updatedAt');
                      setSortOrder(direction ?? 'desc');
                    }}
                    value={`${sortBy}:${sortOrder}`}
                  >
                    <option value="updatedAt:desc">Recently updated</option>
                    <option value="createdAt:desc">Newest</option>
                    <option value="createdAt:asc">Oldest</option>
                    <option value="priority:desc">Priority</option>
                    <option value="status:asc">Status</option>
                  </select>
                </label>
                <button className="hf-button-outline-primary" disabled={loading} type="submit">
                  Apply filters
                </button>
                <div className="col-span-12 flex flex-wrap gap-2 items-center border-t pt-2">
                  <label className="sr-only" htmlFor="saved-inbox-view">
                    Shared saved view
                  </label>
                  <select
                    className="hf-select w-auto"
                    id="saved-inbox-view"
                    value={selectedViewId}
                    onChange={(event) => {
                      setSelectedViewId(event.target.value);
                      const view = savedViews.find((item) => item.id === event.target.value);
                      if (!view) return;
                      setStatus(view.filters.status ?? '');
                      setPriority(view.filters.priority ?? '');
                      setCategory(view.filters.category ?? '');
                      setAssignedUserId(view.filters.assignedUserId ?? '');
                      setTagId(view.filters.tagId ?? '');
                    }}
                  >
                    <option value="">Open shared view…</option>
                    {savedViews.map((view) => (
                      <option key={view.id} value={view.id}>
                        {view.name}
                      </option>
                    ))}
                  </select>
                  <label className="sr-only" htmlFor="saved-view-name">
                    Name this shared view
                  </label>
                  <input
                    className="hf-input w-auto"
                    id="saved-view-name"
                    maxLength={80}
                    onChange={(event) => setViewName(event.target.value)}
                    placeholder="Save current filters as…"
                    value={viewName}
                  />
                  <button
                    className="hf-button-outline-secondary"
                    disabled={!viewName.trim()}
                    onClick={() => void saveCurrentView()}
                    type="button"
                  >
                    Save shared view
                  </button>
                  {selectedViewId && (
                    <button
                      className="hf-button-outline-danger"
                      onClick={() => {
                        const viewId = selectedViewId;
                        void request(
                          `/api/v1/organizations/${organizationId}/inbox-views/${viewId}`,
                          { method: 'DELETE' },
                        )
                          .then(() => {
                            setSavedViews((current) =>
                              current.filter((view) => view.id !== viewId),
                            );
                            setSelectedViewId('');
                            setNotice('Shared inbox view deleted.');
                          })
                          .catch((cause: unknown) =>
                            setError(
                              cause instanceof Error
                                ? cause.message
                                : 'Could not delete inbox view.',
                            ),
                          );
                      }}
                      type="button"
                    >
                      Delete shared view
                    </button>
                  )}
                </div>
              </form>
              {loading ? (
                <p className="mt-3" role="status">
                  Loading tickets…
                </p>
              ) : tickets.length ? (
                <ul className="hf-list-flush mt-3">
                  {tickets.map((ticket) => (
                    <li className="hf-list-item px-0" key={ticket.id}>
                      <button
                        className={`hf-button text-left w-full ${selected?.id === ticket.id ? 'bg-light' : ''}`}
                        onClick={() => void selectTicket(ticket.id)}
                        type="button"
                      >
                        <span className="flex justify-between gap-2">
                          <strong>{ticket.title}</strong>
                          <span className="hf-badge bg-slate-100 text-slate-700">
                            {ticket.status}
                          </span>
                        </span>
                        <span className="block text-sm text-secondary">
                          {ticket.customer.name} · {ticket.priority} · {ticket.category}
                        </span>
                        <span className="block text-sm text-secondary">
                          {ticket.assignee?.membership.user.name ?? 'Unassigned'} ·{' '}
                          {new Date(ticket.updatedAt).toLocaleString()}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-secondary">No tickets match these filters.</p>
              )}
              {nextCursor && (
                <button
                  className="hf-button-outline-secondary mt-3"
                  disabled={loading}
                  onClick={() => void loadTickets(nextCursor, true)}
                  type="button"
                >
                  Load more
                </button>
              )}
            </section>
          </div>
          <div className="col-span-12 2xl:col-span-7">
            <section className="panel p-3 lg:p-4" aria-labelledby="ticket-detail-heading">
              <h2 className="text-xl font-semibold tracking-tight" id="ticket-detail-heading">
                {selected?.title ?? 'Ticket details'}
              </h2>
              {selected && (
                <p className="text-sm text-secondary" aria-live="polite" role="status">
                  {liveStatus === 'connected'
                    ? 'Live ticket updates connected.'
                    : liveStatus === 'connecting'
                      ? 'Connecting to live ticket updates…'
                      : 'Live ticket updates disconnected. Use refresh to see new replies.'}
                </p>
              )}
              {!selected ? (
                <p className="text-secondary">
                  Select a ticket to view its customer context, history, replies, and available
                  actions.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-12 gap-3">
                    <div className="md:col-span-7">
                      <p className="mb-1">
                        <strong>Customer:</strong> {selected.customer.name}
                        {selected.customer.company ? ` · ${selected.customer.company}` : ''}
                      </p>
                      <p className="mb-1">
                        <strong>Status:</strong> {selected.status} · <strong>Priority:</strong>{' '}
                        {selected.priority}
                      </p>
                      <p className="mb-1">
                        <strong>Category:</strong> {selected.category} · <strong>Assignee:</strong>{' '}
                        {selected.assignee?.membership.user.name ?? 'Unassigned'}
                      </p>
                      <p className="mb-1">
                        <strong>Contact:</strong>{' '}
                        {selected.customer.contacts.map((contact) => contact.value).join(' · ') ||
                          'No contact details'}
                      </p>
                      {selected.tags.map(({ tag }) => (
                        <span
                          className="hf-badge me-1"
                          key={tag.id}
                          style={{ backgroundColor: tag.color }}
                        >
                          {tag.name}
                        </span>
                      ))}
                    </div>
                    {canUpdate && (
                      <div className="md:col-span-5">
                        <label className="hf-label">
                          Status
                          <select
                            className="hf-select"
                            disabled={busy}
                            onChange={(event) =>
                              void updateTicket(
                                { status: event.target.value },
                                'Ticket status updated.',
                              )
                            }
                            value={selected.status}
                          >
                            <option>OPEN</option>
                            <option>PENDING</option>
                            <option>RESOLVED</option>
                          </select>
                        </label>
                        <label className="hf-label">
                          Priority
                          <select
                            className="hf-select"
                            disabled={busy}
                            onChange={(event) =>
                              void updateTicket(
                                { priority: event.target.value },
                                'Ticket priority updated.',
                              )
                            }
                            value={selected.priority}
                          >
                            <option>LOW</option>
                            <option>NORMAL</option>
                            <option>HIGH</option>
                            <option>URGENT</option>
                          </select>
                        </label>
                        <label className="hf-label">
                          Category
                          <select
                            className="hf-select"
                            disabled={busy}
                            onChange={(event) =>
                              void updateTicket(
                                { category: event.target.value },
                                'Ticket category updated.',
                              )
                            }
                            value={selected.category}
                          >
                            <option>BILLING</option>
                            <option>TECHNICAL</option>
                            <option>ACCOUNT</option>
                            <option>FEATURE_REQUEST</option>
                            <option>OTHER</option>
                          </select>
                        </label>
                      </div>
                    )}
                    {canAssign && (
                      <>
                        <label className="md:col-span-6 hf-label">
                          Assignment
                          <select
                            className="hf-select"
                            disabled={busy}
                            onChange={(event) => void assignTicket(event.target.value)}
                            value={selected.assignee?.userId ?? ''}
                          >
                            <option value="">Unassigned</option>
                            {members
                              .filter(
                                (member) => member.role === 'AGENT' || member.role === 'SUPERVISOR',
                              )
                              .map((member) => (
                                <option key={member.user.id} value={member.user.id}>
                                  {member.user.name} · {member.role}
                                </option>
                              ))}
                          </select>
                        </label>
                        {active?.role === 'SUPERVISOR' && (
                          <label className="md:col-span-6 hf-label">
                            Supervisor override reason
                            <select
                              aria-label="Supervisor override reason"
                              className="hf-select"
                              onChange={(event) => setOverrideReason(event.target.value)}
                              value={overrideReason}
                            >
                              <option value="">Choose a reason before assigning</option>
                              <option value="CUSTOMER_EXPERTISE">Customer expertise</option>
                              <option value="CONTINUITY">Continuity</option>
                              <option value="URGENT_PRIORITY">Urgent priority</option>
                              <option value="WORKLOAD_BALANCE">Workload balance</option>
                              <option value="OTHER">Other</option>
                            </select>
                          </label>
                        )}
                      </>
                    )}
                    {(active?.role === 'AGENT' || active?.role === 'SUPERVISOR') && (
                      <fieldset className="col-span-12 border rounded p-3">
                        <legend className="float-none w-auto text-base px-2">Team handoff</legend>
                        <div className="grid grid-cols-12 gap-2 items-end">
                          <label className="md:col-span-4 hf-label">
                            Destination team
                            <select
                              className="hf-select"
                              value={handoffTeamId}
                              onChange={(event) => {
                                setHandoffTeamId(event.target.value);
                                setHandoffUserId('');
                              }}
                            >
                              <option value="">Choose a team</option>
                              {teams.map((team) => (
                                <option key={team.id} value={team.id}>
                                  {team.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="md:col-span-4 hf-label">
                            Team member
                            <select
                              className="hf-select"
                              value={handoffUserId}
                              onChange={(event) => setHandoffUserId(event.target.value)}
                            >
                              <option value="">Choose an Agent or Supervisor</option>
                              {teams
                                .find((team) => team.id === handoffTeamId)
                                ?.members.map((member) => (
                                  <option key={member.userId} value={member.userId}>
                                    {member.membership.user.name}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <label className="md:col-span-4 hf-label">
                            Handoff reason
                            <select
                              className="hf-select"
                              value={handoffReason}
                              onChange={(event) => setHandoffReason(event.target.value)}
                            >
                              <option value="">Choose a reason</option>
                              <option value="CUSTOMER_EXPERTISE">Customer expertise</option>
                              <option value="CONTINUITY">Continuity</option>
                              <option value="URGENT_PRIORITY">Urgent priority</option>
                              <option value="WORKLOAD_BALANCE">Workload balance</option>
                              <option value="OTHER">Other</option>
                            </select>
                          </label>
                          <div className="col-span-12">
                            <button
                              type="button"
                              className="hf-button-outline-primary"
                              disabled={busy || !handoffTeamId || !handoffUserId || !handoffReason}
                              onClick={() => void handoffTicket()}
                            >
                              Hand off ticket
                            </button>
                          </div>
                        </div>
                      </fieldset>
                    )}
                    {canUpdate && tags.length > 0 && (
                      <label className="md:col-span-6 hf-label">
                        Tags
                        <select
                          className="hf-select"
                          multiple
                          onChange={(event) =>
                            void updateTicket(
                              {
                                tagIds: Array.from(
                                  event.currentTarget.selectedOptions,
                                  (option) => option.value,
                                ),
                              },
                              'Ticket tags updated.',
                            )
                          }
                          value={selected.tags.map(({ tag }) => tag.id)}
                        >
                          {tags.map((tag) => (
                            <option key={tag.id} value={tag.id}>
                              {tag.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                  {canManageTags && (
                    <>
                      <div className="flex flex-wrap gap-2 mt-3" aria-label="Organization tags">
                        {tags.map((tag) => (
                          <span
                            className="hf-badge inline-flex items-center gap-1"
                            key={tag.id}
                            style={{ backgroundColor: tag.color }}
                          >
                            {tag.name}
                            <button
                              aria-label={`Delete ${tag.name} tag`}
                              className="hf-close hf-close hf-close-white"
                              disabled={busy}
                              onClick={() => void deleteTag(tag.id)}
                              type="button"
                            />
                          </span>
                        ))}
                      </div>
                      <form
                        className="flex flex-wrap gap-2 mt-3"
                        onSubmit={(event) => void manageTag(event)}
                      >
                        <label className="sr-only" htmlFor="new-tag">
                          Create organization tag
                        </label>
                        <input
                          className="hf-input"
                          id="new-tag"
                          maxLength={40}
                          name="name"
                          placeholder="New organization tag"
                          required
                          style={{ maxWidth: 220 }}
                        />
                        <select
                          aria-label="Tag color"
                          className="hf-select"
                          name="color"
                          style={{ maxWidth: 150 }}
                        >
                          <option value="#6b7280">Gray</option>
                          <option value="#dc2626">Red</option>
                          <option value="#d97706">Amber</option>
                          <option value="#059669">Green</option>
                          <option value="#2563eb">Blue</option>
                          <option value="#7c3aed">Purple</option>
                        </select>
                        <button
                          className="hf-button-outline-secondary"
                          disabled={busy}
                          type="submit"
                        >
                          Add tag
                        </button>
                      </form>
                    </>
                  )}
                  {canUpdate && (
                    <details className="mt-3">
                      <summary className="hf-button-link px-0">Edit ticket details</summary>
                      <form
                        className="grid grid-cols-12 gap-2 mt-1"
                        onSubmit={(event) => {
                          event.preventDefault();
                          const data = new FormData(event.currentTarget);
                          void updateTicket(
                            { title: data.get('title'), description: data.get('description') },
                            'Ticket details saved.',
                          );
                        }}
                      >
                        <label className="col-span-12 hf-label">
                          Subject
                          <input
                            className="hf-input mt-1"
                            key={`${selected.id}-title`}
                            defaultValue={selected.title}
                            maxLength={180}
                            name="title"
                            required
                          />
                        </label>
                        <label className="col-span-12 hf-label">
                          Description
                          <textarea
                            className="hf-input mt-1"
                            key={`${selected.id}-description`}
                            defaultValue={selected.description}
                            maxLength={8000}
                            name="description"
                            required
                            rows={3}
                          />
                        </label>
                        <div className="col-span-12">
                          <button
                            className="hf-button-outline-primary"
                            disabled={busy}
                            type="submit"
                          >
                            Save details
                          </button>
                        </div>
                      </form>
                    </details>
                  )}
                  <h3 className="text-lg font-semibold tracking-tight mt-4">
                    Conversation and replies
                  </h3>
                  <div className="flex flex-col gap-3 gap-2">
                    {selected.replies.map((reply) => (
                      <article
                        className={`border rounded-xl p-3 ${reply.visibility === 'INTERNAL' ? 'bg-warning-subtle' : 'bg-light'}`}
                        key={reply.id}
                      >
                        <div className="flex justify-between gap-2">
                          <strong>{reply.author?.name ?? 'Support'}</strong>
                          <span className="hf-badge bg-slate-600 text-white">
                            {reply.visibility === 'INTERNAL' ? 'Internal note' : 'Customer reply'}
                          </span>
                        </div>
                        {selected.events && (
                          <details className="mt-3">
                            <summary className="font-semibold">Ticket activity</summary>
                            <ol className="hf-list-flush mt-2">
                              {selected.events.map((item) => (
                                <li className="hf-list-item px-0" key={item.id}>
                                  {item.summary}
                                  <span className="block text-sm text-secondary">
                                    {new Date(item.createdAt).toLocaleString()}
                                  </span>
                                </li>
                              ))}
                            </ol>
                          </details>
                        )}
                        <p className="mb-1 mt-2" style={{ whiteSpace: 'pre-wrap' }}>
                          {reply.body}
                        </p>
                        {reply.attachments?.map((attachment) => (
                          <button
                            className="hf-button-link hf-button-sm p-0 me-3"
                            key={attachment.id}
                            onClick={() =>
                              void downloadTicketAttachment(
                                `/api/v1/organizations/${organizationId}/tickets/${selected.id}/attachments/${attachment.id}/download`,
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
                      </article>
                    ))}
                  </div>
                  <section
                    className="border rounded-xl p-3 mt-3"
                    aria-labelledby="cobrowsing-heading"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3
                          className="text-base font-semibold tracking-tight mb-1"
                          id="cobrowsing-heading"
                        >
                          Co-browsing consent
                        </h3>
                        <p className="text-sm text-secondary mb-0">
                          Consent and audit foundations only. Browser capture and screen sharing are
                          not active.
                        </p>
                      </div>
                      {canUpdate && (
                        <button
                          className="hf-button-outline-primary hf-button-sm"
                          disabled={
                            busy ||
                            (coBrowsingForTicketId === selected.id &&
                              coBrowsingRequests.some((item) =>
                                ['REQUESTED', 'CONSENTED'].includes(item.status),
                              ))
                          }
                          onClick={() => void requestCoBrowsing()}
                          type="button"
                        >
                          Request customer consent
                        </button>
                      )}
                    </div>
                    {coBrowsingForTicketId === selected.id &&
                      coBrowsingRequests.map((item) => (
                        <div
                          className="flex flex-wrap justify-between items-center gap-2 border-t mt-2 pt-2"
                          key={item.id}
                        >
                          <span className="text-sm">
                            {item.status} · expires {new Date(item.expiresAt).toLocaleString()}
                          </span>
                          {canUpdate && ['REQUESTED', 'CONSENTED'].includes(item.status) && (
                            <button
                              className="hf-button-outline-secondary hf-button-sm"
                              disabled={busy}
                              onClick={() => void closeCoBrowsing(item.id)}
                              type="button"
                            >
                              Close request
                            </button>
                          )}
                        </div>
                      ))}
                  </section>
                  {canUpdate && (
                    <form className="mt-3" onSubmit={(event) => void addReply(event)}>
                      <label className="hf-label w-full">
                        Reply or note
                        <textarea
                          className="hf-input mt-1"
                          maxLength={8000}
                          minLength={1}
                          name="body"
                          required
                          rows={4}
                          onFocus={() => {
                            void claimEdit(selected.id);
                            void setTyping(selected.id, true);
                          }}
                          onBlur={() => {
                            void releaseEdit(selected.id);
                            void setTyping(selected.id, false);
                            setCollisionHolder('');
                          }}
                          onChange={() => {
                            void setTyping(selected.id, true);
                          }}
                        />
                      </label>
                      {typingUsers.length > 0 && (
                        <p className="text-sm text-secondary">
                          {typingUsers.length} teammate(s) typing a reply.
                        </p>
                      )}
                      {collisionHolder && (
                        <p className="text-sm text-amber-800">
                          This ticket is currently being edited by another teammate (lock holder{' '}
                          {collisionHolder}).
                        </p>
                      )}
                      <label className="hf-label w-full text-sm text-secondary">
                        Staff user UUIDs to mention (internal notes only, comma-separated)
                        <input
                          className="hf-input"
                          name="mentionUserIds"
                          placeholder="Staff UUIDs"
                        />
                      </label>
                      <label className="hf-label w-full">
                        Attach files (PDF, PNG, JPG, JPEG, WEBP or TXT; up to 10 MiB each and 25 MiB
                        total per message)
                        <input
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,application/pdf,image/png,image/jpeg,image/webp,text/plain"
                          className="hf-input"
                          disabled={busy}
                          multiple
                          name="attachments"
                          type="file"
                        />
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="Reply visibility"
                          className="hf-select"
                          name="visibility"
                          style={{ maxWidth: 220 }}
                        >
                          <option value="PUBLIC">Customer-visible reply</option>
                          <option value="INTERNAL">Internal note</option>
                        </select>
                        <button className="hf-button primary-button" disabled={busy} type="submit">
                          Add reply
                        </button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </section>
          </div>
        </section>
      </main>
    </div>
  );
}
