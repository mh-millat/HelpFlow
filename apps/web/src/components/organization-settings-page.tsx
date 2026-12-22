'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Organization = { id: string; name: string; role: string };
type Domain = { id: string; domain: string; verifiedAt: string | null; createdAt: string };
type Branding = { name: string; brandColor: string | null };
type OidcSettings = {
  configured: boolean;
  issuer: string | null;
  clientId: string | null;
  enabled: boolean;
  deploymentReady: boolean;
};
type PendingProof = { domain: string; recordName: string; recordValue: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const payload = (await response.json().catch(() => ({}))) as { message?: string | string[] };
  if (!response.ok) {
    const message = Array.isArray(payload.message) ? payload.message.join(', ') : payload.message;
    throw new Error(message ?? 'Request failed.');
  }
  return payload as T;
}

export function OrganizationSettingsPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [branding, setBranding] = useState<Branding | null>(null);
  const [oidc, setOidc] = useState<OidcSettings | null>(null);
  const [oidcIssuer, setOidcIssuer] = useState('');
  const [oidcClientId, setOidcClientId] = useState('');
  const [oidcClientSecret, setOidcClientSecret] = useState('');
  const [oidcEnabled, setOidcEnabled] = useState(false);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [domainDraft, setDomainDraft] = useState('');
  const [proof, setProof] = useState<PendingProof | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const root = `/api/v1/organizations/${organizationId}`;
  const current = organizations.find((item) => item.id === organizationId);
  const loadOrganizations = useCallback(async () => {
    try {
      const result = await request<{ organizations: Organization[] }>('/api/v1/organizations');
      const owned = result.organizations.filter((item) => item.role === 'OWNER');
      setOrganizations(owned);
      setOrganizationId((value) => value || owned[0]?.id || '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load organizations.');
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void loadOrganizations(), 0);
    return () => window.clearTimeout(timer);
  }, [loadOrganizations]);

  const load = useCallback(async () => {
    if (!organizationId) return;
    setError('');
    try {
      const [nextBranding, nextDomains, nextOidc] = await Promise.all([
        request<Branding>(`${root}/branding`),
        request<{ domains: Domain[] }>(`${root}/domains`),
        request<OidcSettings>(`${root}/security/oidc`),
      ]);
      setBranding(nextBranding);
      setDomains(nextDomains.domains);
      setOidc(nextOidc);
      setOidcIssuer(nextOidc.issuer ?? '');
      setOidcClientId(nextOidc.clientId ?? '');
      setOidcEnabled(nextOidc.enabled);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load organization settings.');
    }
  }, [organizationId, root]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function saveBranding(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branding) return;
    setBusy(true);
    setError('');
    try {
      setBranding(
        await request<Branding>(`${root}/branding`, {
          method: 'PATCH',
          body: JSON.stringify({ brandColor: branding.brandColor || null }),
        }),
      );
      setNotice('Organization branding saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save branding.');
    } finally {
      setBusy(false);
    }
  }

  async function addDomain(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await request<PendingProof>(`${root}/domains`, {
        method: 'POST',
        body: JSON.stringify({ domain: domainDraft }),
      });
      setProof(result);
      setDomainDraft('');
      setNotice('Add the DNS TXT record below, then ask HelpFlow to verify it.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add the domain.');
    } finally {
      setBusy(false);
    }
  }

  async function verifyDomain(domainId: string) {
    setBusy(true);
    setError('');
    try {
      await request(`${root}/domains/${domainId}/verify`, { method: 'POST' });
      setNotice(
        'DNS ownership verified. Custom-host routing remains inactive until deployment is configured.',
      );
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'DNS verification failed.');
    } finally {
      setBusy(false);
    }
  }

  async function removeDomain(domain: Domain) {
    if (!window.confirm(`Remove ${domain.domain} from verified organization domains?`)) return;
    setBusy(true);
    setError('');
    try {
      await request(`${root}/domains/${domain.id}`, { method: 'DELETE' });
      setDomains((currentDomains) => currentDomains.filter((item) => item.id !== domain.id));
      if (proof?.domain === domain.domain) setProof(null);
      setNotice('Organization domain removed.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not remove the domain.');
    } finally {
      setBusy(false);
    }
  }

  async function saveOidc(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await request<OidcSettings>(`${root}/security/oidc`, {
        method: 'PATCH',
        body: JSON.stringify({
          issuer: oidcIssuer,
          clientId: oidcClientId,
          clientSecret: oidcClientSecret,
          enabled: oidcEnabled,
        }),
      });
      setOidc(result);
      setOidcClientSecret('');
      setNotice('OIDC settings saved. The client secret is encrypted and cannot be viewed again.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save SSO settings.');
    } finally {
      setBusy(false);
    }
  }

  async function disableOidc() {
    setBusy(true);
    setError('');
    try {
      await request(`${root}/security/oidc/disable`, { method: 'POST' });
      setOidc((currentOidc) => (currentOidc ? { ...currentOidc, enabled: false } : currentOidc));
      setOidcEnabled(false);
      setNotice('Organization SSO disabled.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not disable SSO.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell min-vh-100 d-flex flex-column flex-md-row">
      <aside className="sidebar d-flex flex-column p-3 p-lg-4">
        <Link className="brand-name mb-4" href="/workspace">
          HelpFlow
        </Link>
        <nav aria-label="Main navigation" className="sidebar-nav">
          <Link className="sidebar-link d-block px-3 py-2" href="/workspace">
            Organizations
          </Link>
          <Link className="sidebar-link d-block px-3 py-2 mt-1" href="/security">
            Account security
          </Link>
          {current?.role === 'OWNER' && (
            <Link
              aria-current="page"
              className="sidebar-link active d-block px-3 py-2 mt-1"
              href="/organization-settings"
            >
              Branding and domains
            </Link>
          )}
        </nav>
      </aside>
      <main className="main-content flex-grow-1 p-3 p-lg-4">
        <div className="container-fluid px-0" style={{ maxWidth: 960 }}>
          <header className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
            <div>
              <p className="eyebrow mb-1">Organization controls</p>
              <h1 className="page-title mb-0">Branding and domains</h1>
            </div>
            <label className="form-label mb-0">
              Organization
              <select
                className="form-select"
                value={organizationId}
                onChange={(event) => setOrganizationId(event.target.value)}
              >
                {organizations.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </header>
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
          {!organizations.length && (
            <div className="card p-4">Only organization Owners can manage these settings.</div>
          )}
          {branding && current?.role === 'OWNER' && (
            <>
              <section className="card border-0 shadow-sm p-4 mb-4" aria-labelledby="brand-heading">
                <h2 className="h5" id="brand-heading">
                  Organization accent color
                </h2>
                <p className="text-secondary">
                  This setting stores a validated brand color. Custom logos and public custom-host
                  rendering remain tied to the selected storage and ingress architecture.
                </p>
                <form className="d-flex flex-wrap align-items-end gap-3" onSubmit={saveBranding}>
                  <label className="form-label mb-0">
                    Accent color
                    <input
                      aria-label="Organization accent color"
                      className="form-control form-control-color d-block"
                      type="color"
                      value={branding.brandColor ?? '#5739B7'}
                      onChange={(event) =>
                        setBranding({ ...branding, brandColor: event.target.value })
                      }
                    />
                  </label>
                  <button className="btn btn-primary" disabled={busy} type="submit">
                    Save branding
                  </button>
                </form>
              </section>
              <section className="card border-0 shadow-sm p-4" aria-labelledby="domains-heading">
                <h2 className="h5" id="domains-heading">
                  Verified organization domains
                </h2>
                <p className="text-secondary">
                  Prove domain ownership with DNS TXT. Verification supports future OIDC account
                  linking. It does not activate custom-domain routing or configure SSO.
                </p>
                <form className="row g-2 align-items-end mb-3" onSubmit={addDomain}>
                  <label className="col form-label">
                    Domain
                    <input
                      className="form-control"
                      autoComplete="url"
                      placeholder="support.example.com"
                      value={domainDraft}
                      onChange={(event) => setDomainDraft(event.target.value)}
                      required
                    />
                  </label>
                  <div className="col-auto">
                    <button className="btn btn-primary" disabled={busy} type="submit">
                      Add domain
                    </button>
                  </div>
                </form>
                {proof && (
                  <div className="alert alert-info" role="status">
                    <strong>DNS proof for {proof.domain}</strong>
                    <dl className="row mb-2 mt-2">
                      <dt className="col-sm-3">TXT name</dt>
                      <dd className="col-sm-9">
                        <code>{proof.recordName}</code>
                      </dd>
                      <dt className="col-sm-3">TXT value</dt>
                      <dd className="col-sm-9">
                        <code>{proof.recordValue}</code>
                      </dd>
                    </dl>
                    <p className="small mb-0">
                      The value is shown only after creation. Keep it private until the DNS record
                      is published.
                    </p>
                  </div>
                )}
                {!domains.length && (
                  <p className="text-secondary mb-0">No organization domains have been added.</p>
                )}
                {domains.map((domain) => (
                  <div
                    className="border-top py-3 d-flex flex-wrap align-items-center justify-content-between gap-2"
                    key={domain.id}
                  >
                    <div>
                      <strong>{domain.domain}</strong>
                      <div className="small text-secondary">
                        {domain.verifiedAt
                          ? `Verified ${new Date(domain.verifiedAt).toLocaleString()}`
                          : 'Verification pending'}
                      </div>
                    </div>
                    <div className="d-flex gap-2">
                      {!domain.verifiedAt && (
                        <button
                          className="btn btn-outline-primary btn-sm"
                          disabled={busy}
                          onClick={() => void verifyDomain(domain.id)}
                          type="button"
                        >
                          Verify DNS
                        </button>
                      )}
                      <button
                        className="btn btn-outline-danger btn-sm"
                        disabled={busy}
                        onClick={() => void removeDomain(domain)}
                        type="button"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </section>
              <section className="card border-0 shadow-sm p-4 mt-4" aria-labelledby="sso-heading">
                <h2 className="h5" id="sso-heading">
                  OpenID Connect sign-in
                </h2>
                <p className="text-secondary">
                  Provider-independent OIDC authorization-code flow with PKCE, nonce/state checks,
                  signed ID-token validation and verified-domain account linking. A deployment must
                  explicitly allowlist the exact issuer and configure callback/encryption keys
                  before this can be enabled.
                </p>
                {oidc && !oidc.deploymentReady && (
                  <div className="alert alert-warning" role="status">
                    OIDC remains unavailable until deployment supplies `OIDC_CALLBACK_URL`,
                    `OIDC_ENCRYPTION_KEY`, and an exact `OIDC_ISSUER_ALLOWLIST`.
                  </div>
                )}
                <form className="vstack gap-3" onSubmit={saveOidc}>
                  <label className="form-label">
                    Issuer URL
                    <input
                      className="form-control mt-1"
                      onChange={(event) => setOidcIssuer(event.target.value)}
                      placeholder="https://identity.example.com"
                      required
                      value={oidcIssuer}
                    />
                  </label>
                  <label className="form-label">
                    OIDC client ID
                    <input
                      className="form-control mt-1"
                      onChange={(event) => setOidcClientId(event.target.value)}
                      required
                      value={oidcClientId}
                    />
                  </label>
                  <label className="form-label">
                    OIDC client secret
                    <input
                      autoComplete="new-password"
                      className="form-control mt-1"
                      onChange={(event) => setOidcClientSecret(event.target.value)}
                      required
                      type="password"
                      value={oidcClientSecret}
                    />
                  </label>
                  <label className="form-check">
                    <input
                      checked={oidcEnabled}
                      className="form-check-input"
                      onChange={(event) => setOidcEnabled(event.target.checked)}
                      type="checkbox"
                    />{' '}
                    Enable organization SSO after provider validation
                  </label>
                  <div className="d-flex gap-2">
                    <button
                      className="btn btn-primary"
                      disabled={
                        busy || !oidc?.deploymentReady || domains.every((item) => !item.verifiedAt)
                      }
                      type="submit"
                    >
                      Save OIDC settings
                    </button>
                    {oidc?.enabled && (
                      <button
                        className="btn btn-outline-danger"
                        disabled={busy}
                        onClick={() => void disableOidc()}
                        type="button"
                      >
                        Disable SSO
                      </button>
                    )}
                  </div>
                </form>
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
