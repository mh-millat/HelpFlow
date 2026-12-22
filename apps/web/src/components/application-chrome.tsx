'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

type Role = 'OWNER' | 'ADMIN' | 'SUPERVISOR' | 'AGENT' | 'VIEWER' | 'CUSTOMER';
type Organization = { id: string; name: string; role: Role };
type User = { id: string; name: string; email: string };
type Identity = { user: User };
type OrganizationResponse = { organizations: Organization[] };

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const legacyShellRoutes = new Set([
  '/',
  '/workspace',
  '/customers',
  '/inbox',
  '/knowledge',
  '/organization-settings',
  '/organization-deletion',
]);
const publicRoutes = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/invitations/accept',
  '/sso/continue',
  '/help',
];

const navigationIcons: Record<string, string> = {
  '/workspace': 'M3 10.5 12 3l9 7.5M5.5 9v11h13V9M9 20v-6h6v6',
  '/inbox': 'M4 5h16v14H4zM4 13h4l2 3h4l2-3h4',
  '/customers':
    'M16 20v-1.5a4.5 4.5 0 0 0-4.5-4.5h-3A4.5 4.5 0 0 0 4 18.5V20M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M17 11a3 3 0 0 0 0-6m3 15v-1.5a4 4 0 0 0-2.5-3.7',
  '/knowledge':
    'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5zM4 5.5v12M8 7h8M8 11h8M8 15h5',
  '/ai-assistant':
    'M12 3v3m0 12v3m9-9h-3M6 12H3m15.4-6.4-2.1 2.1M7.7 16.3l-2.1 2.1m12.8 0-2.1-2.1M7.7 7.7 5.6 5.6M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
  '/automation': 'M5 5h4v4H5zM15 15h4v4h-4zM7 9v3a2 2 0 0 0 2 2h6M17 15v-3a2 2 0 0 0-2-2H9',
  '/sla': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 4v5l3.5 2',
  '/teams':
    'M16 20v-1a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v1m6-9a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7m6 0a3 3 0 1 0 0-6m4 15v-1a4 4 0 0 0-2.5-3.7',
  '/analytics': 'M4 19V5m0 14h17M8 15l3-4 3 2 5-7',
  '/billing': 'M3 6h18v13H3zM3 10h18M7 15h4',
  '/channels': 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  '/api-keys': 'M14 8a4 4 0 1 0-3.8 4.9L13 16h3v3h3v-3l-5-5a4 4 0 0 0 0-3m-7 0h.01',
  '/webhooks': 'M8 7a4 4 0 1 0 0 8h8a4 4 0 1 0-2.8-1.2M8 7l2 2m-2-2L6 9m10 6-2-2m2 2 2-2',
  '/audit': 'M7 3h8l4 4v14H5V3zM14 3v5h5M8 12h8M8 16h8',
  '/custom-roles': 'M12 3 20 6v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6zM9 12l2 2 4-4',
  '/security': 'M12 3 20 6v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6zM9 12h6',
  '/organization-settings':
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8m0-5v2m0 14v2m9-9h-2M5 12H3m15.4-6.4L17 7m-10 10-1.4 1.4m12.8 0L17 17M7 7 5.6 5.6',
};

const navigation = [
  { href: '/workspace', label: 'Workspace', group: 'Overview', roles: null },
  { href: '/inbox', label: 'Inbox', group: 'Support', roles: null },
  {
    href: '/customers',
    label: 'Customers',
    group: 'Support',
    roles: ['OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT'] as Role[],
  },
  { href: '/knowledge', label: 'Knowledge base', group: 'Support', roles: null },
  {
    href: '/ai-assistant',
    label: 'AI agent assist',
    group: 'Operations',
    roles: ['OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT'] as Role[],
  },
  {
    href: '/automation',
    label: 'Automation',
    group: 'Operations',
    roles: ['OWNER', 'ADMIN', 'SUPERVISOR'] as Role[],
  },
  {
    href: '/sla',
    label: 'SLA and routing',
    group: 'Operations',
    roles: ['OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT'] as Role[],
  },
  {
    href: '/teams',
    label: 'Teams',
    group: 'Operations',
    roles: ['OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT'] as Role[],
  },
  {
    href: '/analytics',
    label: 'Analytics',
    group: 'Insights',
    roles: ['OWNER', 'ADMIN', 'SUPERVISOR'] as Role[],
  },
  {
    href: '/billing',
    label: 'Billing and usage',
    group: 'Administration',
    roles: ['OWNER', 'ADMIN'] as Role[],
  },
  {
    href: '/channels',
    label: 'Channels',
    group: 'Administration',
    roles: ['OWNER', 'ADMIN'] as Role[],
  },
  {
    href: '/api-keys',
    label: 'API keys',
    group: 'Administration',
    roles: ['OWNER', 'ADMIN'] as Role[],
  },
  {
    href: '/webhooks',
    label: 'Webhooks',
    group: 'Administration',
    roles: ['OWNER', 'ADMIN'] as Role[],
  },
  {
    href: '/audit',
    label: 'Audit log',
    group: 'Administration',
    roles: ['OWNER', 'ADMIN'] as Role[],
  },
  {
    href: '/custom-roles',
    label: 'Roles and permissions',
    group: 'Administration',
    roles: ['OWNER', 'ADMIN'] as Role[],
  },
  {
    href: '/security',
    label: 'Security',
    group: 'Administration',
    roles: null,
  },
  {
    href: '/organization-settings',
    label: 'Organization settings',
    group: 'Administration',
    roles: ['OWNER', 'ADMIN'] as Role[],
  },
];

