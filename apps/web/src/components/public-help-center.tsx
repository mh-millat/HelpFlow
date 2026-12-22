'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Category = { id: string; name: string; slug: string; description: string | null };
type Tag = { id: string; name: string; slug: string };
type Article = {
  id: string;
  title: string;
  slug: string;
  summary: string;
  locale: string;
  category: Category | null;
  tags: Array<{ tag: Tag }>;
};

async function request<T>(path: string): Promise<T> {
  const response = await fetch(`${api}${path}`, { cache: 'no-store' });
  const payload = (await response.json().catch(() => ({}))) as { message?: string | string[] };
  if (!response.ok)
    throw new Error(
      Array.isArray(payload.message)
        ? payload.message.join(', ')
        : (payload.message ?? 'Could not load the help center.'),
    );
  return payload as T;
}

export function PublicHelpCenter({
  initialCategory = '',
  initialTag = '',
  initialLocale = 'en',
}: {
  initialCategory?: string;
  initialTag?: string;
  initialLocale?: string;
}) {
  const params = useParams<{ organizationSlug: string }>();
  const organizationSlug = params.organizationSlug;
  const [organizationName, setOrganizationName] = useState('Help Center');
  const [categories, setCategories] = useState<Category[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(initialCategory);
  const [tag, setTag] = useState(initialTag);
  const [sortBy, setSortBy] = useState('publishedAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [locale, setLocale] = useState(initialLocale);
  const [locales, setLocales] = useState<string[]>(['en']);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(
    async (cursor?: string | null, append = false) => {
      setLoading(true);
      setError('');
      try {
        const categoriesResult = append
          ? null
          : await request<{ organization: { name: string }; categories: Category[] }>(
              `/api/v1/public/organizations/${organizationSlug}/knowledge/categories?locale=${locale}`,
            );
        if (categoriesResult) {
          setOrganizationName(categoriesResult.organization.name);
          setCategories(categoriesResult.categories);
          const available = await request<{ locales: string[] }>(
            `/api/v1/public/organizations/${organizationSlug}/knowledge/locales`,
          );
          setLocales(available.locales.length ? available.locales : ['en']);
        }
        const search = new URLSearchParams({ limit: '20' });
        if (query.trim()) search.set('q', query.trim());
        if (category) search.set('category', category);
        if (tag) search.set('tag', tag);
        search.set('sortBy', sortBy);
        search.set('sortOrder', sortOrder);
        search.set('locale', locale);
        if (cursor) search.set('cursor', cursor);
        const result = await request<{ articles: Article[]; nextCursor: string | null }>(
          `/api/v1/public/organizations/${organizationSlug}/knowledge/articles?${search}`,
        );
        setArticles((current) => (append ? [...current, ...result.articles] : result.articles));
        setNextCursor(result.nextCursor);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not load the help center.');
      } finally {
        setLoading(false);
      }
    },
    [category, locale, organizationSlug, query, sortBy, sortOrder, tag],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  return (
    <main className="container py-4 py-lg-5" style={{ maxWidth: 960 }}>
      <header className="text-center mb-4 mb-lg-5">
        <Link className="small text-decoration-none" href="/">
          HelpFlow
        </Link>
        <p className="eyebrow mt-3 mb-1">Help center</p>
        <h1 className="display-5 fw-semibold">{organizationName}</h1>
        <p className="text-secondary">Browse answers and guides from the support team.</p>
        <form
          className="row g-2 justify-content-center mt-3"
          onSubmit={(event) => {
            event.preventDefault();
            void load();
          }}
        >
          <label className="visually-hidden" htmlFor="help-search">
            Search help articles
          </label>
          <input
            className="form-control form-control-lg"
            id="help-search"
            maxLength={180}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search help articles"
            style={{ maxWidth: 680 }}
            value={query}
          />
        </form>
        <label className="small text-secondary mt-3">
          Sort by{' '}
          <select
            aria-label="Sort articles"
            className="form-select form-select-sm d-inline-block ms-2"
            onChange={(event) => {
              const [field, direction] = event.target.value.split(':');
              setSortBy(field ?? 'publishedAt');
              setSortOrder(direction ?? 'desc');
            }}
            style={{ width: 'auto' }}
            value={`${sortBy}:${sortOrder}`}
          >
            <option value="publishedAt:desc">Recently published</option>
            <option value="title:asc">Title A–Z</option>
            <option value="title:desc">Title Z–A</option>
          </select>
        </label>
        {locales.length > 1 && (
          <label className="small text-secondary ms-3">
            Language{' '}
            <select
              aria-label="Article language"
              className="form-select form-select-sm d-inline-block ms-2"
              onChange={(event) => setLocale(event.target.value)}
              style={{ width: 'auto' }}
              value={locale}
            >
              {locales.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>
      <nav
        aria-label="Article categories"
        className="d-flex flex-wrap justify-content-center gap-2 mb-4"
      >
        <button
          className={`btn btn-sm ${category ? 'btn-outline-primary' : 'btn-primary'}`}
          onClick={() => setCategory('')}
          type="button"
        >
          All articles
        </button>
        {categories.map((item) => (
          <button
            className={`btn btn-sm ${category === item.slug ? 'btn-primary' : 'btn-outline-primary'}`}
            key={item.id}
            onClick={() => setCategory(category === item.slug ? '' : item.slug)}
            type="button"
          >
            {item.name}
          </button>
        ))}
        {tag && (
          <button
            className="btn btn-sm btn-outline-secondary"
            onClick={() => setTag('')}
            type="button"
          >
            Clear tag: {tag}
          </button>
        )}
      </nav>
      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}
      {loading && articles.length === 0 ? (
        <p className="text-center text-secondary" role="status">
          Loading articles…
        </p>
      ) : articles.length === 0 ? (
        <div className="panel p-4 text-center">
          <h2 className="h5">No articles found</h2>
          <p className="text-secondary mb-0">Try a different search or category.</p>
        </div>
      ) : (
        <div className="row g-3">
          {articles.map((article) => (
            <article className="col-12" key={article.id}>
              <div className="panel p-3 p-md-4 h-100">
                <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                  <span className="badge text-bg-light">{article.category?.name ?? 'Guide'}</span>
                  {article.tags.map(({ tag: item }) => (
                    <button
                      className="badge border-0 text-bg-secondary"
                      key={item.id}
                      onClick={() => setTag(item.slug)}
                      type="button"
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
                <h2 className="h4">
                  <Link
                    className="text-decoration-none"
                    href={`/help/${organizationSlug}/${article.slug}?locale=${article.locale}`}
                  >
                    {article.title}
                  </Link>
                </h2>
                <p className="text-secondary mb-0">{article.summary}</p>
              </div>
            </article>
          ))}
        </div>
      )}
      {nextCursor && (
        <div className="text-center mt-4">
          <button
            className="btn btn-outline-primary"
            disabled={loading}
            onClick={() => void load(nextCursor, true)}
            type="button"
          >
            {loading ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}
    </main>
  );
}
