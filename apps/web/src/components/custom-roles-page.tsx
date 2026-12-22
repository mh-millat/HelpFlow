'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const permissionOptions = [
  ['organization.read', 'Read organization'],
  ['organization.update', 'Update organization'],
  ['members.read', 'Read members'],
  ['members.manage', 'Manage members'],
  ['invitations.create', 'Create invitations'],
  ['invitations.revoke', 'Revoke invitations'],
  ['support.read', 'Read support tickets'],
  ['support.create', 'Create support tickets'],
  ['support.update', 'Update support tickets'],
  ['support.assign', 'Assign support tickets'],
  ['support.resolve', 'Resolve support tickets'],
  ['support.export', 'Export support data'],
  ['support.tags.manage', 'Manage support tags'],
  ['customers.delete', 'Delete customers'],
  ['customers.read', 'Read customers'],
  ['customers.create', 'Create customers'],
  ['customers.update', 'Update customers'],
  ['customer.self', 'Customer self-service'],
  ['knowledge.read', 'Read knowledge base'],
  ['knowledge.manage', 'Manage knowledge base'],
  ['ai.use', 'Use AI assistant'],
  ['ai.manage', 'Manage AI settings'],
  ['automation.read', 'Read automation'],
  ['automation.manage', 'Manage automation'],
  ['sla.read', 'Read SLA settings'],
  ['sla.manage', 'Manage SLA settings'],
  ['teams.read', 'Read teams'],
  ['teams.manage', 'Manage teams'],
  ['notifications.read', 'Read notifications'],
  ['notifications.manage', 'Manage notifications'],
  ['analytics.read', 'Read analytics'],
  ['billing.read', 'Read billing'],
  ['channels.read', 'Read channels'],
  ['api-keys.manage', 'Manage API keys'],
  ['webhooks.manage', 'Manage webhooks'],
  ['audit.read', 'Read audit events'],
] as const;
type Permission = (typeof permissionOptions)[number][0];
type Organization = { id: string; name: string; role: string };
type CustomRole = {
  id: string;
  name: string;
  permissions: Permission[];
  createdAt: string;
  updatedAt: string;
};
type Member = {
  id: string;
  role: string;
  customRole: { id: string; name: string; permissions: string[] } | null;
  user: { id: string; email: string; name: string };
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const payload = (await response.json().catch(() => ({}))) as { message?: string | string[] };
  if (!response.ok) {
    const message = Array.isArray(payload.message)
      ? payload.message.join(', ')
      : (payload.message ?? 'Request failed.');
    throw new Error(message);
  }
  return payload as T;
}

