'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';

export function InvitationAcceptance() {
  const hash = useSyncExternalStore(
    (callback) => {
      window.addEventListener('hashchange', callback);
      return () => window.removeEventListener('hashchange', callback);
    },
    () => window.location.hash,
    () => '',
  );
  const token = new URLSearchParams(hash.slice(1)).get('token') ?? '';
  const [state, setState] = useState<'busy' | 'done' | 'error' | null>(null);
  const [message, setMessage] = useState('');
  async function finish(action: 'accept' | 'reject') {
    setState('busy');
    setMessage('');
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}/api/v1/invitations/${action === 'accept' ? 'accept' : 'reject'}`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ token }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) throw new Error(payload.message ?? 'The invitation could not be accepted.');
      setState('done');
      setMessage(
        action === 'accept'
          ? 'Invitation accepted. Your workspace is now available.'
          : 'Invitation declined.',
      );
    } catch (cause) {
      setState('error');
      setMessage(cause instanceof Error ? cause.message : 'The invitation could not be accepted.');
    }
  }
  return (
    <main className="auth-layout w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-center py-6 md:py-10">
      <section className="auth-card panel p-4 md:p-5">
        <Link className="inline-flex items-center gap-2.5 mb-4" href="/">
          <Image
            alt="HelpFlow"
            className="h-7 w-7 shrink-0 rounded-md object-contain"
            height={28}
            src="/images/logo.png"
            width={28}
          />
          <span className="brand-name">HelpFlow</span>
        </Link>
        <p className="eyebrow">Organization invitation</p>
        <h1 className="text-2xl font-bold tracking-tight">Join a workspace</h1>
        <p
          aria-live="polite"
          className={
            state === 'error' || !token
              ? 'alert alert-danger'
              : state === 'done'
                ? 'alert alert-success'
                : 'text-secondary'
          }
          role={state === 'error' || !token ? 'alert' : 'status'}
        >
          {state === 'done' || state === 'error'
            ? message
            : token
              ? 'Review this invitation and choose whether to join.'
              : 'The invitation link is missing its token.'}
        </p>
        {token && state !== 'done' && state !== 'error' ? (
          <div className="flex flex-wrap gap-2">
            <button
              className="hf-button primary-button"
              disabled={state === 'busy'}
              onClick={() => void finish('accept')}
              type="button"
            >
              {state === 'busy' ? 'Working…' : 'Accept invitation'}
            </button>
            <button
              className="hf-button-outline-secondary"
              disabled={state === 'busy'}
              onClick={() => void finish('reject')}
              type="button"
            >
              Decline invitation
            </button>
          </div>
        ) : null}
        {state === 'error' && (
          <p>
            <Link href="/login">Sign in to the invited account</Link>, then reopen this link.
          </p>
        )}
        {state === 'done' && message.includes('accepted') && (
          <Link className="hf-button primary-button" href="/workspace">
            Open workspace
          </Link>
        )}
      </section>
    </main>
  );
}
