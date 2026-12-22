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
    <main className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      <header className="text-center mb-4 lg:mb-5">
        <Link className="text-sm no-underline" href="/">
          HelpFlow
        </Link>
        <p className="eyebrow mt-3 mb-1">Help center</p>
        <h1 className="text-4xl font-semibold tracking-tight font-semibold">{organizationName}</h1>
        <p className="text-secondary">Browse answers and guides from the support team.</p>
        <form
          className="grid grid-cols-12 gap-2 justify-center mt-3"
          onSubmit={(event) => {
            event.preventDefault();
            void load();
          }}
        >
          <label className="sr-only" htmlFor="help-search">
            Search help articles
          </label>
          <input
            className="hf-input-lg"
            id="help-search"
            maxLength={180}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search help articles"
            style={{ maxWidth: 680 }}
            value={query}
          />
        </form>
        <label className="text-sm text-secondary mt-3">
          Sort by{' '}
          <select
            aria-label="Sort articles"
            className="hf-select-sm inline-block ms-2"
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
          <label className="text-sm text-secondary ms-3">
            Language{' '}
            <select
              aria-label="Article language"
              className="hf-select-sm inline-block ms-2"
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
      <nav aria-label="Article categories" className="flex flex-wrap justify-center gap-2 mb-4">
        <button
          className={`hf-button hf-button-sm ${category ? 'hf-button-outline-primary' : 'hf-button-primary'}`}
          onClick={() => setCategory('')}
          type="button"
        >
          All articles
        </button>
        {categories.map((item) => (
          <button
            className={`hf-button hf-button-sm ${category === item.slug ? 'hf-button-primary' : 'hf-button-outline-primary'}`}
            key={item.id}
            onClick={() => setCategory(category === item.slug ? '' : item.slug)}
            type="button"
          >
            {item.name}
          </button>
        ))}
        {tag && (
          <button
            className="hf-button-sm hf-button-outline-secondary"
            onClick={() => setTag('')}
            type="button"
          >
            Clear tag: {tag}
          </button>
        )}
      </nav>
      {error && (
        <div className="hf-alert-danger" role="alert">
          {error}
        </div>
      )}
      {loading && articles.length === 0 ? (
        <p className="text-center text-secondary" role="status">
          Loading articles…
        </p>
      ) : articles.length === 0 ? (
        <div className="panel p-4 text-center">
          <h2 className="text-lg font-semibold tracking-tight">No articles found</h2>
          <p className="text-secondary mb-0">Try a different search or category.</p>
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-3">
          {articles.map((article) => (
            <article className="col-span-12" key={article.id}>
              <div className="panel p-3 md:p-4 h-full">
                <div className="flex flex-wrap gap-2 items-center mb-2">
                  <span className="hf-badge bg-slate-100 text-slate-700">
                    {article.category?.name ?? 'Guide'}
                  </span>
                  {article.tags.map(({ tag: item }) => (
                    <button
                      className="hf-badge border-0 bg-slate-600 text-white"
                      key={item.id}
                      onClick={() => setTag(item.slug)}
                      type="button"
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
                <h2 className="text-xl font-semibold tracking-tight">
                  <Link
                    className="no-underline"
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
            className="hf-button-outline-primary"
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