function PermissionPicker({
  id,
  selected,
  onChange,
}: {
  id: string;
  selected: Permission[];
  onChange: (permissions: Permission[]) => void;
}) {
  return (
    <fieldset className="border rounded-3 p-3">
      <legend className="float-none w-auto px-2 fs-6">Additional permissions</legend>
      <p className="small text-secondary">
        These permissions add to the member’s built-in role. Ownership transfer is always
        Owner-only.
      </p>
      <div className="row g-2">
        {permissionOptions.map(([permission, label]) => (
          <label className="col-12 col-sm-6 col-lg-4 form-check" key={permission}>
            <input
              checked={selected.includes(permission)}
              className="form-check-input ms-0 me-2"
              id={`${id}-${permission}`}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...selected, permission]
                    : selected.filter((value) => value !== permission),
                )
              }
              type="checkbox"
            />
            <span className="form-check-label">{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function CustomRolesPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [roles, setRoles] = useState<CustomRole[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [name, setName] = useState('');
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [editingId, setEditingId] = useState('');
  const [editingName, setEditingName] = useState('');
  const [editingPermissions, setEditingPermissions] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadedOrganizationId, setLoadedOrganizationId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadDetails = useCallback(async (id: string) => {
    if (!id) return;
    const [roleResult, memberResult] = await Promise.all([
      request<{ roles: CustomRole[] }>(`/api/v1/organizations/${id}/custom-roles`),
      request<{ members: Member[] }>(`/api/v1/organizations/${id}/members`),
    ]);
    setRoles(roleResult.roles);
    setMembers(memberResult.members);
  }, []);

  useEffect(() => {
    let active = true;
    void request<{ organizations: Organization[] }>('/api/v1/organizations')
      .then(({ organizations: rows }) => {
        if (!active) return;
        const ownerOrganizations = rows.filter((organization) => organization.role === 'OWNER');
        setOrganizations(ownerOrganizations);
        setOrganizationId(ownerOrganizations[0]?.id ?? '');
      })
      .catch((cause: unknown) => {
        if (active)
          setError(cause instanceof Error ? cause.message : 'Could not load organizations.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!organizationId) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void loadDetails(organizationId)
        .catch((cause: unknown) => {
          if (active)
            setError(cause instanceof Error ? cause.message : 'Could not load custom roles.');
        })
        .finally(() => {
          if (active) setLoadedOrganizationId(organizationId);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadDetails, organizationId]);

  async function perform(message: string, operation: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation();
      await loadDetails(organizationId);
      setNotice(message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="container py-4" style={{ maxWidth: 1120 }}>
      <nav aria-label="Page navigation" className="mb-3">
        <Link href="/workspace">Back to workspace</Link>
      </nav>
      <h1 className="h2">Custom organization roles</h1>
      <p className="text-secondary">
        Owners can add permission bundles to staff members. The member keeps their built-in role;
        built-in permissions are never removed, and ownership transfer cannot be delegated.
      </p>
      {organizations.length > 1 && (
        <label className="form-label" htmlFor="role-organization">
          Organization
          <select
            className="form-select mt-1"
            id="role-organization"
            onChange={(event) => setOrganizationId(event.target.value)}
            value={organizationId}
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
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}
      {loading || (organizationId !== '' && loadedOrganizationId !== organizationId) ? (
        <p role="status">Loading custom roles…</p>
      ) : organizations.length === 0 ? (
        <div className="alert alert-info">Only an organization Owner can manage custom roles.</div>
      ) : (
        <div className="vstack gap-4 mt-4">
          <section aria-labelledby="create-role-heading" className="panel p-3 p-lg-4">
            <h2 className="h4" id="create-role-heading">
              Create permission bundle
            </h2>
            <form
              className="vstack gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void perform('Custom role created.', async () => {
                  await request(`/api/v1/organizations/${organizationId}/custom-roles`, {
                    method: 'POST',
                    body: JSON.stringify({ name, permissions }),
                  });
                  setName('');
                  setPermissions([]);
                });
              }}
            >
              <label className="form-label">
                Role name
                <input
                  className="form-control mt-1"
                  maxLength={60}
                  onChange={(event) => setName(event.target.value)}
                  required
                  value={name}
                />
              </label>
              <PermissionPicker id="create-role" onChange={setPermissions} selected={permissions} />
              <button className="btn btn-primary align-self-start" disabled={busy} type="submit">
                Create role
              </button>
            </form>
          </section>

          <section aria-labelledby="existing-roles-heading" className="panel p-3 p-lg-4">
            <h2 className="h4" id="existing-roles-heading">
              Permission bundles
            </h2>
            {roles.length === 0 ? (
              <p className="text-secondary">No custom permission bundles have been created.</p>
            ) : (
              <div className="vstack gap-3">
                {roles.map((role) => (
                  <article className="border rounded-3 p-3" key={role.id}>
                    {editingId === role.id ? (
                      <form
                        className="vstack gap-3"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void perform('Custom role updated.', async () => {
                            await request(
                              `/api/v1/organizations/${organizationId}/custom-roles/${role.id}`,
                              {
                                method: 'PATCH',
                                body: JSON.stringify({
                                  name: editingName,
                                  permissions: editingPermissions,
                                }),
                              },
                            );
                            setEditingId('');
                          });
                        }}
                      >
                        <label className="form-label">
                          Role name
                          <input
                            className="form-control mt-1"
                            maxLength={60}
                            onChange={(event) => setEditingName(event.target.value)}
                            required
                            value={editingName}
                          />
                        </label>
                        <PermissionPicker
                          id={`edit-${role.id}`}
                          onChange={setEditingPermissions}
                          selected={editingPermissions}
                        />
                        <div className="d-flex gap-2">
                          <button className="btn btn-primary btn-sm" disabled={busy} type="submit">
                            Save changes
                          </button>
                          <button
                            className="btn btn-outline-secondary btn-sm"
                            onClick={() => setEditingId('')}
                            type="button"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="d-flex flex-wrap align-items-start justify-content-between gap-2">
                          <div>
                            <h3 className="h5 mb-1">{role.name}</h3>
                            <p className="small text-secondary mb-2">
                              {role.permissions.length} additional permissions
                            </p>
                            <ul className="small mb-0">
                              {role.permissions.map((permission) => (
                                <li key={permission}>{permission}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="d-flex gap-2">
                            <button
                              className="btn btn-outline-primary btn-sm"
                              disabled={busy}
                              onClick={() => {
                                setEditingId(role.id);
                                setEditingName(role.name);
                                setEditingPermissions(role.permissions);
                              }}
                              type="button"
                            >
                              Edit
                            </button>
                            <button
                              className="btn btn-outline-danger btn-sm"
                              disabled={busy}
                              onClick={() => {
                                if (window.confirm(`Delete “${role.name}” and remove its grants?`))
                                  void perform('Custom role deleted.', () =>
                                    request(
                                      `/api/v1/organizations/${organizationId}/custom-roles/${role.id}`,
                                      { method: 'DELETE' },
                                    ),
                                  );
                              }}
                              type="button"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          <section aria-labelledby="assign-role-heading" className="panel p-3 p-lg-4">
            <h2 className="h4" id="assign-role-heading">
              Assign permission bundles
            </h2>
            <p className="small text-secondary">
              Built-in Owner and Customer memberships cannot receive custom roles.
            </p>
            {members.filter((member) => !['OWNER', 'CUSTOMER'].includes(member.role)).length ===
            0 ? (
              <p className="text-secondary">No eligible staff memberships are available.</p>
            ) : (
              <div className="table-responsive">
                <table className="table align-middle">
                  <caption className="visually-hidden">
                    Staff members and additive permission bundles
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Staff member</th>
                      <th scope="col">Built-in role</th>
                      <th scope="col">Additional permissions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members
                      .filter((member) => !['OWNER', 'CUSTOMER'].includes(member.role))
                      .map((member) => (
                        <tr key={member.id}>
                          <td>
                            {member.user.name}
                            <span className="d-block small text-secondary">
                              {member.user.email}
                            </span>
                          </td>
                          <td>{member.role}</td>
                          <td>
                            <label className="visually-hidden" htmlFor={`assignment-${member.id}`}>
                              Additional permission bundle for {member.user.email}
                            </label>
                            <select
                              className="form-select form-select-sm"
                              disabled={busy}
                              id={`assignment-${member.id}`}
                              onChange={(event) =>
                                void perform('Member permissions updated.', () =>
                                  request(
                                    `/api/v1/organizations/${organizationId}/members/${member.id}/custom-role`,
                                    {
                                      method: 'PATCH',
                                      body: JSON.stringify({
                                        customRoleId: event.target.value || null,
                                      }),
                                    },
                                  ),
                                )
                              }
                              value={member.customRole?.id ?? ''}
                            >
                              <option value="">Built-in role only</option>
                              {roles.map((role) => (
                                <option key={role.id} value={role.id}>
                                  {role.name}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
