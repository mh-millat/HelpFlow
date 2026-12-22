'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Organization = { id: string; name: string; slug: string; role: string };
type AssistantConfig = {
  enabled: boolean;
  minimumSimilarity: number;
  requestsPerHour: number;
  providerReady: boolean;
  provider: string | null;
  model: string | null;
  customerAutoReplies: false;
};
type Session = { id: string; title: string; updatedAt: string };
type Citation = {
  chunkId: string;
  articleId: string;
  title: string;
  slug: string;
  visibility: 'PUBLIC' | 'PRIVATE';
  sourceFileName: string;
  sourceVersion: number;
  similarity: number;
};
type Message = {
  id: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  citations: Citation[];
  createdAt: string;
};
type ReviewFeature =
  | 'SENTIMENT'
  | 'INTENT'
  | 'CLASSIFICATION'
  | 'TRANSLATION'
  | 'KNOWLEDGE_GAP'
  | 'ARTICLE_DRAFT'
  | 'SIMILAR_TICKETS';
type ReviewItem = {
  id: string;
  feature: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  suggestion: unknown;
  createdAt: string;
};
type TicketOption = { id: string; title: string; status: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const result = (await response.json().catch(() => ({}))) as { message?: string };
  if (!response.ok) throw new Error(result.message ?? 'Request failed.');
  return result as T;
}

