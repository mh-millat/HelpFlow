'use client';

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
    <fieldset className="border rounded-xl p-3">
      <legend className="float-none w-auto px-2 text-base">Additional permissions</legend>
      <p className="text-sm text-secondary">
        These permissions add to the member’s built-in role. Ownership transfer is always
        Owner-only.
      </p>
      <div className="grid grid-cols-12 gap-2">
        {permissionOptions.map(([permission, label]) => (
          <label className="col-span-12 sm:col-span-6 lg:col-span-4 hf-check" key={permission}>
            <input
              checked={selected.includes(permission)}
              className="hf-check-input ms-0 me-2"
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
            <span className="hf-check-label">{label}</span>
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
      <h1 className="text-2xl font-bold tracking-tight">Custom organization roles</h1>
      <p className="text-secondary">
        Owners can add permission bundles to staff members. The member keeps their built-in role;
        built-in permissions are never removed, and ownership transfer cannot be delegated.
      </p>
      {organizations.length > 1 && (
        <label className="hf-label" htmlFor="role-organization">
          Organization
          <select
            className="hf-select mt-1"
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
        <div className="hf-alert hf-alert-danger" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="hf-alert hf-alert-success" role="status">
          {notice}
        </div>
      )}
      {loading || (organizationId !== '' && loadedOrganizationId !== organizationId) ? (
        <p role="status">Loading custom roles…</p>
      ) : organizations.length === 0 ? (
        <div className="hf-alert hf-alert-info">
          Only an organization Owner can manage custom roles.
        </div>
      ) : (
        <div className="flex flex-col gap-3 gap-4 mt-4">
          <section aria-labelledby="create-role-heading" className="panel p-3 lg:p-4">
            <h2 className="text-xl font-semibold tracking-tight" id="create-role-heading">
              Create permission bundle
            </h2>
            <form
              className="flex flex-col gap-3 gap-3"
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
              <label className="hf-label">
                Role name
                <input
                  className="hf-input mt-1"
                  maxLength={60}
                  onChange={(event) => setName(event.target.value)}
                  required
                  value={name}
                />
              </label>
              <PermissionPicker id="create-role" onChange={setPermissions} selected={permissions} />
              <button
                className="hf-button hf-button-primary self-start"
                disabled={busy}
                type="submit"
              >
                Create role
              </button>
            </form>
          </section>

          <section aria-labelledby="existing-roles-heading" className="panel p-3 lg:p-4">
            <h2 className="text-xl font-semibold tracking-tight" id="existing-roles-heading">
              Permission bundles
            </h2>
            {roles.length === 0 ? (
              <p className="text-secondary">No custom permission bundles have been created.</p>
            ) : (
              <div className="flex flex-col gap-3 gap-3">
                {roles.map((role) => (
                  <article className="border rounded-xl p-3" key={role.id}>
                    {editingId === role.id ? (
                      <form
                        className="flex flex-col gap-3 gap-3"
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
                        <label className="hf-label">
                          Role name
                          <input
                            className="hf-input mt-1"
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
                        <div className="flex gap-2">
                          <button
                            className="hf-button hf-button-primary hf-button-sm"
                            disabled={busy}
                            type="submit"
                          >
                            Save changes
                          </button>
                          <button
                            className="hf-button hf-button-outline-secondary hf-button-sm"
                            onClick={() => setEditingId('')}
                            type="button"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h3 className="text-lg font-semibold tracking-tight mb-1">
                              {role.name}
                            </h3>
                            <p className="text-sm text-secondary mb-2">
                              {role.permissions.length} additional permissions
                            </p>
                            <ul className="text-sm mb-0">
                              {role.permissions.map((permission) => (
                                <li key={permission}>{permission}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="flex gap-2">
                            <button
                              className="hf-button hf-button-outline-primary hf-button-sm"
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
                              className="hf-button hf-button-outline-danger hf-button-sm"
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

          <section aria-labelledby="assign-role-heading" className="panel p-3 lg:p-4">
            <h2 className="text-xl font-semibold tracking-tight" id="assign-role-heading">
              Assign permission bundles
            </h2>
            <p className="text-sm text-secondary">
              Built-in Owner and Customer memberships cannot receive custom roles.
            </p>
            {members.filter((member) => !['OWNER', 'CUSTOMER'].includes(member.role)).length ===
            0 ? (
              <p className="text-secondary">No eligible staff memberships are available.</p>
            ) : (
              <div className="hf-table-responsive">
                <table className="hf-table align-middle">
                  <caption className="sr-only">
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
                            <span className="block text-sm text-secondary">
                              {member.user.email}
                            </span>
                          </td>
                          <td>{member.role}</td>
                          <td>
                            <label className="sr-only" htmlFor={`assignment-${member.id}`}>
                              Additional permission bundle for {member.user.email}
                            </label>
                            <select
                              className="hf-select-sm"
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