export function ApplicationChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const [identity, setIdentity] = useState<User | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (
      legacyShellRoutes.has(pathname) ||
      publicRoutes.some((route) => pathname === route || pathname.startsWith(`${route}/`))
    ) {
      return;
    }

    const controller = new AbortController();
    void Promise.all([
      fetch(`${api}/api/v1/auth/me`, { credentials: 'include', signal: controller.signal }),
      fetch(`${api}/api/v1/organizations`, { credentials: 'include', signal: controller.signal }),
    ])
      .then(async ([identityResponse, organizationResponse]) => {
        if (!identityResponse.ok || !organizationResponse.ok) return;
        const identityPayload = (await identityResponse.json()) as Identity;
        const organizationsPayload = (await organizationResponse.json()) as OrganizationResponse;
        setIdentity(identityPayload.user);
        setOrganizations(organizationsPayload.organizations);
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
    return () => controller.abort();
  }, [pathname]);

  const allowedNavigation = useMemo(
    () =>
      navigation.filter(
        (item) => !item.roles || organizations.some((org) => item.roles?.includes(org.role)),
      ),
    [organizations],
  );
  const groupedNavigation = useMemo(
    () =>
      [...new Set(allowedNavigation.map((item) => item.group))].map((group) => ({
        group,
        items: allowedNavigation.filter((item) => item.group === group),
      })),
    [allowedNavigation],
  );

  const usesExistingShell = legacyShellRoutes.has(pathname);
  const organization = organizations[0] ?? null;
  const isPublic = publicRoutes.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
  if (usesExistingShell || isPublic || !loaded || !identity) return <>{children}</>;

  return (
    <div className="global-app-shell">
      <aside aria-label="Application navigation" className="global-sidebar">
        <Link aria-label="HelpFlow workspace" className="global-brand" href="/workspace">
          <span aria-hidden="true" className="brand-mark">
            H
          </span>
          <span className="brand-name">HelpFlow</span>
        </Link>
        <div className="global-workspace">
          <span aria-hidden="true" className="global-workspace-mark">
            {(organization?.name ?? 'W').slice(0, 1).toUpperCase()}
          </span>
          <span className="global-workspace-copy">
            <strong>{organization?.name ?? 'Workspace'}</strong>
            <small>{organization?.role ?? 'Member'}</small>
          </span>
          <Link aria-label="Manage workspace" className="global-workspace-link" href="/workspace">
            ›
          </Link>
        </div>
        <nav aria-label="Main navigation" className="global-navigation">
          {groupedNavigation.map(({ group, items }) => (
            <section className="global-nav-group" key={group}>
              <p className="global-nav-heading">{group}</p>
              {items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    aria-current={active ? 'page' : undefined}
                    className={`global-nav-link${active ? ' active' : ''}`}
                    href={item.href}
                    key={item.href}
                  >
                    <svg
                      aria-hidden="true"
                      className="global-nav-icon"
                      fill="none"
                      viewBox="0 0 24 24"
                    >
                      <path
                        d={navigationIcons[item.href]}
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.7"
                      />
                    </svg>
                    {item.label}
                  </Link>
                );
              })}
            </section>
          ))}
        </nav>
        <div className="global-profile">
          <span aria-hidden="true" className="global-avatar">
            {identity.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="global-profile-copy">
            <strong>{identity.name}</strong>
            <small>{identity.email}</small>
          </span>
          <Link aria-label="Account security" href="/security">
            ···
          </Link>
        </div>
      </aside>
      <div className="global-app-content">{children}</div>
    </div>
  );
}
