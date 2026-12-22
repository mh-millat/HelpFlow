'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiConnectionPanel } from './api-connection-panel';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
type Role = 'OWNER' | 'ADMIN' | 'SUPERVISOR' | 'AGENT' | 'VIEWER' | 'CUSTOMER';
type Organization = {
  id: string;
  name: string;
  slug: string;
  role: Role;
  deletedAt?: string | null;
};
type Member = {
  id: string;
  role: Role;
  user: { id: string; email: string; name: string; emailVerified: boolean };
};
type Invitation = { id: string; email: string; role: Role; expiresAt: string };
type User = {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  isPlatformOwner: boolean;
};
type Session = { id: string; createdAt: string; expiresAt: string; current: boolean };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const payload = (await response.json().catch(() => ({}))) as { message?: string | string[] };
  if (!response.ok)
    throw new ApiRequestError(
      Array.isArray(payload.message)
        ? payload.message.join(', ')
        : (payload.message ?? 'Request failed.'),
      response.status,
    );
  return payload as T;
}

export function WorkspacePage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [activeId, setActiveId] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [organizationName, setOrganizationName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Role>('AGENT');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);

  const active = organizations.find((organization) => organization.id === activeId) ?? null;
  const loadWorkspace = useCallback(async () => {
    try {
      const me = await request<{ user: User }>('/api/v1/auth/me');
      const result = await request<{ organizations: Organization[] }>('/api/v1/organizations');
      setUser(me.user);
      setOrganizations(result.organizations);
      setActiveId((value) => value || result.organizations[0]?.id || '');
      const currentSessions = await request<{ sessions: Session[] }>('/api/v1/auth/sessions');
      setSessions(currentSessions.sessions);
      setError('');
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.status === 401) router.push('/login');
      else setError(cause instanceof Error ? cause.message : 'The workspace could not be loaded.');
    } finally {
      setInitialLoading(false);
    }
  }, [router]);

  const loadDetails = useCallback(async (organizationId: string, role?: Role) => {
    setMembers([]);
    setInvitations([]);
    if (role === 'AGENT' || role === 'CUSTOMER') return;
    try {
      const memberResult = await request<{ members: Member[] }>(
        `/api/v1/organizations/${organizationId}/members`,
      );
      setMembers(memberResult.members);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load members.');
    }
    if (role === 'OWNER' || role === 'ADMIN') {
      try {
        const inviteResult = await request<{ invitations: Invitation[] }>(
          `/api/v1/organizations/${organizationId}/invitations`,
        );
        setInvitations(inviteResult.invitations);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not load invitations.');
      }
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadWorkspace]);
  useEffect(() => {
    if (!active || active.deletedAt) return;
    const timer = window.setTimeout(() => {
      void loadDetails(active.id, active.role);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [active, loadDetails]);

  async function action(
    event: FormEvent<HTMLFormElement> | undefined,
    operation: () => Promise<unknown>,
    success: string,
  ) {
    event?.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation();
      setNotice(success);
      await loadWorkspace();
      if (active) await loadDetails(active.id, active.role);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  if (!user && initialLoading)
    return (
      <main aria-busy="true" className="container py-5">
        <p role="status">Loading your account…</p>
      </main>
    );
  if (!user)
    return (
      <main className="container py-5">
        <div className="panel mx-auto p-4" style={{ maxWidth: 640 }}>
          <div className="alert alert-danger" role="alert">
            {error || 'The account could not be loaded.'}
          </div>
          <button
            className="btn btn-outline-primary"
            onClick={() => {
              setInitialLoading(true);
              void loadWorkspace();
            }}
            type="button"
          >
            Try again
          </button>
          <Link className="btn btn-link" href="/login">
            Sign in
          </Link>
        </div>
      </main>
    );

  return (
    <div className="app-shell min-vh-100 d-flex flex-column flex-md-row">
      <aside className="sidebar d-flex flex-column p-3 p-lg-4">
        <Link aria-label="HelpFlow home" className="d-flex align-items-center gap-2 mb-4" href="/">
          <span aria-hidden="true" className="brand-mark">
            H
          </span>
          <span className="brand-name">HelpFlow</span>
        </Link>
        <nav aria-label="Main navigation" className="sidebar-nav">
          <Link
            aria-current="page"
            className="sidebar-link active d-block px-3 py-2"
            href="/workspace"
          >
            Organizations
          </Link>
          <Link className="sidebar-link d-block px-3 py-2 mt-1" href="/security">
            Account security
          </Link>
          <Link className="sidebar-link d-block px-3 py-2 mt-1" href="/customers">
            Customers
          </Link>
          <Link className="sidebar-link d-block px-3 py-2 mt-1" href="/inbox">
            Shared inbox
          </Link>
          {active && ['OWNER', 'ADMIN', 'SUPERVISOR', 'VIEWER'].includes(active.role) && (
            <Link className="sidebar-link d-block px-3 py-2 mt-1" href="/analytics">
              Analytics
            </Link>
          )}
          {active && ['OWNER', 'ADMIN'].includes(active.role) && (
            <Link className="sidebar-link d-block px-3 py-2 mt-1" href="/billing">
              Billing and usage
            </Link>
          )}
          {active && ['OWNER', 'ADMIN'].includes(active.role) && (
            <Link className="sidebar-link d-block px-3 py-2 mt-1" href="/channels">
              Channel connections
            </Link>
          )}
          {active && ['OWNER', 'ADMIN'].includes(active.role) && (
            <Link className="sidebar-link d-block px-3 py-2 mt-1" href="/api-keys">
              API keys
            </Link>
          )}
          {active && ['OWNER', 'ADMIN'].includes(active.role) && (
            <Link className="sidebar-link d-block px-3 py-2 mt-1" href="/webhooks">
              Webhooks
            </Link>
          )}
          {active && ['OWNER', 'ADMIN'].includes(active.role) && (
            <Link className="sidebar-link d-block px-3 py-2 mt-1" href="/audit">
              Audit events
            </Link>
          )}
          {active?.role === 'OWNER' && (
            <Link className="sidebar-link d-block px-3 py-2 mt-1" href="/custom-roles">
              Custom roles
            </Link>
          )}
          {active?.role === 'OWNER' && (
            <Link className="sidebar-link d-block px-3 py-2 mt-1" href="/organization-settings">
              Branding and domains
            </Link>
          )}
        </nav>
        <div className="mt-auto pt-4 small text-secondary">Signed in as {user.name}</div>
      </aside>
      <main className="main-content flex-grow-1 p-3 p-lg-4">
        <header className="topbar d-flex flex-wrap align-items-center justify-content-between gap-3 rounded-4 px-3 px-lg-4">
          <h1 className="h5 mb-0">Organization workspace</h1>
          <div className="d-flex align-items-center gap-3">
            <span className="small text-secondary">{user.email}</span>
            <button
              className="btn btn-outline-secondary btn-sm"
              disabled={busy}
              onClick={() =>
                void action(
                  undefined,
                  () => request('/api/v1/auth/logout', { method: 'POST' }),
                  'Signed out.',
                )
              }
              type="button"
            >
              Sign out
            </button>
          </div>
        </header>
        {error && (
          <div className="alert alert-danger mt-3" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="alert alert-success mt-3" role="status">
            {notice}
          </div>
        )}
        {!user.emailVerified && (
          <div className="alert alert-warning mt-3" role="status">
            Verify your email before creating or joining an organization. Check the local
            development email sink.
          </div>
        )}
        <section className="mx-auto mt-4 vstack gap-4" style={{ maxWidth: 1120 }}>
          <ApiConnectionPanel />
          <section aria-labelledby="profile-heading" className="panel p-3 p-lg-4">
            <h2 className="h4" id="profile-heading">
              Account profile
            </h2>
            <form
              className="row g-3 align-items-end"
              onSubmit={(event) =>
                void action(
                  event,
                  () =>
                    request('/api/v1/auth/profile', {
                      method: 'POST',
                      body: JSON.stringify({ name: user.name }),
                    }),
                  'Profile saved.',
                )
              }
            >
              <label className="col-md-6 form-label">
                Display name
                <input
                  className="form-control mt-1"
                  maxLength={120}
                  onChange={(event) => setUser({ ...user, name: event.target.value })}
                  required
                  value={user.name}
                />
              </label>
              <div className="col-md-6">
                <button className="btn primary-button" disabled={busy} type="submit">
                  Save profile
                </button>
              </div>
            </form>
          </section>
          <section aria-labelledby="sessions-heading" className="panel p-3 p-lg-4">
            <h2 className="h4" id="sessions-heading">
              Active sessions
            </h2>
            {sessions.length === 0 ? (
              <p className="text-secondary">Loading active sessions…</p>
            ) : (
              <ul className="list-group">
                {sessions.map((session) => (
                  <li
                    className="list-group-item d-flex flex-wrap align-items-center justify-content-between gap-2"
                    key={session.id}
                  >
                    <span>
                      Signed in {new Date(session.createdAt).toLocaleString()} · expires{' '}
                      {new Date(session.expiresAt).toLocaleString()}{' '}
                      {session.current && <strong>(current)</strong>}
                    </span>
                    {!session.current && (
                      <button
                        className="btn btn-outline-danger btn-sm"
                        disabled={busy}
                        onClick={() =>
                          void action(
                            undefined,
                            () =>
                              request(`/api/v1/auth/sessions/${session.id}/revoke`, {
                                method: 'POST',
                              }),
                            'Session revoked.',
                          )
                        }
                        type="button"
                      >
                        Revoke
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby="org-heading" className="panel p-3 p-lg-4">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
              <div>
                <p className="eyebrow mb-2">Your memberships</p>
                <h2 className="h4 mb-0" id="org-heading">
                  Organizations
                </h2>
              </div>
              {organizations.length > 0 && (
                <label className="form-label mb-0">
                  Active organization
                  <select
                    aria-label="Active organization"
                    className="form-select mt-1"
                    onChange={(event) => setActiveId(event.target.value)}
                    value={activeId}
                  >
                    {organizations.map((organization) => (
                      <option key={organization.id} value={organization.id}>
                        {organization.name} · {organization.role}
                        {organization.deletedAt ? ' · deleted, recoverable' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {active?.deletedAt && active.role === 'OWNER' && (
              <div className="alert alert-warning mt-3" role="status">
                This organization is soft-deleted and its records are retained.{' '}
                <Link
                  href={`/organization-deletion?organizationId=${encodeURIComponent(active.id)}`}
                >
                  Review recovery options
                </Link>
              </div>
            )}
            {organizations.length === 0 && (
              <p className="mt-3 text-secondary">
                You do not belong to an organization yet. Create one or accept an invitation.
              </p>
            )}
            <form
              className="row g-2 mt-2"
              onSubmit={(event) =>
                void action(
                  event,
                  async () => {
                    const result = await request<{ organization: Organization }>(
                      '/api/v1/organizations',
                      { method: 'POST', body: JSON.stringify({ name: organizationName }) },
                    );
                    setActiveId(result.organization.id);
                  },
                  'Organization created.',
                )
              }
            >
              <label className="col-md-8 form-label">
                Create an organization
                <input
                  className="form-control mt-1"
                  maxLength={120}
                  minLength={2}
                  onChange={(event) => setOrganizationName(event.target.value)}
                  required
                  value={organizationName}
                />
              </label>
              <div className="col-md-4 d-flex align-items-end">
                <button className="btn primary-button mb-3" disabled={busy || !user.emailVerified}>
                  Create workspace
                </button>
              </div>
            </form>
            {active && (
              <OrganizationDetail
                active={active}
                busy={busy}
                invitations={active.deletedAt ? [] : invitations}
                members={active.deletedAt ? [] : members}
                inviteEmail={inviteEmail}
                inviteRole={inviteRole}
                setInviteEmail={setInviteEmail}
                setInviteRole={setInviteRole}
                onAction={action}
              />
            )}
          </section>
        </section>
      </main>
    </div>
  );
}

function OrganizationDetail(props: {
  active: Organization;
  busy: boolean;
  invitations: Invitation[];
  members: Member[];
  inviteEmail: string;
  inviteRole: Role;
  setInviteEmail: (value: string) => void;
  setInviteRole: (value: Role) => void;
  onAction: (
    event: FormEvent<HTMLFormElement> | undefined,
    operation: () => Promise<unknown>,
    success: string,
  ) => Promise<void>;
}) {
  const { active, busy } = props;
  const canAdmin = active.role === 'OWNER' || active.role === 'ADMIN';
  const canOwner = active.role === 'OWNER';
  return (
    <div className="mt-4 border-top pt-4">
      <h3 className="h5">
        {active.name} <span className="badge text-bg-light">{active.role}</span>
      </h3>
      <p className="small text-secondary">Organization ID: {active.id}</p>
      {canAdmin && (
        <form
          className="row g-2"
          onSubmit={(event) => {
            const value = new FormData(event.currentTarget).get('organizationName');
            void props.onAction(
              event,
              () =>
                request(`/api/v1/organizations/${active.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ name: String(value ?? '') }),
                }),
              'Organization updated.',
            );
          }}
        >
          <label className="col-md-6 form-label">
            Organization name
            <input
              className="form-control mt-1"
              defaultValue={active.name}
              key={active.id}
              maxLength={120}
              minLength={2}
              name="organizationName"
              required
            />
          </label>
          <div className="col-md-3 d-flex align-items-end">
            <button className="btn btn-outline-primary mb-3" disabled={busy} type="submit">
              Save organization
            </button>
          </div>
        </form>
      )}
      <h4 className="h6 mt-4">Members</h4>
      {props.members.length === 0 ? (
        <p className="text-secondary">
          {active.role === 'AGENT'
            ? 'The Agent role does not have access to the organization member directory.'
            : 'No organization members are available.'}
        </p>
      ) : (
        <div className="table-responsive">
          <table className="table align-middle">
            <caption className="visually-hidden">Organization members and roles</caption>
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Role</th>
                {canAdmin && <th scope="col">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {props.members.map((member) => (
                <tr key={member.id}>
                  <td>
                    {member.user.name}
                    <span className="d-block small text-secondary">{member.user.email}</span>
                  </td>
                  <td>{member.role}</td>
                  {canAdmin && (
                    <td className="d-flex flex-wrap gap-2">
                      {member.role !== 'OWNER' &&
                        (canOwner || ['AGENT', 'VIEWER'].includes(member.role)) && (
                          <>
                            <select
                              aria-label={`Role for ${member.user.email}`}
                              className="form-select form-select-sm member-role-select"
                              defaultValue={member.role}
                              id={`role-${member.id}`}
                            >
                              {(canOwner
                                ? ['ADMIN', 'SUPERVISOR', 'AGENT', 'VIEWER']
                                : ['AGENT', 'VIEWER']
                              ).map((role) => (
                                <option key={role} value={role}>
                                  {role}
                                </option>
                              ))}
                            </select>
                            <button
                              className="btn btn-outline-primary btn-sm"
                              disabled={busy}
                              onClick={() => {
                                const input = document.getElementById(
                                  `role-${member.id}`,
                                ) as HTMLSelectElement | null;
                                if (input)
                                  void props.onAction(
                                    undefined,
                                    () =>
                                      request(
                                        `/api/v1/organizations/${active.id}/members/${member.id}/role`,
                                        {
                                          method: 'PATCH',
                                          body: JSON.stringify({ role: input.value }),
                                        },
                                      ),
                                    'Member role updated.',
                                  );
                              }}
                              type="button"
                            >
                              Save role
                            </button>
                            <button
                              className="btn btn-outline-danger btn-sm"
                              disabled={busy}
                              onClick={() =>
                                void props.onAction(
                                  undefined,
                                  () =>
                                    request(
                                      `/api/v1/organizations/${active.id}/members/${member.id}`,
                                      { method: 'DELETE' },
                                    ),
                                  'Member removed.',
                                )
                              }
                              type="button"
                            >
                              Remove
                            </button>
                          </>
                        )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canAdmin && (
        <>
          <h4 className="h6 mt-4">Invitations</h4>
          {props.invitations.length === 0 ? (
            <p className="text-secondary">No active invitations.</p>
          ) : (
            <ul className="list-group">
              {props.invitations.map((invitation) => (
                <li
                  className="list-group-item d-flex flex-wrap justify-content-between gap-2"
                  key={invitation.id}
                >
                  <span>
                    {invitation.email} · {invitation.role} · expires{' '}
                    {new Date(invitation.expiresAt).toLocaleDateString()}
                  </span>
                  <button
                    className="btn btn-outline-danger btn-sm"
                    disabled={busy}
                    onClick={() =>
                      void props.onAction(
                        undefined,
                        () =>
                          request(
                            `/api/v1/organizations/${active.id}/invitations/${invitation.id}`,
                            { method: 'DELETE' },
                          ),
                        'Invitation revoked.',
                      )
                    }
                    type="button"
                  >
                    Revoke
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="row g-2 mt-3"
            onSubmit={(event) =>
              void props.onAction(
                event,
                () =>
                  request(`/api/v1/organizations/${active.id}/invitations`, {
                    method: 'POST',
                    body: JSON.stringify({ email: props.inviteEmail, role: props.inviteRole }),
                  }),
                'Invitation sent to the configured development email sink.',
              )
            }
          >
            <label className="col-md-6 form-label">
              Invite email
              <input
                className="form-control mt-1"
                onChange={(event) => props.setInviteEmail(event.target.value)}
                required
                type="email"
                value={props.inviteEmail}
              />
            </label>
            <label className="col-md-3 form-label">
              Role
              <select
                className="form-select mt-1"
                onChange={(event) => props.setInviteRole(event.target.value as Role)}
                value={props.inviteRole}
              >
                {(canOwner ? ['ADMIN', 'SUPERVISOR', 'AGENT', 'VIEWER'] : ['AGENT', 'VIEWER']).map(
                  (role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ),
                )}
              </select>
            </label>
            <div className="col-md-3 d-flex align-items-end">
              <button className="btn primary-button mb-3" disabled={busy} type="submit">
                Send invitation
              </button>
            </div>
          </form>
        </>
      )}
      {canOwner && (
        <div className="mt-4">
          <h4 className="h6">Transfer ownership</h4>
          <p className="small text-secondary">
            The current owner becomes an Admin. Transfer is immediate and cannot be undone by this
            form.
          </p>
          {props.members
            .filter((member) => member.role !== 'OWNER' && member.role !== 'CUSTOMER')
            .map((member) => (
              <button
                className="btn btn-outline-warning btn-sm me-2 mb-2"
                disabled={busy}
                key={member.id}
                onClick={() => {
                  if (window.confirm(`Transfer ownership to ${member.user.name}?`))
                    void props.onAction(
                      undefined,
                      () =>
                        request(`/api/v1/organizations/${active.id}/ownership-transfer`, {
                          method: 'POST',
                          body: JSON.stringify({ userId: member.user.id }),
                        }),
                      'Ownership transferred.',
                    );
                }}
                type="button"
              >
                Transfer to {member.user.name}
              </button>
            ))}
        </div>
      )}
      {!canOwner && (
        <button
          className="btn btn-outline-danger btn-sm mt-4"
          disabled={busy}
          onClick={() => {
            if (window.confirm(`Leave ${active.name}?`))
              void props.onAction(
                undefined,
                () =>
                  request(`/api/v1/organizations/${active.id}/membership`, { method: 'DELETE' }),
                'You left the organization.',
              );
          }}
          type="button"
        >
          Leave organization
        </button>
      )}
    </div>
  );
}
