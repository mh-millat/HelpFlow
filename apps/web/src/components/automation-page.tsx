'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Org = { id: string; name: string; role: string };
type Condition = {
  field: 'priority' | 'status' | 'category' | 'unassigned';
  op: 'equals' | 'not_equals';
  value: string | boolean;
};
type Action = { type: 'SET_PRIORITY' | 'ADD_TAG' | 'ASSIGN_USER'; value: string };
type Rule = {
  id: string;
  name: string;
  enabled: boolean;
  trigger: string;
  conditions: Condition[];
  actions: Action[];
  version: number;
};
type Preview = { matched: boolean; actions: Action[]; ticketId: string; applied: false };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const body = (await response.json().catch(() => ({}))) as { message?: string };
  if (!response.ok) throw new Error(body.message ?? 'Request failed.');
  return body as T;
}

export function AutomationPage() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [orgId, setOrgId] = useState('');
  const [rules, setRules] = useState<Rule[]>([]);
  const [editingId, setEditingId] = useState('');
  const [name, setName] = useState('');
  const [trigger, setTrigger] = useState('TICKET_CREATED');
  const [conditions, setConditions] = useState<Condition[]>([]);
  const [actions, setActions] = useState<Action[]>([{ type: 'SET_PRIORITY', value: 'NORMAL' }]);
  const [ticketId, setTicketId] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const current = orgs.find((org) => org.id === orgId);
  const canManage = current?.role === 'OWNER' || current?.role === 'ADMIN';
  useEffect(() => {
    void call<{ organizations: Org[] }>('/api/v1/organizations')
      .then((result) => {
        const eligible = result.organizations.filter(
          (org) => org.role !== 'CUSTOMER' && org.role !== 'VIEWER',
        );
        setOrgs(eligible);
        setOrgId(eligible[0]?.id ?? '');
      })
      .catch((cause: unknown) =>
        setError(cause instanceof Error ? cause.message : 'Could not load organizations.'),
      );
  }, []);
  const load = useCallback(async () => {
    if (!orgId) return;
    try {
      setRules(await call<Rule[]>(`/api/v1/organizations/${orgId}/automation/rules`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load rules.');
    }
  }, [orgId]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  function edit(rule: Rule) {
    setEditingId(rule.id);
    setName(rule.name);
    setTrigger(rule.trigger);
    setConditions(rule.conditions);
    setActions(rule.actions);
    setPreview(null);
  }
  function clearForm() {
    setEditingId('');
    setName('');
    setTrigger('TICKET_CREATED');
    setConditions([]);
    setActions([{ type: 'SET_PRIORITY', value: 'NORMAL' }]);
    setPreview(null);
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = { name, trigger, conditions, actions };
      await call(
        `/api/v1/organizations/${orgId}/automation/rules${editingId ? `/${editingId}` : ''}`,
        {
          method: editingId ? 'PATCH' : 'POST',
          body: JSON.stringify(editingId ? payload : { ...payload, enabled: false }),
        },
      );
      setNotice(
        editingId
          ? 'A new rule version was saved.'
          : 'Rule saved paused. Review it before enabling.',
      );
      clearForm();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save rule.');
    } finally {
      setBusy(false);
    }
  }
  async function toggle(rule: Rule) {
    try {
      await call(`/api/v1/organizations/${orgId}/automation/rules/${rule.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !rule.enabled }),
      });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update rule.');
    }
  }
  async function dryRun() {
    if (!editingId) return;
    setError('');
    try {
      setPreview(
        await call<Preview>(
          `/api/v1/organizations/${orgId}/automation/rules/${editingId}/dry-run`,
          { method: 'POST', body: JSON.stringify({ ticketId }) },
        ),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Dry run failed.');
    }
  }
  function moveAction(from: number, to: number) {
    setActions((items) => {
      const next = [...items];
      const [item] = next.splice(from, 1);
      if (item) next.splice(to, 0, item);
      return next;
    });
  }
  return (
    <main className="container py-4">
      <nav className="d-flex gap-3 mb-4">
        <Link href="/workspace">Workspace</Link>
        <Link href="/inbox">Inbox</Link>
        <Link href="/knowledge">Knowledge base</Link>
        <Link href="/ai-assistant">AI assistant</Link>
      </nav>
      <h1 className="h2">Automation</h1>
      <p className="text-secondary">
        Build ordered ticket workflows, preview their effects, and inspect version and execution
        history.
      </p>
      {orgs.length > 1 && (
        <label className="form-label">
          Organization
          <select
            className="form-select"
            value={orgId}
            onChange={(event) => setOrgId(event.target.value)}
          >
            {orgs.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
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
      {canManage && (
        <section className="card p-3 my-4">
          <h2 className="h5">
            {editingId
              ? `Edit rule · version ${rules.find((r) => r.id === editingId)?.version ?? ''}`
              : 'Create workflow'}
          </h2>
          <form onSubmit={save}>
            <label className="form-label">
              Rule name
              <input
                className="form-control"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="form-label">
              When
              <select
                className="form-select"
                value={trigger}
                onChange={(e) => setTrigger(e.target.value)}
              >
                <option value="TICKET_CREATED">A ticket is created</option>
                <option value="TICKET_PRIORITY_CHANGED">Ticket priority changes</option>
              </select>
            </label>
            <fieldset className="border rounded p-3 my-3">
              <legend className="float-none w-auto fs-6">Conditions (all must match)</legend>
              {conditions.map((condition, index) => (
                <div className="row g-2 mb-2" key={index}>
                  <div className="col">
                    <select
                      className="form-select"
                      aria-label="Condition field"
                      value={condition.field}
                      onChange={(e) =>
                        setConditions((items) =>
                          items.map((item, i) =>
                            i === index
                              ? {
                                  ...item,
                                  field: e.target.value as Condition['field'],
                                  value: e.target.value === 'unassigned',
                                }
                              : item,
                          ),
                        )
                      }
                    >
                      <option value="priority">Priority</option>
                      <option value="status">Status</option>
                      <option value="category">Category</option>
                      <option value="unassigned">Unassigned</option>
                    </select>
                  </div>
                  <div className="col">
                    <select
                      className="form-select"
                      aria-label="Condition comparison"
                      value={condition.op}
                      onChange={(e) =>
                        setConditions((items) =>
                          items.map((item, i) =>
                            i === index ? { ...item, op: e.target.value as Condition['op'] } : item,
                          ),
                        )
                      }
                    >
                      <option value="equals">equals</option>
                      <option value="not_equals">does not equal</option>
                    </select>
                  </div>
                  <div className="col">
                    {condition.field === 'unassigned' ? (
                      <select
                        className="form-select"
                        aria-label="Unassigned value"
                        value={String(condition.value)}
                        onChange={(e) =>
                          setConditions((items) =>
                            items.map((item, i) =>
                              i === index ? { ...item, value: e.target.value === 'true' } : item,
                            ),
                          )
                        }
                      >
                        <option value="true">Yes</option>
                        <option value="false">No</option>
                      </select>
                    ) : (
                      <input
                        className="form-control"
                        aria-label="Condition value"
                        required
                        value={String(condition.value)}
                        onChange={(e) =>
                          setConditions((items) =>
                            items.map((item, i) =>
                              i === index ? { ...item, value: e.target.value } : item,
                            ),
                          )
                        }
                      />
                    )}
                  </div>
                  <div className="col-auto">
                    <button
                      className="btn btn-outline-danger"
                      type="button"
                      onClick={() => setConditions((items) => items.filter((_, i) => i !== index))}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                disabled={conditions.length >= 5}
                onClick={() =>
                  setConditions((items) => [
                    ...items,
                    { field: 'priority', op: 'equals', value: 'NORMAL' },
                  ])
                }
              >
                Add condition
              </button>
            </fieldset>
            <fieldset className="border rounded p-3 my-3">
              <legend className="float-none w-auto fs-6">Then (drag actions to reorder)</legend>
              {actions.map((action, index) => (
                <div
                  key={index}
                  draggable
                  onDragStart={(event) => event.dataTransfer.setData('text/plain', String(index))}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    moveAction(Number(event.dataTransfer.getData('text/plain')), index);
                  }}
                  className="row g-2 align-items-center border rounded p-2 mb-2"
                >
                  <div className="col">
                    <span className="visually-hidden">Drag to reorder</span>
                    <select
                      className="form-select"
                      aria-label="Action type"
                      value={action.type}
                      onChange={(e) =>
                        setActions((items) =>
                          items.map((item, i) =>
                            i === index
                              ? {
                                  type: e.target.value as Action['type'],
                                  value: e.target.value === 'SET_PRIORITY' ? 'NORMAL' : '',
                                }
                              : item,
                          ),
                        )
                      }
                    >
                      <option value="SET_PRIORITY">Set priority</option>
                      <option value="ADD_TAG">Add tag ID</option>
                      <option value="ASSIGN_USER">Assign user ID</option>
                    </select>
                  </div>
                  <div className="col">
                    <input
                      className="form-control"
                      aria-label="Action value"
                      required
                      value={action.value}
                      onChange={(e) =>
                        setActions((items) =>
                          items.map((item, i) =>
                            i === index ? { ...item, value: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder={
                        action.type === 'SET_PRIORITY' ? 'LOW, NORMAL, HIGH, URGENT' : 'UUID'
                      }
                    />
                  </div>
                  <div className="col-auto">
                    <button
                      type="button"
                      className="btn btn-outline-danger"
                      disabled={actions.length <= 1}
                      onClick={() => setActions((items) => items.filter((_, i) => i !== index))}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                disabled={actions.length >= 10}
                onClick={() =>
                  setActions((items) => [...items, { type: 'SET_PRIORITY', value: 'NORMAL' }])
                }
              >
                Add action
              </button>
            </fieldset>
            <div className="d-flex gap-2 flex-wrap">
              <button className="btn btn-primary" disabled={busy}>
                {busy ? 'Saving…' : editingId ? 'Save new version' : 'Save paused workflow'}
              </button>
              {editingId && (
                <>
                  <input
                    className="form-control"
                    style={{ maxWidth: '19rem' }}
                    aria-label="Dry-run ticket UUID"
                    placeholder="Ticket UUID for dry run"
                    value={ticketId}
                    onChange={(e) => setTicketId(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-outline-primary"
                    onClick={() => void dryRun()}
                    disabled={!ticketId}
                  >
                    Preview effects
                  </button>
                </>
              )}
              <button type="button" className="btn btn-link" onClick={clearForm}>
                Clear
              </button>
            </div>
          </form>
          {preview && (
            <div
              className={`alert mt-3 ${preview.matched ? 'alert-info' : 'alert-secondary'}`}
              role="status"
            >
              <strong>{preview.matched ? 'Conditions match.' : 'Conditions do not match.'}</strong>{' '}
              Preview only; no changes were applied.
              <ol className="mb-0">
                {preview.actions.map((action, index) => (
                  <li key={index}>
                    {action.type}: {action.value}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>
      )}
      <section aria-live="polite">
        <h2 className="h5">Rules</h2>
        {!orgId ? (
          <p>Choose an organization.</p>
        ) : !rules.length ? (
          <p>No automation rules yet.</p>
        ) : (
          <div className="list-group">
            {rules.map((rule) => (
              <article
                key={rule.id}
                className="list-group-item d-flex flex-wrap justify-content-between align-items-center gap-2"
              >
                <div>
                  <strong>{rule.name}</strong>
                  <div className="small text-secondary">
                    {rule.trigger} · version {rule.version} · {rule.conditions.length} condition(s)
                    · {rule.actions.length} action(s)
                  </div>
                </div>
                <div className="d-flex gap-2 align-items-center">
                  <span
                    className={`badge ${rule.enabled ? 'text-bg-success' : 'text-bg-secondary'}`}
                  >
                    {rule.enabled ? 'Enabled' : 'Paused'}
                  </span>
                  <Link
                    className="btn btn-sm btn-outline-secondary"
                    href={`/automation/${rule.id}/executions`}
                  >
                    History and versions
                  </Link>
                  {canManage && (
                    <>
                      <button
                        className="btn btn-sm btn-outline-secondary"
                        onClick={() => edit(rule)}
                      >
                        Edit
                      </button>
                      <button
                        className="btn btn-sm btn-outline-primary"
                        onClick={() => void toggle(rule)}
                      >
                        {rule.enabled ? 'Pause' : 'Enable'}
                      </button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