export function AiAssistantPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [config, setConfig] = useState<AssistantConfig | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeId, setActiveId] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [similarity, setSimilarity] = useState(0.35);
  const [limit, setLimit] = useState(30);
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([]);
  const [ticketOptions, setTicketOptions] = useState<TicketOption[]>([]);
  const [reviewTicketId, setReviewTicketId] = useState('');
  const [reviewFeature, setReviewFeature] = useState<ReviewFeature>('SENTIMENT');

  const current = organizations.find((item) => item.id === organizationId);
  const canManage = current?.role === 'OWNER' || current?.role === 'ADMIN';
  const root = `/api/v1/organizations/${organizationId}/ai`;

  useEffect(() => {
    void request<{ organizations: Organization[] }>('/api/v1/organizations')
      .then((value) => {
        const staff = value.organizations.filter((org) => org.role !== 'CUSTOMER');
        setOrganizations(staff);
        setOrganizationId(staff[0]?.id ?? '');
      })
      .catch((cause: unknown) =>
        setError(cause instanceof Error ? cause.message : 'Could not load workspaces.'),
      );
  }, []);

  const loadWorkspace = useCallback(async () => {
    if (!organizationId) return;
    setError('');
    try {
      const [nextConfig, nextSessions] = await Promise.all([
        request<AssistantConfig>(`${root}/config`),
        request<Session[]>(`${root}/sessions`),
      ]);
      setConfig(nextConfig);
      setSimilarity(nextConfig.minimumSimilarity);
      setLimit(nextConfig.requestsPerHour);
      setSessions(nextSessions);
      if (activeId && nextSessions.some((item) => item.id === activeId)) return;
      setActiveId(nextSessions[0]?.id ?? '');
      setMessages(
        nextSessions[0]
          ? await request<Message[]>(`${root}/sessions/${nextSessions[0].id}/messages`)
          : [],
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load agent assist.');
    }
  }, [activeId, organizationId, root]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadWorkspace]);

  const loadReviews = useCallback(async () => {
    if (!organizationId) return;
    try {
      const [items, ticketResult] = await Promise.all([
        request<ReviewItem[]>(`${root}/reviews`),
        request<{ tickets: TicketOption[] }>(
          `/api/v1/organizations/${organizationId}/tickets?limit=100`,
        ),
      ]);
      setReviewItems(items);
      setTicketOptions(ticketResult.tickets);
      setReviewTicketId((value) => value || ticketResult.tickets[0]?.id || '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load staff review suggestions.');
    }
  }, [organizationId, root]);
  useEffect(() => {
    const timer = window.setTimeout(() => void loadReviews(), 0);
    return () => window.clearTimeout(timer);
  }, [loadReviews]);

  async function createReview(feature: ReviewFeature | 'REPORT_INSIGHT' = reviewFeature) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const endpoint =
        feature === 'REPORT_INSIGHT'
          ? `${root}/reviews/report-insight`
          : `${root}/reviews/tickets/${reviewTicketId}/${feature}`;
      await request(endpoint, { method: 'POST' });
      setNotice(
        feature === 'TRANSLATION'
          ? 'Translation remains blocked until provider and data-processing approvals are available.'
          : 'A local suggestion was saved for staff review. No customer text was sent to an external provider.',
      );
      await loadReviews();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create a review suggestion.');
    } finally {
      setBusy(false);
    }
  }

  async function reviewSuggestion(item: ReviewItem, status: 'ACCEPTED' | 'REJECTED') {
    setBusy(true);
    setError('');
    try {
      await request(`${root}/reviews/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadReviews();
      setNotice(
        status === 'ACCEPTED'
          ? 'Suggestion marked reviewed and accepted; no ticket or article was changed.'
          : 'Suggestion rejected.',
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record the review.');
    } finally {
      setBusy(false);
    }
  }

  async function selectSession(sessionId: string) {
    setActiveId(sessionId);
    try {
      setMessages(await request<Message[]>(`${root}/sessions/${sessionId}/messages`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load conversation.');
    }
  }

  async function createSession() {
    setBusy(true);
    setError('');
    try {
      const session = await request<Session>(`${root}/sessions`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setSessions((currentSessions) => [session, ...currentSessions]);
      setActiveId(session.id);
      setMessages([]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create session.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteSession() {
    if (
      !activeId ||
      !window.confirm('Delete this agent-assist session and its conversation history?')
    )
      return;
    setBusy(true);
    try {
      await request(`${root}/sessions/${activeId}`, { method: 'DELETE' });
      setActiveId('');
      setMessages([]);
      setSessions((currentSessions) =>
        currentSessions.filter((session) => session.id !== activeId),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete session.');
    } finally {
      setBusy(false);
    }
  }

  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || !activeId) return;
    setBusy(true);
    setDraft('');
    setError('');
    try {
      const answer = await request<{
        answer: string;
        confidence: number;
        citations: Citation[];
        fallback: boolean;
      }>(`${root}/sessions/${activeId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ message }),
      });
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: `user-${Date.now()}`,
          role: 'USER',
          content: message,
          citations: [],
          createdAt: new Date().toISOString(),
        },
        {
          id: `assistant-${Date.now()}`,
          role: 'ASSISTANT',
          content: answer.answer,
          citations: answer.citations,
          createdAt: new Date().toISOString(),
        },
      ]);
      if (answer.fallback)
        setNotice('No source passed the confidence threshold. No answer was generated.');
      else
        setNotice(
          `Source match confidence: ${Math.round(answer.confidence * 100)}%. Review before using.`,
        );
    } catch (cause) {
      setDraft(message);
      setError(cause instanceof Error ? cause.message : 'Agent assist failed.');
    } finally {
      setBusy(false);
    }
  }

  async function summarize() {
    if (!activeId) return;
    setBusy(true);
    setError('');
    try {
      const result = await request<{ summary: string }>(`${root}/sessions/${activeId}/summary`, {
        method: 'POST',
      });
      setNotice(`Conversation summary: ${result.summary}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not summarize session.');
    } finally {
      setBusy(false);
    }
  }

  async function saveConfig(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!config) return;
    setBusy(true);
    setError('');
    try {
      const updated = await request<AssistantConfig>(`${root}/config`, {
        method: 'PATCH',
        body: JSON.stringify({
          enabled: config.enabled,
          minimumSimilarity: similarity,
          requestsPerHour: limit,
        }),
      });
      setConfig(updated);
      setNotice('Agent assist settings saved. Customer auto-replies remain disabled.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save settings.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="container py-4 py-lg-5">
      <header className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <p className="uppercase text-sm font-semibold text-violet-700 mb-1">
            HelpFlow · Staff tools
          </p>
          <h1 className="page-title mb-0">Agent assist</h1>
          <p className="text-secondary mb-0">
            Ask about approved knowledge and review cited evidence before replying.
          </p>
        </div>
        <Link className="hf-button hf-button-outline-secondary" href="/inbox">
          Back to inbox
        </Link>
      </header>
      {error && (
        <div className="hf-alert hf-alert-danger" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="hf-alert hf-alert-info" role="status">
          {notice}
        </div>
      )}
      <div className="mb-3">
        <label className="hf-label" htmlFor="ai-organization">
          Workspace
        </label>
        <select
          className="hf-select"
          id="ai-organization"
          onChange={(event) => {
            setOrganizationId(event.target.value);
            setActiveId('');
            setMessages([]);
          }}
          value={organizationId}
        >
          {organizations.map((org) => (
            <option key={org.id} value={org.id}>
              {org.name}
            </option>
          ))}
        </select>
      </div>
      {canManage && config && (
        <section className="hf-card mb-4" aria-labelledby="ai-settings-heading">
          <div className="hf-card-body">
            <h2 className="text-lg font-semibold tracking-tight" id="ai-settings-heading">
              Assistant controls
            </h2>
            <form className="grid grid-cols-12 gap-3 items-end" onSubmit={saveConfig}>
              <div className="col-span-12 md:col-span-4">
                <label className="hf-label" htmlFor="ai-enabled">
                  Agent assist
                </label>
                <select
                  className="hf-select"
                  id="ai-enabled"
                  onChange={(event) =>
                    setConfig({ ...config, enabled: event.target.value === 'true' })
                  }
                  value={String(config.enabled)}
                >
                  <option value="false">Disabled</option>
                  <option value="true">Enabled</option>
                </select>
              </div>
              <div className="col-span-12 md:col-span-4">
                <label className="hf-label" htmlFor="ai-similarity">
                  Minimum source similarity: {similarity.toFixed(2)}
                </label>
                <input
                  className="hf-range"
                  id="ai-similarity"
                  max="1"
                  min="0"
                  onChange={(event) => setSimilarity(Number(event.target.value))}
                  step="0.01"
                  type="range"
                  value={similarity}
                />
              </div>
              <div className="col-span-12 md:col-span-2">
                <label className="hf-label" htmlFor="ai-limit">
                  Requests/hour per staff member
                </label>
                <input
                  className="hf-input"
                  id="ai-limit"
                  max="120"
                  min="1"
                  onChange={(event) => setLimit(Number(event.target.value))}
                  type="number"
                  value={limit}
                />
              </div>
              <div className="col-span-12 md:col-span-2">
                <button
                  className="hf-button hf-button-primary w-full"
                  disabled={busy}
                  type="submit"
                >
                  Save settings
                </button>
              </div>
            </form>
            <p className="text-sm text-secondary mt-3 mb-0">
              Provider:{' '}
              {config.providerReady
                ? `${config.provider} · ${config.model}`
                : 'Not configured or not approved'}{' '}
              · Customer auto-replies: disabled.
            </p>
          </div>
        </section>
      )}
      <section className="hf-card mb-4" aria-labelledby="review-workflows-heading">
        <div className="hf-card-body">
          <h2 className="text-xl font-semibold tracking-tight" id="review-workflows-heading">
            Staff-reviewed assistance
          </h2>
          <p className="text-secondary">
            Sentiment and intent use local keyword rules. Similar tickets and knowledge gaps use
            tenant-scoped local search. Article drafts copy resolved-ticket text. Every result needs
            staff review and never changes a ticket or publishes content automatically. Translation
            stays gated by provider and privacy approvals.
          </p>
          <div className="grid grid-cols-12 gap-2 items-end">
            <label className="md:col-span-5 hf-label">
              Ticket
              <select
                className="hf-select"
                onChange={(event) => setReviewTicketId(event.target.value)}
                value={reviewTicketId}
              >
                {ticketOptions.map((ticket) => (
                  <option key={ticket.id} value={ticket.id}>
                    {ticket.title} · {ticket.status}
                  </option>
                ))}
              </select>
            </label>
            <label className="md:col-span-4 hf-label">
              Workflow
              <select
                className="hf-select"
                onChange={(event) => setReviewFeature(event.target.value as ReviewFeature)}
                value={reviewFeature}
              >
                <option value="SENTIMENT">Sentiment signal</option>
                <option value="INTENT">Intent</option>
                <option value="CLASSIFICATION">Classification</option>
                <option value="KNOWLEDGE_GAP">Knowledge gap</option>
                <option value="ARTICLE_DRAFT">Extractive article draft</option>
                <option value="SIMILAR_TICKETS">Similar tickets</option>
                <option value="TRANSLATION">Translation</option>
              </select>
            </label>
            <div className="md:col-span-3 flex flex-wrap gap-2">
              <button
                className="hf-button hf-button-primary"
                disabled={busy || !reviewTicketId}
                onClick={() => void createReview()}
                type="button"
              >
                Generate for review
              </button>
              <button
                className="hf-button hf-button-outline-primary"
                disabled={busy}
                onClick={() => void createReview('REPORT_INSIGHT')}
                type="button"
              >
                Report insight
              </button>
            </div>
          </div>
          {!reviewItems.length ? (
            <p className="text-secondary mt-3 mb-0">No review suggestions have been created.</p>
          ) : (
            <div className="flex flex-col gap-3 gap-3 mt-3">
              {reviewItems.map((item) => (
                <article className="border rounded p-3" key={item.id}>
                  <div className="flex justify-between gap-2">
                    <strong>{item.feature.replaceAll('_', ' ')}</strong>
                    <span className="hf-badge bg-slate-600 text-white">{item.status}</span>
                  </div>
                  <pre
                    className="text-sm bg-slate-50 rounded p-2 mt-2 mb-2"
                    style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
                  >
                    {JSON.stringify(item.suggestion, null, 2)}
                  </pre>
                  {item.status === 'PENDING' && (
                    <div className="flex gap-2">
                      <button
                        className="hf-button-sm hf-button-outline-success"
                        disabled={busy}
                        onClick={() => void reviewSuggestion(item, 'ACCEPTED')}
                        type="button"
                      >
                        Accept as reviewed
                      </button>
                      <button
                        className="hf-button-sm hf-button-outline-danger"
                        disabled={busy}
                        onClick={() => void reviewSuggestion(item, 'REJECTED')}
                        type="button"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
      <div className="grid grid-cols-12 gap-4">
        <aside className="col-span-12 lg:col-span-3">
          <div className="hf-card h-full">
            <div className="hf-card-body">
              <div className="flex justify-between items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight mb-0">Sessions</h2>
                <div className="flex gap-2">
                  <button
                    className="hf-button-sm hf-button-outline-primary"
                    disabled={busy || !organizationId}
                    onClick={() => void createSession()}
                    type="button"
                  >
                    New
                  </button>
                  <button
                    className="hf-button-sm hf-button-outline-danger"
                    disabled={busy || !activeId}
                    onClick={() => void deleteSession()}
                    type="button"
                  >
                    Delete
                  </button>
                </div>
              </div>
              <div className="hf-list-flush mt-3">
                {sessions.map((session) => (
                  <button
                    aria-current={session.id === activeId ? 'true' : undefined}
                    className={`hf-list-item-action ${session.id === activeId ? 'active' : ''}`}
                    key={session.id}
                    onClick={() => void selectSession(session.id)}
                    type="button"
                  >
                    {session.title}
                    <span className="block text-sm">
                      {new Date(session.updatedAt).toLocaleString()}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </aside>
        <section className="col-span-12 lg:col-span-9" aria-label="Agent assist conversation">
          <div className="hf-card">
            <div className="hf-card-body">
              <div
                aria-live="polite"
                className="flex flex-col gap-3 mb-4"
                style={{ minHeight: 220 }}
              >
                {messages.map((message) => (
                  <article
                    className={`p-3 rounded ${message.role === 'USER' ? 'bg-primary-subtle self-end' : 'bg-slate-50 self-start'}`}
                    key={message.id}
                    style={{ maxWidth: 'min(100%, 52rem)' }}
                  >
                    <p className="text-sm font-semibold mb-1">
                      {message.role === 'USER' ? 'You' : 'AI suggestion · review before use'}
                    </p>
                    <p className="mb-2" style={{ whiteSpace: 'pre-wrap' }}>
                      {message.content}
                    </p>
                    {message.citations?.length > 0 && (
                      <ul className="text-sm mb-0 ps-3">
                        {message.citations.map((citation) => (
                          <li key={citation.chunkId}>
                            {citation.title} · {citation.sourceFileName} v{citation.sourceVersion} ·{' '}
                            {citation.visibility.toLowerCase()} ·{' '}
                            {Math.round(citation.similarity * 100)}% match
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                ))}
                {!messages.length && (
                  <p className="text-secondary">
                    Create a session and ask a question about your organization’s indexed knowledge.
                  </p>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <form className="flex grow flex-col sm:flex-row gap-2" onSubmit={sendMessage}>
                  <label className="sr-only" htmlFor="ai-question">
                    Question for agent assist
                  </label>
                  <textarea
                    className="hf-input"
                    id="ai-question"
                    maxLength={3000}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="Ask a knowledge question…"
                    required
                    rows={2}
                    value={draft}
                  />
                  <button
                    className="hf-button hf-button-primary"
                    disabled={busy || !activeId || !config?.enabled}
                    type="submit"
                  >
                    {busy ? 'Working…' : 'Ask'}
                  </button>
                </form>
                <button
                  className="hf-button hf-button-outline-secondary"
                  disabled={busy || !activeId || !config?.enabled || messages.length === 0}
                  onClick={() => void summarize()}
                  type="button"
                >
                  Summarize
                </button>
              </div>
              <p className="text-sm text-secondary mt-2 mb-0">
                Suggestions are never sent to customers. Verify citations and review the answer
                before use.
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
