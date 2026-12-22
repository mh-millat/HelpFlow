'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, getApiHealth, getApiReadiness } from '@helpflow/shared';
import type { ApiReadinessResponse } from '@helpflow/shared';

type ConnectionState = 'loading' | 'connected' | 'unavailable';

const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export function ApiConnectionPanel() {
  const [connection, setConnection] = useState<ConnectionState>('loading');
  const [readiness, setReadiness] = useState<ApiReadinessResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  const checkApi = useCallback(async () => {
    setConnection('loading');
    setErrorMessage(null);
    try {
      await getApiHealth(apiBaseUrl);
      setConnection('connected');
      try {
        setReadiness(await getApiReadiness(apiBaseUrl));
      } catch {
        setReadiness(null);
      }
      setCheckedAt(new Date().toLocaleTimeString());
    } catch (error) {
      setConnection('unavailable');
      setReadiness(null);
      setErrorMessage(
        error instanceof ApiClientError
          ? error.message
          : 'The API could not be reached. Check the local services and try again.',
      );
      setCheckedAt(new Date().toLocaleTimeString());
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function loadApiStatus() {
      try {
        await getApiHealth(apiBaseUrl);
        const currentReadiness = await getApiReadiness(apiBaseUrl).catch(() => null);
        if (!active) return;
        setReadiness(currentReadiness);
        setCheckedAt(new Date().toLocaleTimeString());
        setConnection('connected');
      } catch (error) {
        if (!active) return;
        setReadiness(null);
        setErrorMessage(
          error instanceof ApiClientError
            ? error.message
            : 'The API could not be reached. Check the local services and try again.',
        );
        setCheckedAt(new Date().toLocaleTimeString());
        setConnection('unavailable');
      }
    }

    void loadApiStatus();
    return () => {
      active = false;
    };
  }, []);

  return (
    <section aria-labelledby="runtime-heading" className="panel p-3 lg:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow mb-2">Live service check</p>
          <h2 className="text-xl font-semibold tracking-tight mb-2" id="runtime-heading">
            API and infrastructure
          </h2>
          <p className="mb-0 text-secondary">
            Health and readiness are read from the running NestJS API.
          </p>
        </div>
        <button
          className="hf-button primary-button rounded-xl px-3"
          disabled={connection === 'loading'}
          onClick={() => void checkApi()}
          type="button"
        >
          {connection === 'loading' ? 'Checking…' : 'Check again'}
        </button>
      </div>

      <div aria-live="polite" className="mt-4">
        {connection === 'loading' && (
          <div className="runtime-card flex items-center gap-3 p-3">
            <span aria-hidden="true" className="hf-spinner hf-spinner-sm text-violet-700" />
            <span>Checking the API connection…</span>
          </div>
        )}
        {connection === 'unavailable' && (
          <div className="hf-alert hf-alert-danger mb-0" role="alert">
            <strong>API unavailable.</strong> {errorMessage}
          </div>
        )}
        {connection === 'connected' && (
          <div className="runtime-card p-3">
            <p className="flex items-center gap-2 mb-1 font-semibold">
              <span aria-hidden="true" className="status-dot" />
              API reachable
            </p>
            <p className="mb-3 text-sm text-secondary">Checked at {checkedAt}</p>
            {readiness ? (
              <div className="grid grid-cols-12 gap-3">
                <ServiceCheck label="PostgreSQL" state={readiness.checks.database} />
                <ServiceCheck label="Redis" state={readiness.checks.redis} />
                <div className="col-span-12">
                  <p
                    className={`mb-0 font-semibold ${readiness.status === 'ready' ? 'text-emerald-700' : 'text-red-700'}`}
                  >
                    Application readiness:{' '}
                    {readiness.status === 'ready' ? 'Ready' : 'Waiting for dependencies'}
                  </p>
                </div>
              </div>
            ) : (
              <p className="mb-0 text-secondary">
                The API answered, but its readiness check could not be read.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function ServiceCheck({ label, state }: { label: string; state: 'ok' | 'unavailable' }) {
  return (
    <div className="sm:col-span-6">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className={`status-dot${state === 'ok' ? '' : ' unavailable'}`} />
        <span className="font-semibold">{label}</span>
        <span className="ms-auto text-secondary">
          {state === 'ok' ? 'Connected' : 'Unavailable'}
        </span>
      </div>
    </div>
  );
}
