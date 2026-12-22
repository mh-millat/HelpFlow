'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { SafeMarkdown } from './safe-markdown';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Article = {
  title: string;
  slug: string;
  locale: string;
  summary: string;
  content: string;
  updatedAt: string;
  category: { name: string; slug: string } | null;
  tags: Array<{ tag: { id: string; name: string; slug: string } }>;
  feedbackCounts: { helpful: number; notHelpful: number };
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    ...init,
    cache: 'no-store',
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const payload = (await response.json().catch(() => ({}))) as { message?: string | string[] };
  if (!response.ok)
    throw new Error(
      Array.isArray(payload.message)
        ? payload.message.join(', ')
        : (payload.message ?? 'Could not load the article.'),
    );
  return payload as T;
}

function voterId() {
  const key = 'helpflow-knowledge-voter';
  const existing = window.localStorage.getItem(key);
  if (existing) return existing;
  const created = window.crypto.randomUUID();
  window.localStorage.setItem(key, created);
  return created;
}

export function PublicKnowledgeArticle({ initialLocale = 'en' }: { initialLocale?: string }) {
  const params = useParams<{ organizationSlug: string; articleSlug: string }>();
  const { organizationSlug, articleSlug } = params;
  const [organizationName, setOrganizationName] = useState('Help Center');
  const [article, setArticle] = useState<Article | null>(null);
  const locale = initialLocale;
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    void request<{ organization: { name: string }; article: Article }>(
      `/api/v1/public/organizations/${organizationSlug}/knowledge/articles/${articleSlug}?locale=${locale}`,
    )
      .then((result) => {
        if (!active) return;
        setOrganizationName(result.organization.name);
        setArticle(result.article);
      })
      .catch((cause: unknown) => {
        if (active)
          setError(cause instanceof Error ? cause.message : 'Could not load the article.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [articleSlug, locale, organizationSlug]);

  async function vote(helpful: boolean) {
    if (!article) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(
        `/api/v1/public/organizations/${organizationSlug}/knowledge/articles/${article.slug}/feedback?locale=${locale}`,
        {
          method: 'POST',
          body: JSON.stringify({ voterId: voterId(), helpful }),
        },
      );
      setNotice('Thanks for your feedback.');
      setArticle({
        ...article,
        feedbackCounts: {
          ...article.feedbackCounts,
          [helpful ? 'helpful' : 'notHelpful']:
            article.feedbackCounts[helpful ? 'helpful' : 'notHelpful'] + 1,
        },
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not submit feedback.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      <Link className="text-sm no-underline" href={`/help/${organizationSlug}`}>
        ← {organizationName} help center
      </Link>
      {loading ? (
        <p className="text-secondary mt-4" role="status">
          Loading article…
        </p>
      ) : error && !article ? (
        <div className="hf-alert-danger mt-4" role="alert">
          {error}
        </div>
      ) : article ? (
        <article className="panel p-3 md:p-5 mt-4">
          {article.category && (
            <Link
              className="hf-badge bg-slate-100 text-slate-700 no-underline mb-3"
              href={`/help/${organizationSlug}?category=${article.category.slug}`}
            >
              {article.category.name}
            </Link>
          )}
          <h1 className="text-3xl font-semibold tracking-tight font-semibold">{article.title}</h1>
          <p className="text-lg leading-relaxed text-secondary">{article.summary}</p>
          <p className="text-sm text-secondary">
            Updated {new Date(article.updatedAt).toLocaleDateString()}
          </p>
          <hr />
          <SafeMarkdown content={article.content} />
          {article.tags.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-4">
              {article.tags.map(({ tag }) => (
                <Link
                  className="hf-badge bg-slate-600 text-white no-underline"
                  href={`/help/${organizationSlug}?tag=${tag.slug}`}
                  key={tag.id}
                >
                  {tag.name}
                </Link>
              ))}
            </div>
          )}
          <section aria-labelledby="article-feedback" className="border-t mt-5 pt-4 text-center">
            <h2 className="text-lg font-semibold tracking-tight" id="article-feedback">
              Was this article helpful?
            </h2>
            <p className="text-sm text-secondary">
              {article.feedbackCounts.helpful} found this helpful
            </p>
            {notice ? (
              <p className="text-emerald-700" role="status">
                {notice}
              </p>
            ) : (
              <div className="flex justify-center gap-2">
                <button
                  className="hf-button-outline-primary"
                  disabled={busy}
                  onClick={() => void vote(true)}
                  type="button"
                >
                  Yes
                </button>
                <button
                  className="hf-button-outline-secondary"
                  disabled={busy}
                  onClick={() => void vote(false)}
                  type="button"
                >
                  No
                </button>
              </div>
            )}
            {error && (
              <p className="text-red-700 mt-2" role="alert">
                {error}
              </p>
            )}
          </section>
          <p className="text-center mt-4 mb-0">
            Still need help?{' '}
            <Link href="/customers">Contact support from your customer portal.</Link>
          </p>
        </article>
      ) : null}
    </main>
  );
}
