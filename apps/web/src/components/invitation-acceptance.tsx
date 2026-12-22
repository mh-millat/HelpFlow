'use client';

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
    <main className="auth-layout container-fluid d-flex align-items-center justify-content-center p-3 p-md-5">
      <section className="auth-card panel p-4 p-md-5">
        <Link className="d-flex align-items-center gap-2 mb-4" href="/">
          <span className="brand-mark">H</span>
          <span className="brand-name">HelpFlow</span>
        </Link>
        <p className="eyebrow">Organization invitation</p>
        <h1 className="h2">Join a workspace</h1>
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
          <div className="d-flex flex-wrap gap-2">
            <button
              className="btn primary-button"
              disabled={state === 'busy'}
              onClick={() => void finish('accept')}
              type="button"
            >
              {state === 'busy' ? 'Working…' : 'Accept invitation'}
            </button>
            <button
              className="btn btn-outline-secondary"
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
          <Link className="btn primary-button" href="/workspace">
            Open workspace
          </Link>
        )}
      </section>
    </main>
  );
}
