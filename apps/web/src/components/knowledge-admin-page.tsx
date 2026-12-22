'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { SafeMarkdown } from './safe-markdown';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Role = 'OWNER' | 'ADMIN' | 'SUPERVISOR' | 'AGENT' | 'VIEWER' | 'CUSTOMER';
type Organization = { id: string; name: string; slug: string; role: Role };
type Category = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  position: number;
};
type Tag = { id: string; name: string; slug: string };
type Version = { id: string; version: number; title: string; createdAt: string };
type Source = {
  id: string;
  version: number;
  fileName: string;
  mediaType: string;
  byteSize: number;
  status: string;
  attempts: number;
  lastError: string | null;
};
type Article = {
  id: string;
  title: string;
  slug: string;
  summary: string;
  content: string;
  visibility: 'PUBLIC' | 'PRIVATE';
  locale: string;
  translationGroupId: string;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  categoryId: string | null;
  category: Category | null;
  tags: Array<{ tag: Tag }>;
  updatedAt: string;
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

export function KnowledgeAdminPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [articles, setArticles] = useState<Article[]>([]);
  const [selected, setSelected] = useState<Article | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [visibility, setVisibility] = useState('');
  const [sortBy, setSortBy] = useState('updatedAt');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [draftContent, setDraftContent] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const active = organizations.find((organization) => organization.id === organizationId);
  const canManage = active?.role === 'OWNER' || active?.role === 'ADMIN';
  const root = `/api/v1/organizations/${organizationId}/knowledge`;

  const loadOrganizations = useCallback(async () => {
    try {
      const result = await request<{ organizations: Organization[] }>('/api/v1/organizations');
      const staff = result.organizations.filter((organization) => organization.role !== 'CUSTOMER');
      setOrganizations(staff);
      setOrganizationId((current) => current || staff[0]?.id || '');
      if (!staff.length)
        setError(
          'Knowledge management requires organization membership. Public help centers remain available by organization link.',
        );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load organizations.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadArticles = useCallback(
    async (next?: string | null) => {
      if (!organizationId) return;
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ limit: '25', sortBy, sortOrder: 'desc' });
        if (query.trim()) params.set('q', query.trim());
        if (status) params.set('status', status);
        if (visibility) params.set('visibility', visibility);
        if (next) params.set('cursor', next);
        const result = await request<{ articles: Article[]; nextCursor: string | null }>(
          `${root}/articles?${params}`,
        );
        setArticles((current) => (next ? [...current, ...result.articles] : result.articles));
        setNextCursor(result.nextCursor);
        if (!next) setSelected(null);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not load articles.');
      } finally {
        setLoading(false);
      }
    },
    [organizationId, query, root, sortBy, status, visibility],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void loadOrganizations(), 0);
    return () => window.clearTimeout(timer);
  }, [loadOrganizations]);
  useEffect(() => {
    if (!organizationId) return;
    const timer = window.setTimeout(() => {
      void loadArticles();
      void request<{ categories: Category[] }>(`${root}/categories`)
        .then((result) => setCategories(result.categories))
        .catch((cause: unknown) =>
          setError(cause instanceof Error ? cause.message : 'Could not load categories.'),
        );
      void request<{ tags: Tag[] }>(`${root}/tags`)
        .then((result) => setTags(result.tags))
        .catch((cause: unknown) =>
          setError(cause instanceof Error ? cause.message : 'Could not load tags.'),
        );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadArticles, organizationId, root]);

  async function selectArticle(article: Article) {
    setError('');
    try {
      const [detail, history, sourceList] = await Promise.all([
        request<{ article: Article }>(`${root}/articles/${article.id}/preview`),
        request<{ versions: Version[] }>(`${root}/articles/${article.id}/versions`),
        request<
          {
            id: string;
            version: number;
            fileName: string;
            mediaType: string;
            byteSize: number;
            status: string;
            attempts: number;
            lastError: string | null;
          }[]
        >(`${root}/articles/${article.id}/sources`),
      ]);
      setSelected(detail.article);
      setVersions(history.versions);
      setSources(sourceList);
      setDraftContent(detail.article.content);
      setPreview(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load article preview.');
    }
  }

  async function uploadSource(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const form = event.currentTarget;
    const file = new FormData(form).get('file');
    if (!(file instanceof File)) return;
    const body = new FormData();
    body.set('file', file);
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${api}${root}/articles/${selected.id}/sources`, {
        method: 'POST',
        credentials: 'include',
        body,
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) throw new Error(data.message ?? 'Could not upload source file.');
      setSources(await request<Source[]>(`${root}/articles/${selected.id}/sources`));
      setNotice('Source uploaded. Indexing will run in the background.');
      form.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not upload source file.');
    } finally {
      setBusy(false);
    }
  }

  async function saveArticle(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const body = {
        title: data.get('title'),
        slug: data.get('slug'),
        summary: data.get('summary'),
        content: data.get('content'),
        visibility: data.get('visibility'),
        locale: data.get('locale') || 'en',
        translationGroupId: data.get('translationGroupId') || undefined,
        categoryId: data.get('categoryId') || null,
        tagIds: data.getAll('tagIds'),
      };
      const result = await request<{ article: Article }>(
        selected ? `${root}/articles/${selected.id}` : `${root}/articles`,
        {
          method: selected ? 'PATCH' : 'POST',
          body: JSON.stringify(body),
        },
      );
      setSelected(result.article);
      setDraftContent(result.article.content);
      setNotice(
        selected
          ? 'Draft saved. Published articles return to draft after edits.'
          : 'Draft created.',
      );
      await loadArticles();
      setSelected(result.article);
      const history = await request<{ versions: Version[] }>(
        `${root}/articles/${result.article.id}/versions`,
      );
      setVersions(history.versions);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save article.');
    } finally {
      setBusy(false);
    }
  }

  async function lifecycle(action: 'publish' | 'archive' | 'delete') {
    if (!selected) return;
    if (action === 'delete' && !window.confirm(`Delete “${selected.title}” and its versions?`))
      return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (action === 'delete') {
        await request(`${root}/articles/${selected.id}`, { method: 'DELETE' });
        setSelected(null);
        setNotice('Article deleted.');
      } else {
        const result = await request<{ article: Article }>(
          `${root}/articles/${selected.id}/${action}`,
          { method: 'POST' },
        );
        setSelected(result.article);
        setNotice(action === 'publish' ? 'Article published.' : 'Article archived.');
      }
      await loadArticles();
      if (action !== 'delete') await selectArticle(selected);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not ${action} article.`);
    } finally {
      setBusy(false);
    }
  }

  async function createNamedItem(
    event: React.FormEvent<HTMLFormElement>,
    kind: 'categories' | 'tags',
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError('');
    try {
      await request(`${root}/${kind}`, {
        method: 'POST',
        body: JSON.stringify({
          name: data.get('name'),
          slug: data.get('slug') || undefined,
          ...(kind === 'categories' ? { description: data.get('description') } : {}),
        }),
      });
      form.reset();
      if (kind === 'categories')
        setCategories((await request<{ categories: Category[] }>(`${root}/categories`)).categories);
      else setTags((await request<{ tags: Tag[] }>(`${root}/tags`)).tags);
      setNotice(`${kind === 'categories' ? 'Category' : 'Tag'} created.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create item.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteNamedItem(kind: 'categories' | 'tags', id: string) {
    setBusy(true);
    setError('');
    try {
      await request(`${root}/${kind}/${id}`, { method: 'DELETE' });
      if (kind === 'categories')
        setCategories((current) => current.filter((item) => item.id !== id));
      else setTags((current) => current.filter((item) => item.id !== id));
      setNotice(`${kind === 'categories' ? 'Category' : 'Tag'} deleted.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete item.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell min-vh-100 d-flex flex-column flex-md-row">
      <aside className="sidebar d-flex flex-column p-3 p-lg-4">
        <Link className="d-flex align-items-center gap-2 mb-4" href="/workspace">
          <span className="brand-mark">H</span>
          <span className="brand-name">HelpFlow</span>
        </Link>
        <nav aria-label="Workspace" className="sidebar-nav d-grid gap-2">
          <Link className="sidebar-link p-2" href="/workspace">
            Workspace
          </Link>
          <Link className="sidebar-link p-2" href="/customers">
            Customers
          </Link>
          <Link className="sidebar-link p-2" href="/inbox">
            Shared inbox
          </Link>
          <Link className="sidebar-link p-2" href="/ai-assistant">
            Agent assist
          </Link>
          <span aria-current="page" className="sidebar-link active p-2">
            Knowledge base
          </span>
        </nav>
      </aside>
      <main className="main-content flex-grow-1 p-3 p-lg-4">
        <header className="topbar d-flex flex-wrap align-items-center justify-content-between gap-3 rounded-4 px-3 px-lg-4 py-3">
          <div>
            <p className="eyebrow mb-1">Self-service content</p>
            <h1 className="page-title mb-0">Knowledge base</h1>
          </div>
          <label className="form-label mb-0">
            Organization
            <select
              className="form-select mt-1"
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
          {active && (
            <Link className="btn btn-outline-primary" href={`/help/${active.slug}`} target="_blank">
              Open help center
            </Link>
          )}
          {canManage && (
            <button
              className="btn btn-primary"
              onClick={() => {
                setSelected(null);
                setDraftContent('');
                setPreview(false);
              }}
              type="button"
            >
              New article
            </button>
          )}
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
        <div className="row g-3 mt-1">
          <section className="col-12 col-xl-5" aria-labelledby="articles-heading">
            <div className="panel p-3 p-lg-4">
              <h2 className="h4" id="articles-heading">
                Articles
              </h2>
              <form
                className="row g-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void loadArticles();
                }}
              >
                <label className="col-12">
                  <span className="visually-hidden">Search articles</span>
                  <input
                    className="form-control"
                    maxLength={180}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search titles and content"
                    value={query}
                  />
                </label>
                <label className="col-6">
                  <span className="visually-hidden">Filter status</span>
                  <select
                    aria-label="Filter status"
                    className="form-select"
                    onChange={(event) => setStatus(event.target.value)}
                    value={status}
                  >
                    <option value="">Any status</option>
                    <option>DRAFT</option>
                    <option>PUBLISHED</option>
                    <option>ARCHIVED</option>
                  </select>
                </label>
                <label className="col-6">
                  <span className="visually-hidden">Filter visibility</span>
                  <select
                    aria-label="Filter visibility"
                    className="form-select"
                    onChange={(event) => setVisibility(event.target.value)}
                    value={visibility}
                  >
                    <option value="">Any visibility</option>
                    <option>PUBLIC</option>
                    <option>PRIVATE</option>
                  </select>
                </label>
                <label className="col-6">
                  <span className="visually-hidden">Sort articles</span>
                  <select
                    aria-label="Sort articles"
                    className="form-select"
                    onChange={(event) => setSortBy(event.target.value)}
                    value={sortBy}
                  >
                    <option value="updatedAt">Recently updated</option>
                    <option value="publishedAt">Publication date</option>
                    <option value="title">Title</option>
                  </select>
                </label>
              </form>
              {loading ? (
                <p className="text-secondary mt-3" role="status">
                  Loading articles…
                </p>
              ) : articles.length === 0 ? (
                <p className="text-secondary mt-3">No articles match these filters.</p>
              ) : (
                <div className="list-group mt-3">
                  {articles.map((article) => (
                    <button
                      className={`list-group-item list-group-item-action ${selected?.id === article.id ? 'active' : ''}`}
                      key={article.id}
                      onClick={() => void selectArticle(article)}
                      type="button"
                    >
                      <span className="fw-semibold d-block">{article.title}</span>
                      <span className="small">
                        {article.status} · {article.visibility} ·{' '}
                        {article.category?.name ?? 'Uncategorized'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {nextCursor && (
                <button
                  className="btn btn-outline-secondary mt-3"
                  disabled={loading}
                  onClick={() => void loadArticles(nextCursor)}
                  type="button"
                >
                  Load more
                </button>
              )}
            </div>
            <div className="panel p-3 p-lg-4 mt-3">
              <h2 className="h5">Categories and tags</h2>
              {canManage && (
                <>
                  <form
                    className="d-flex gap-2 mb-3"
                    onSubmit={(event) => void createNamedItem(event, 'categories')}
                  >
                    <input
                      aria-label="New category name"
                      className="form-control"
                      maxLength={80}
                      name="name"
                      placeholder="New category"
                      required
                    />
                    <button className="btn btn-outline-primary" disabled={busy} type="submit">
                      Add
                    </button>
                  </form>
                  <form
                    className="d-flex gap-2 mb-3"
                    onSubmit={(event) => void createNamedItem(event, 'tags')}
                  >
                    <input
                      aria-label="New tag name"
                      className="form-control"
                      maxLength={40}
                      name="name"
                      placeholder="New tag"
                      required
                    />
                    <button className="btn btn-outline-primary" disabled={busy} type="submit">
                      Add
                    </button>
                  </form>
                </>
              )}
              <div className="d-flex flex-wrap gap-2">
                {categories.map((item) => (
                  <span className="badge text-bg-light" key={item.id}>
                    {item.name}
                    {canManage && (
                      <button
                        aria-label={`Delete ${item.name} category`}
                        className="btn-close ms-2"
                        onClick={() => void deleteNamedItem('categories', item.id)}
                        type="button"
                      />
                    )}
                  </span>
                ))}
                {tags.map((item) => (
                  <span className="badge text-bg-secondary" key={item.id}>
                    {item.name}
                    {canManage && (
                      <button
                        aria-label={`Delete ${item.name} tag`}
                        className="btn-close btn-close-white ms-2"
                        onClick={() => void deleteNamedItem('tags', item.id)}
                        type="button"
                      />
                    )}
                  </span>
                ))}
              </div>
            </div>
          </section>
          <section className="col-12 col-xl-7" aria-label="Article editor and preview">
            <div className="panel p-3 p-lg-4">
              {!selected && !canManage ? (
                <p className="text-secondary mb-0">
                  Choose an article to preview it. Only Owners and Admins can create or edit
                  knowledge articles.
                </p>
              ) : selected || canManage ? (
                <>
                  {selected && (
                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                      <div>
                        <span className="badge text-bg-secondary me-2">{selected.status}</span>
                        <span className="badge text-bg-light">{selected.visibility}</span>
                      </div>
                      <div className="d-flex gap-2">
                        {canManage && selected.status !== 'PUBLISHED' && (
                          <button
                            className="btn btn-sm btn-success"
                            disabled={busy}
                            onClick={() => void lifecycle('publish')}
                            type="button"
                          >
                            Publish
                          </button>
                        )}
                        {canManage && selected.status !== 'ARCHIVED' && (
                          <button
                            className="btn btn-sm btn-outline-secondary"
                            disabled={busy}
                            onClick={() => void lifecycle('archive')}
                            type="button"
                          >
                            Archive
                          </button>
                        )}
                        {canManage && (
                          <button
                            className="btn btn-sm btn-outline-danger"
                            disabled={busy}
                            onClick={() => void lifecycle('delete')}
                            type="button"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  {canManage && (
                    <div className="btn-group mb-3">
                      <button
                        aria-pressed={!preview}
                        className={`btn ${preview ? 'btn-outline-primary' : 'btn-primary'}`}
                        onClick={() => setPreview(false)}
                        type="button"
                      >
                        Edit
                      </button>
                      <button
                        aria-pressed={preview}
                        className={`btn ${preview ? 'btn-primary' : 'btn-outline-primary'}`}
                        onClick={() => setPreview(true)}
                        type="button"
                      >
                        Preview
                      </button>
                    </div>
                  )}
                  {preview ? (
                    <article>
                      <h2>{selected?.title ?? 'Draft preview'}</h2>
                      <p className="lead">{selected?.summary}</p>
                      <SafeMarkdown content={draftContent} />
                    </article>
                  ) : canManage ? (
                    <form
                      className="row g-3"
                      key={selected?.id ?? 'new-article'}
                      onSubmit={(event) => void saveArticle(event)}
                    >
                      <label className="col-md-8 form-label">
                        Title
                        <input
                          className="form-control mt-1"
                          defaultValue={selected?.title ?? ''}
                          maxLength={180}
                          minLength={3}
                          name="title"
                          required
                        />
                      </label>
                      <label className="col-md-4 form-label">
                        Slug
                        <input
                          className="form-control mt-1"
                          defaultValue={selected?.slug ?? ''}
                          maxLength={200}
                          name="slug"
                          placeholder="generated-from-title"
                        />
                      </label>
                      <label className="col-12 form-label">
                        Summary
                        <textarea
                          className="form-control mt-1"
                          defaultValue={selected?.summary ?? ''}
                          maxLength={500}
                          name="summary"
                          required
                          rows={2}
                        />
                      </label>
                      <label className="col-md-6 form-label">
                        Visibility
                        <select
                          className="form-select mt-1"
                          defaultValue={selected?.visibility ?? 'PRIVATE'}
                          name="visibility"
                        >
                          <option value="PRIVATE">Private / internal</option>
                          <option value="PUBLIC">Public help center</option>
                        </select>
                      </label>
                      <label className="col-md-6 form-label">
                        Language code
                        <input
                          className="form-control mt-1"
                          defaultValue={selected?.locale ?? 'en'}
                          maxLength={16}
                          name="locale"
                          pattern="[a-z]{2}(-[A-Z]{2})?"
                          title="Use a language code like en, fr, or pt-BR."
                        />
                      </label>
                      {!selected && (
                        <label className="col-md-6 form-label">
                          Translation group UUID{' '}
                          <span className="small text-secondary">
                            Leave blank for a new article family.
                          </span>
                          <input
                            className="form-control mt-1 font-monospace"
                            maxLength={36}
                            name="translationGroupId"
                            placeholder="Optional UUID from another language version"
                          />
                        </label>
                      )}
                      <label className="col-md-6 form-label">
                        Category
                        <select
                          className="form-select mt-1"
                          defaultValue={selected?.categoryId ?? ''}
                          name="categoryId"
                        >
                          <option value="">Uncategorized</option>
                          {categories.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="col-12 form-label">
                        Tags
                        <select
                          className="form-select mt-1"
                          defaultValue={selected?.tags.map(({ tag }) => tag.id) ?? []}
                          multiple
                          name="tagIds"
                          size={Math.min(4, Math.max(tags.length, 2))}
                        >
                          {tags.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="col-12 form-label">
                        Article content{' '}
                        <span className="small text-secondary">
                          Safe Markdown: headings, lists, quotes, bold, italic, code, and
                          HTTPS/email links. Raw HTML is removed.
                        </span>
                        <textarea
                          className="form-control font-monospace mt-1"
                          defaultValue={selected?.content ?? ''}
                          maxLength={30000}
                          name="content"
                          onChange={(event) => setDraftContent(event.target.value)}
                          required
                          rows={14}
                        />
                      </label>
                      <div className="col-12">
                        <button className="btn btn-primary" disabled={busy} type="submit">
                          {busy ? 'Saving…' : selected ? 'Save changes' : 'Create draft'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <article>
                      <h2>{selected?.title}</h2>
                      <p className="lead">{selected?.summary}</p>
                      <SafeMarkdown content={draftContent} />
                    </article>
                  )}
                  {selected && (
                    <section
                      className="mt-4 border-top pt-3"
                      aria-labelledby="source-files-heading"
                    >
                      <h3 className="h5" id="source-files-heading">
                        Source files
                      </h3>
                      {canManage && (
                        <form className="d-flex flex-wrap gap-2 mb-3" onSubmit={uploadSource}>
                          <label className="form-label mb-0">
                            Upload TXT, Markdown, or CSV (up to 2 MiB)
                            <input
                              accept=".txt,.md,.csv,text/plain,text/markdown,text/csv"
                              className="form-control"
                              disabled={busy}
                              name="file"
                              required
                              type="file"
                            />
                          </label>
                          <button
                            className="btn btn-outline-primary align-self-end"
                            disabled={busy}
                            type="submit"
                          >
                            Upload source
                          </button>
                        </form>
                      )}
                      {sources.length ? (
                        <ul className="list-group list-group-flush">
                          {sources.map((source) => (
                            <li className="list-group-item px-0" key={source.id}>
                              <span className="fw-semibold">
                                v{source.version} · {source.fileName}
                              </span>
                              <span className="ms-2 badge text-bg-secondary">{source.status}</span>
                              <span className="d-block small text-secondary">
                                {source.byteSize} bytes · {source.attempts} attempts
                                {source.lastError ? ` · ${source.lastError}` : ''}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-secondary mb-0">No source files uploaded.</p>
                      )}
                    </section>
                  )}
                  {selected && (
                    <details className="mt-4">
                      <summary className="fw-semibold">Version history ({versions.length})</summary>
                      <ol className="list-group list-group-flush mt-2">
                        {versions.map((version) => (
                          <li className="list-group-item px-0" key={version.id}>
                            Version {version.version}: {version.title}
                            <span className="d-block small text-secondary">
                              {new Date(version.createdAt).toLocaleString()}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </details>
                  )}
                </>
              ) : (
                <p className="text-secondary mb-0">Select an article to preview it.</p>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
