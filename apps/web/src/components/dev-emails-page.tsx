'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

type DevEmailItem = {
  id: string;
  to: string;
  subject: string;
  text: string;
  actionUrl: string | null;
  createdAt: string;
};

type DevEmailsResponse = {
  enabled: boolean;
  email: string | null;
  emails: DevEmailItem[];
};

export function DevEmailsPage() {
  const [data, setData] = useState<DevEmailsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`${api}/api/v1/auth/dev-emails`, {
        credentials: 'include',
      });
      if (response.status === 404) {
        setError('Local email preview is disabled in production.');
        setData(null);
        return;
      }
      if (!response.ok) {
        throw new Error('Could not load local development emails.');
      }
      setData((await response.json()) as DevEmailsResponse);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load local development emails.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  return (
    <main className="auth-layout w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-center py-6 md:py-10">
      <section aria-labelledby="dev-emails-title" className="panel p-4 md:p-6 w-full max-w-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <Image
              alt="HelpFlow"
              className="h-7 w-7 shrink-0 rounded-md object-contain"
              height={28}
              src="/images/logo.png"
              width={28}
            />
            <div>
              <p className="eyebrow mb-0.5">Local development only</p>
              <h1 className="text-2xl font-bold tracking-tight mb-0" id="dev-emails-title">
                Local email preview
              </h1>
            </div>
          </div>
          <button
            className="hf-button hf-button-outline-primary"
            disabled={loading}
            onClick={() => void load()}
            type="button"
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
        <p className="text-secondary text-sm mb-4">
          Shows only emails sent to the address you submitted in this browser session via the local
          development sink. Disabled in production.
        </p>
        {error && (
          <div className="hf-alert hf-alert-danger mb-4" role="alert">
            {error}
          </div>
        )}
        {!loading && !error && data && !data.email && (
          <div className="hf-alert hf-alert-info mb-4" role="status">
            No email address is scoped to this browser session yet. Register or request a password
            reset in this browser first, then refresh.
          </div>
        )}
        {!loading && !error && data?.email && (
          <p className="text-sm mb-4">
            Scoped recipient: <strong>{data.email}</strong>
          </p>
        )}
        {!loading && !error && data?.email && data.emails.length === 0 && (
          <div className="hf-alert hf-alert-secondary mb-4" role="status">
            No emails were found in the local sink for {data.email}. If the account is already
            verified or inactive, no new verification email is issued.
          </div>
        )}
        <div className="flex flex-col gap-3">
          {data?.emails.map((item) => (
            <article className="border rounded-xl p-4" key={item.id}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h2 className="text-base font-semibold mb-0">{item.subject}</h2>
                <span className="text-xs text-secondary">
                  {item.createdAt ? new Date(item.createdAt).toLocaleString() : ''}
                </span>
              </div>
              <p className="text-xs text-secondary mb-2">To: {item.to}</p>
              <p className="text-sm whitespace-pre-wrap break-all mb-3">{item.text}</p>
              {item.actionUrl && (
                <a
                  className="hf-button primary-button inline-block rounded-xl px-4 py-2"
                  href={item.actionUrl}
                >
                  Open verification / action link
                </a>
              )}
            </article>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap gap-3 text-sm">
          <Link href="/register">Back to registration</Link>
          <Link href="/login">Sign in</Link>
        </div>
      </section>
    </main>
  );
}
