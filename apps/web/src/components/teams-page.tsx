'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Org = { id: string; name: string; role: string };
type Team = {
  id: string;
  name: string;
  description: string | null;
  members: Array<{ userId: string; membership: { user: { name: string; email: string } } }>;
};
type Presence = { userId: string; name: string; state: string | null };
type Notice = {
  id: string;
  kind: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
};
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const body = (await response.json().catch(() => ({}))) as { message?: string };
  if (!response.ok) throw new Error(body.message ?? 'Request failed.');
  return body as T;
}

export function TeamsPage() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [orgId, setOrgId] = useState('');
  const [teams, setTeams] = useState<Team[]>([]);
  const [presence, setPresence] = useState<Presence[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [name, setName] = useState('');
  const [memberId, setMemberId] = useState('');
  const [activeTeamId, setActiveTeamId] = useState('');
  const [presenceState, setPresenceState] = useState<'online' | 'away'>('online');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const org = orgs.find((item) => item.id === orgId);
  const canManage = org?.role === 'OWNER' || org?.role === 'ADMIN';
  const root = `/api/v1/organizations/${orgId}`;
  useEffect(() => {
    void request<{ organizations: Org[] }>('/api/v1/organizations')
      .then((body) => {
        const staff = body.organizations.filter((item) => item.role !== 'CUSTOMER');
        setOrgs(staff);
        setOrgId(staff[0]?.id ?? '');
      })
      .catch((cause: unknown) =>
        setError(cause instanceof Error ? cause.message : 'Could not load organizations.'),
      );
  }, []);
  const load = useCallback(async () => {
    if (!orgId) return;
    try {
      const [nextTeams, nextPresence, nextNotices, preferences] = await Promise.all([
        request<Team[]>(`${root}/teams`),
        request<Presence[]>(`${root}/teams/presence`),
        request<Notice[]>(`${root}/notifications`),
        request<{ emailEnabled: boolean }>(`${root}/notifications/preferences`),
      ]);
      setTeams(nextTeams);
      setPresence(nextPresence);
      setNotices(nextNotices);
      setEmailEnabled(preferences.emailEnabled);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load team workspace.');
    }
  }, [orgId, root]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    if (!orgId) return;
    const refresh = () => {
      void request(`${root}/teams/presence`, {
        method: 'POST',
        body: JSON.stringify({ state: presenceState }),
      }).catch(() => undefined);
    };
    refresh();
    const timer = window.setInterval(refresh, 45_000);
    return () => window.clearInterval(timer);
  }, [orgId, presenceState, root]);
  async function createTeam(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await request(`${root}/teams`, { method: 'POST', body: JSON.stringify({ name }) });
      setName('');
      setNotice('Team created.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create team.');
    } finally {
      setBusy(false);
    }
  }
  async function addMember(event: React.FormEvent) {
    event.preventDefault();
    if (!activeTeamId) return;
    try {
      await request(`${root}/teams/${activeTeamId}/members/${memberId}`, { method: 'PUT' });
      setMemberId('');
      setNotice('Member added.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add member.');
    }
  }
  async function setMyPresence(state: 'online' | 'away') {
    setPresenceState(state);
    try {
      await request(`${root}/teams/presence`, { method: 'POST', body: JSON.stringify({ state }) });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Presence update failed.');
    }
  }
  async function savePreference(value: boolean) {
    setEmailEnabled(value);
    try {
      await request(`${root}/notifications/preferences`, {
        method: 'PUT',
        body: JSON.stringify({ emailEnabled: value, eventTypes: [] }),
      });
      setNotice('Email notification preference saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save preference.');
    }
  }
  async function markRead(id: string) {
    try {
      await request(`${root}/notifications/${id}/read`, { method: 'PATCH' });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not mark notification read.');
    }
  }
  return (
    <main className="container py-4">
      <nav className="d-flex gap-3 mb-4">
        <Link href="/workspace">Workspace</Link>
        <Link href="/inbox">Inbox</Link>
        <Link href="/sla">Routing and SLA</Link>
      </nav>
      <h1 className="h2">Team collaboration</h1>
      <p className="text-secondary">
        Manage support teams, short-lived presence, and your notification preferences.
      </p>
      {orgs.length > 1 && (
        <select
          className="form-select mb-3"
          aria-label="Organization"
          value={orgId}
          onChange={(e) => setOrgId(e.target.value)}
        >
          {orgs.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      )}
      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}
      <section className="card p-3 my-3">
        <h2 className="h5">Your presence</h2>
        <div className="d-flex gap-2">
          <button className="btn btn-outline-primary" onClick={() => void setMyPresence('online')}>
            Available
          </button>
          <button className="btn btn-outline-secondary" onClick={() => void setMyPresence('away')}>
            Away
          </button>
        </div>
        <p className="small text-secondary mt-2 mb-0">
          Presence expires after 90 seconds without refresh.
        </p>
      </section>
      <section className="row g-3">
        <div className="col-12 col-lg-7">
          <h2 className="h5">Teams</h2>
          {canManage && (
            <form className="d-flex gap-2 mb-3" onSubmit={createTeam}>
              <input
                className="form-control"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Team name"
                required
                maxLength={120}
              />
              <button className="btn btn-primary" disabled={busy}>
                Create
              </button>
            </form>
          )}
          {teams.length === 0 ? (
            <p>No teams created.</p>
          ) : (
            <div className="list-group">
              {teams.map((team) => (
                <article className="list-group-item" key={team.id}>
                  <strong>{team.name}</strong>
                  <p className="small text-secondary mb-2">{team.members.length} member(s)</p>
                  {team.members.map((member) => (
                    <span className="badge text-bg-light me-1" key={member.userId}>
                      {member.membership.user.name}
                    </span>
                  ))}
                  {canManage && (
                    <form className="d-flex gap-2 mt-2" onSubmit={addMember}>
                      <input type="hidden" value={activeTeamId} readOnly />
                      <select
                        className="form-select"
                        aria-label={`Selected team for ${team.name}`}
                        value={activeTeamId}
                        onChange={(e) => setActiveTeamId(e.target.value)}
                      >
                        <option value={team.id}>{team.name}</option>
                      </select>
                      <input
                        className="form-control"
                        aria-label="Member user UUID"
                        placeholder="Member UUID"
                        value={memberId}
                        onChange={(e) => setMemberId(e.target.value)}
                        required
                      />
                      <button className="btn btn-outline-primary">Add</button>
                    </form>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
        <div className="col-12 col-lg-5">
          <h2 className="h5">Workspace presence</h2>
          <div className="list-group">
            {presence.map((item) => (
              <div className="list-group-item d-flex justify-content-between" key={item.userId}>
                <span>{item.name}</span>
                <span>{item.state ?? 'Offline'}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="card p-3 my-4">
        <h2 className="h5">Notifications</h2>
        <label className="form-check">
          <input
            className="form-check-input"
            type="checkbox"
            checked={emailEnabled}
            onChange={(e) => void savePreference(e.target.checked)}
          />
          Email notifications
        </label>
        {notices.length === 0 ? (
          <p className="mt-3">No notifications.</p>
        ) : (
          <div className="list-group mt-3">
            {notices.map((item) => (
              <article className="list-group-item" key={item.id}>
                <div className="d-flex justify-content-between">
                  <strong>{item.title}</strong>
                  {!item.readAt && (
                    <button
                      className="btn btn-sm btn-outline-secondary"
                      onClick={() => void markRead(item.id)}
                    >
                      Mark read
                    </button>
                  )}
                </div>
                <p className="mb-1">{item.body}</p>
                <small className="text-secondary">
                  {new Date(item.createdAt).toLocaleString()} · {item.kind}
                </small>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
