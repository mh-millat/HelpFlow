'use client';

import { useCallback, useEffect, useState } from 'react';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Org = { id: string; name: string; role: string };
type Policy = {
  id: string;
  name: string;
  firstResponseMinutes: number;
  resolutionMinutes: number;
  warningMinutes: number;
  enabled: boolean;
};
type RoutingProfile = {
  userId: string;
  name: string;
  email: string;
  profile: { capacity: number; skills: string[]; languages: string[]; active: boolean };
};
type TeamOption = { id: string; name: string };
type SlaTicket = {
  ticketId: string;
  status: string;
  firstResponseDueAt: string;
  resolutionDueAt: string;
  ticket: { title: string; priority: string; status: string };
  policy: { name: string };
};
type Settings = {
  timezone: string;
  routingStrategy: 'LEAST_ACTIVE' | 'ROUND_ROBIN';
  weeklySchedule: Record<string, { start: string; end: string }>;
  routingPolicy: {
    teamId?: string;
    channels?: string[];
    priorities?: string[];
    businessHoursOnly?: boolean;
  };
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

export function SlaPage() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [orgId, setOrgId] = useState('');
  const [settings, setSettings] = useState<Settings>({
    timezone: 'UTC',
    routingStrategy: 'LEAST_ACTIVE',
    weeklySchedule: {},
    routingPolicy: {},
  });
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [tickets, setTickets] = useState<SlaTicket[]>([]);
  const [profiles, setProfiles] = useState<RoutingProfile[]>([]);
  const [teams, setTeams] = useState<TeamOption[]>([]);
  const [profileUserId, setProfileUserId] = useState('');
  const [profileCapacity, setProfileCapacity] = useState(20);
  const [profileSkills, setProfileSkills] = useState('');
  const [profileLanguages, setProfileLanguages] = useState('');
  const [name, setName] = useState('Standard');
  const [first, setFirst] = useState(60);
  const [resolution, setResolution] = useState(480);
  const [warning, setWarning] = useState(30);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const org = orgs.find((item) => item.id === orgId);
  const manager = org?.role === 'OWNER' || org?.role === 'ADMIN';
  const canAssign = manager || org?.role === 'SUPERVISOR';
  const root = `/api/v1/organizations/${orgId}/sla`;
  useEffect(() => {
    void request<{ organizations: Org[] }>('/api/v1/organizations')
      .then((body) => {
        const staff = body.organizations.filter((item) => item.role !== 'CUSTOMER');
        setOrgs(staff);
        setOrgId(staff[0]?.id ?? '');
      })
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : 'Could not load organizations.'),
      );
  }, []);
  const load = useCallback(async () => {
    if (!orgId) return;
    setError('');
    try {
      const [nextSettings, nextPolicies, nextTickets, nextTeams] = await Promise.all([
        request<Settings>(`${root}/settings`),
        request<Policy[]>(`${root}/policies`),
        request<SlaTicket[]>(`${root}/tickets`),
        request<TeamOption[]>(`/api/v1/organizations/${orgId}/teams`),
      ]);
      setSettings(nextSettings);
      setPolicies(nextPolicies);
      setTickets(nextTickets);
      setTeams(nextTeams);
      if (manager) {
        const nextProfiles = await request<RoutingProfile[]>(`${root}/routing/profiles`);
        setProfiles(nextProfiles);
        if (!profileUserId && nextProfiles[0]) {
          setProfileUserId(nextProfiles[0].userId);
          setProfileCapacity(nextProfiles[0].profile.capacity);
          setProfileSkills(nextProfiles[0].profile.skills.join(', '));
          setProfileLanguages(nextProfiles[0].profile.languages.join(', '));
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load SLA settings.');
    }
  }, [manager, orgId, profileUserId, root]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  async function saveSettings(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await request(`${root}/settings`, { method: 'PUT', body: JSON.stringify(settings) });
      setNotice('Business hours saved. Existing active SLA deadlines were recalculated from now.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save settings.');
    } finally {
      setBusy(false);
    }
  }
  async function createPolicy(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await request(`${root}/policies`, {
        method: 'POST',
        body: JSON.stringify({
          name,
          firstResponseMinutes: first,
          resolutionMinutes: resolution,
          warningMinutes: warning,
          enabled: true,
        }),
      });
      setNotice('SLA policy created and enabled.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create policy.');
    } finally {
      setBusy(false);
    }
  }
  async function route(ticketId: string) {
    try {
      const result = await request<{ fallback: boolean; strategy: string }>(
        `${root}/routing/${ticketId}/assign`,
        {
          method: 'POST',
        },
      );
      setNotice(
        result.fallback
          ? 'No eligible agent is available; the ticket remains unassigned.'
          : `Ticket assigned using ${result.strategy === 'ROUND_ROBIN' ? 'round-robin' : 'least-active'} routing.`,
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not route ticket.');
    }
  }
  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    const selected = profiles.find((item) => item.userId === profileUserId);
    if (!selected) return;
    setBusy(true);
    try {
      await request(`${root}/routing/profiles/${profileUserId}`, {
        method: 'PUT',
        body: JSON.stringify({
          capacity: profileCapacity,
          skills: profileSkills
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean),
          languages: profileLanguages
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean),
          active: true,
        }),
      });
      setNotice('Routing profile saved.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save routing profile.');
    } finally {
      setBusy(false);
    }
  }
  function setDay(day: string, start: string, end: string) {
    setSettings((current) => ({
      ...current,
      weeklySchedule: { ...current.weeklySchedule, [day]: { start, end } },
    }));
  }
  return (
    <main className="container py-4">
      <h1 className="text-2xl font-bold tracking-tight">Routing and SLA</h1>
      <p className="text-secondary">
        Configure organization-local business hours, response targets, and review tracked tickets.
      </p>
      {orgs.length > 1 && (
        <select
          className="hf-select mb-3"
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
        <div className="hf-alert-danger" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="hf-alert-success" role="status">
          {notice}
        </div>
      )}
      {manager && (
        <>
          <section className="hf-card p-3 my-3">
            <h2 className="text-lg font-semibold tracking-tight">Business hours</h2>
            <form onSubmit={saveSettings}>
              <label className="hf-label">
                IANA timezone
                <input
                  className="hf-input"
                  value={settings.timezone}
                  onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
                  placeholder="Asia/Dhaka"
                  required
                />
              </label>
              <label className="hf-label md:ms-3">
                Assignment strategy
                <select
                  className="hf-select"
                  value={settings.routingStrategy}
                  onChange={(event) =>
                    setSettings({
                      ...settings,
                      routingStrategy: event.target.value as Settings['routingStrategy'],
                    })
                  }
                >
                  <option value="LEAST_ACTIVE">Least active</option>
                  <option value="ROUND_ROBIN">Round robin</option>
                </select>
              </label>
              <fieldset className="border rounded p-3 my-3">
                <legend className="float-none w-auto text-base px-2">
                  Deterministic routing constraints
                </legend>
                <label className="hf-label">
                  Route to team
                  <select
                    className="hf-select"
                    value={settings.routingPolicy.teamId ?? ''}
                    onChange={(event) =>
                      setSettings({
                        ...settings,
                        routingPolicy: {
                          ...settings.routingPolicy,
                          teamId: event.target.value || undefined,
                        },
                      })
                    }
                  >
                    <option value="">Any team</option>
                    {teams.map((team) => (
                      <option key={team.id} value={team.id}>
                        {team.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="hf-label md:ms-3">
                  Channels (comma separated: PORTAL, STAFF; empty means all)
                  <input
                    className="hf-input"
                    value={(settings.routingPolicy.channels ?? []).join(', ')}
                    onChange={(event) =>
                      setSettings({
                        ...settings,
                        routingPolicy: {
                          ...settings.routingPolicy,
                          channels: event.target.value
                            .split(',')
                            .map((value) => value.trim().toUpperCase())
                            .filter(Boolean),
                        },
                      })
                    }
                  />
                </label>
                <label className="hf-label md:ms-3">
                  Priorities (comma separated; empty means all)
                  <input
                    className="hf-input"
                    value={(settings.routingPolicy.priorities ?? []).join(', ')}
                    onChange={(event) =>
                      setSettings({
                        ...settings,
                        routingPolicy: {
                          ...settings.routingPolicy,
                          priorities: event.target.value
                            .split(',')
                            .map((value) => value.trim().toUpperCase())
                            .filter(Boolean),
                        },
                      })
                    }
                  />
                </label>
                <div className="hf-check">
                  <input
                    className="hf-check-input"
                    type="checkbox"
                    id="route-business-hours"
                    checked={settings.routingPolicy.businessHoursOnly ?? false}
                    onChange={(event) =>
                      setSettings({
                        ...settings,
                        routingPolicy: {
                          ...settings.routingPolicy,
                          businessHoursOnly: event.target.checked,
                        },
                      })
                    }
                  />
                  <label className="hf-check-label" htmlFor="route-business-hours">
                    Route only during configured business hours
                  </label>
                </div>
                <p className="text-sm text-secondary mb-0">
                  Policy mismatches remain unassigned and are recorded as a fallback. Team
                  membership is checked within the current organization.
                </p>
              </fieldset>
              <div className="grid grid-cols-12 gap-2">
                {[
                  ['1', 'Monday'],
                  ['2', 'Tuesday'],
                  ['3', 'Wednesday'],
                  ['4', 'Thursday'],
                  ['5', 'Friday'],
                  ['6', 'Saturday'],
                  ['0', 'Sunday'],
                ].map(([day, label]) => (
                  <div className="col-span-12 md:col-span-6 lg:col-span-4" key={day}>
                    <label className="hf-label">
                      {label}
                      <div className="flex gap-2">
                        <input
                          className="hf-input"
                          type="time"
                          aria-label={`${label} start`}
                          value={settings.weeklySchedule[day]?.start ?? ''}
                          onChange={(e) =>
                            setDay(
                              day,
                              e.target.value,
                              settings.weeklySchedule[day]?.end ?? e.target.value,
                            )
                          }
                        />
                        <input
                          className="hf-input"
                          type="time"
                          aria-label={`${label} end`}
                          value={settings.weeklySchedule[day]?.end ?? ''}
                          onChange={(e) =>
                            setDay(
                              day,
                              settings.weeklySchedule[day]?.start ?? e.target.value,
                              e.target.value,
                            )
                          }
                        />
                      </div>
                    </label>
                    <button
                      type="button"
                      className="hf-button-sm hf-button-link"
                      onClick={() =>
                        setSettings((value) => {
                          const weeklySchedule = { ...value.weeklySchedule };
                          delete weeklySchedule[day];
                          return { ...value, weeklySchedule };
                        })
                      }
                    >
                      Closed
                    </button>
                  </div>
                ))}
              </div>
              <button className="hf-button-primary" disabled={busy}>
                {busy ? 'Saving…' : 'Save business hours'}
              </button>
            </form>
          </section>
          <section className="hf-card p-3 my-3">
            <h2 className="text-lg font-semibold tracking-tight">Advanced routing profiles</h2>
            <p className="text-secondary">
              Set capacity limits, ticket category skills, and preferred language codes. Empty
              skills/languages match any ticket.
            </p>
            {profiles.length === 0 ? (
              <p>No active Agents or Supervisors are available.</p>
            ) : (
              <form className="grid grid-cols-12 gap-2" onSubmit={saveProfile}>
                <label className="col-span-12 sm:col-span-6 lg:col-span-3 hf-label">
                  Member
                  <select
                    className="hf-select"
                    value={profileUserId}
                    onChange={(e) => {
                      const userId = e.target.value;
                      const profile = profiles.find((item) => item.userId === userId)?.profile;
                      setProfileUserId(userId);
                      if (profile) {
                        setProfileCapacity(profile.capacity);
                        setProfileSkills(profile.skills.join(', '));
                        setProfileLanguages(profile.languages.join(', '));
                      }
                    }}
                  >
                    {profiles.map((profile) => (
                      <option key={profile.userId} value={profile.userId}>
                        {profile.name} ({profile.email})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="col-span-12 sm:col-span-6 lg:col-span-3 hf-label">
                  Capacity
                  <input
                    className="hf-input"
                    type="number"
                    min="1"
                    max="1000"
                    value={profileCapacity}
                    onChange={(e) => setProfileCapacity(Number(e.target.value))}
                  />
                </label>
                <label className="col-span-12 sm:col-span-6 lg:col-span-3 hf-label">
                  Skills
                  <input
                    className="hf-input"
                    value={profileSkills}
                    onChange={(e) => setProfileSkills(e.target.value)}
                    placeholder="BILLING, TECHNICAL"
                  />
                </label>
                <label className="col-span-12 sm:col-span-6 lg:col-span-3 hf-label">
                  Languages
                  <input
                    className="hf-input"
                    value={profileLanguages}
                    onChange={(e) => setProfileLanguages(e.target.value)}
                    placeholder="en, bn, fr-CA"
                  />
                </label>
                <div className="col-span-12">
                  <button className="hf-button-primary" disabled={busy || !profileUserId}>
                    Save routing profile
                  </button>
                </div>
              </form>
            )}
          </section>
          <section className="hf-card p-3 my-3">
            <h2 className="text-lg font-semibold tracking-tight">Create SLA policy</h2>
            <form onSubmit={createPolicy} className="grid grid-cols-12 gap-2">
              <label className="col-span-12 md:col-span-3 hf-label">
                Name
                <input
                  className="hf-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={120}
                />
              </label>
              <label className="col-span-12 sm:col-span-6 lg:col-span-3 hf-label">
                First response minutes
                <input
                  className="hf-input"
                  type="number"
                  min="1"
                  value={first}
                  onChange={(e) => setFirst(Number(e.target.value))}
                />
              </label>
              <label className="col-span-12 sm:col-span-6 lg:col-span-3 hf-label">
                Resolution minutes
                <input
                  className="hf-input"
                  type="number"
                  min="1"
                  value={resolution}
                  onChange={(e) => setResolution(Number(e.target.value))}
                />
              </label>
              <label className="col-span-12 sm:col-span-6 lg:col-span-3 hf-label">
                Warning minutes
                <input
                  className="hf-input"
                  type="number"
                  min="0"
                  value={warning}
                  onChange={(e) => setWarning(Number(e.target.value))}
                />
              </label>
              <div className="col-span-12">
                <button className="hf-button-primary" disabled={busy}>
                  Save enabled policy
                </button>
              </div>
            </form>
          </section>
        </>
      )}
      <section>
        <h2 className="text-lg font-semibold tracking-tight">Policies</h2>
        {policies.length === 0 ? (
          <p>No policies configured.</p>
        ) : (
          <div className="hf-list">
            {policies.map((policy) => (
              <article key={policy.id} className="hf-list-item">
                {policy.name} · first response {policy.firstResponseMinutes} minutes · resolution{' '}
                {policy.resolutionMinutes} minutes · {policy.enabled ? 'enabled' : 'paused'}
              </article>
            ))}
          </div>
        )}
      </section>
      <section className="mt-4">
        <h2 className="text-lg font-semibold tracking-tight">Tracked tickets</h2>
        {tickets.length === 0 ? (
          <p>No tickets are being tracked.</p>
        ) : (
          <div className="hf-table-responsive">
            <table className="hf-table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Policy</th>
                  <th>State</th>
                  <th>First response due</th>
                  <th>Resolution due</th>
                  <th>Routing</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((sla) => (
                  <tr key={sla.ticketId}>
                    <td>{sla.ticket.title}</td>
                    <td>{sla.policy.name}</td>
                    <td>{sla.status}</td>
                    <td>{new Date(sla.firstResponseDueAt).toLocaleString()}</td>
                    <td>{new Date(sla.resolutionDueAt).toLocaleString()}</td>
                    <td>
                      {canAssign && sla.ticket.status !== 'RESOLVED' && (
                        <button
                          className="hf-button-sm hf-button-outline-primary"
                          onClick={() => void route(sla.ticketId)}
                        >
                          Route least-active
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
