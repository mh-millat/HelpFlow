'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  Clock,
  CreditCard,
  FileText,
  Globe,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  UsersRound,
  Webhook,
  Workflow,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

type Role = 'OWNER' | 'ADMIN' | 'SUPERVISOR' | 'AGENT' | 'VIEWER' | 'CUSTOMER';
type Organization = { id: string; name: string; role: Role };
type User = { id: string; name: string; email: string; emailVerified?: boolean };
type Identity = { user: User };
type OrganizationResponse = { organizations: Organization[] };

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

const publicRoutes = [
  '/',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/invitations/accept',
  '/sso/continue',
  '/dev-emails',
  '/help',
];

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: Role[] | null;
};

const navigation: NavItem[] = [
  { href: '/workspace', label: 'Workspace', icon: LayoutDashboard, roles: null },
  { href: '/inbox', label: 'Shared inbox', icon: Inbox, roles: null },
  {
    href: '/customers',
    label: 'Customers',
    icon: Users,
    roles: ['OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT'],
  },
  { href: '/knowledge', label: 'Knowledge base', icon: BookOpen, roles: null },
  {
    href: '/ai-assistant',
    label: 'AI agent assist',
    icon: Sparkles,
    roles: ['OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT'],
  },
  {
    href: '/automation',
    label: 'Automation',
    icon: Workflow,
    roles: ['OWNER', 'ADMIN', 'SUPERVISOR'],
  },
  {
    href: '/sla',
    label: 'SLA and routing',
    icon: Clock,
    roles: ['OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT'],
  },
  {
    href: '/teams',
    label: 'Teams',
    icon: UsersRound,
    roles: ['OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT'],
  },
  {
    href: '/analytics',
    label: 'Analytics',
    icon: BarChart3,
    roles: ['OWNER', 'ADMIN', 'SUPERVISOR', 'VIEWER'],
  },
  { href: '/billing', label: 'Billing and usage', icon: CreditCard, roles: ['OWNER', 'ADMIN'] },
  {
    href: '/channels',
    label: 'Channel connections',
    icon: MessageSquare,
    roles: ['OWNER', 'ADMIN'],
  },
  { href: '/api-keys', label: 'API keys', icon: KeyRound, roles: ['OWNER', 'ADMIN'] },
  { href: '/webhooks', label: 'Webhooks', icon: Webhook, roles: ['OWNER', 'ADMIN'] },
  { href: '/audit', label: 'Audit events', icon: FileText, roles: ['OWNER', 'ADMIN'] },
  {
    href: '/custom-roles',
    label: 'Roles and permissions',
    icon: ShieldCheck,
    roles: ['OWNER', 'ADMIN'],
  },
  { href: '/security', label: 'Account security', icon: Lock, roles: null },
  {
    href: '/organization-settings',
    label: 'Branding and domains',
    icon: Globe,
    roles: ['OWNER'],
  },
  {
    href: '/organization-deletion',
    label: 'Organization deletion',
    icon: Trash2,
    roles: ['OWNER'],
  },
];

function isPublicPath(pathname: string) {
  return publicRoutes.some((route) =>
    route === '/' ? pathname === '/' : pathname === route || pathname.startsWith(`${route}/`),
  );
}

export function ApplicationChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const [identity, setIdentity] = useState<User | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  const isPublic = isPublicPath(pathname);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMobileMenuOpen(false);
      setProfileOpen(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    if (isPublic) return;

    const controller = new AbortController();
    void Promise.all([
      fetch(`${api}/api/v1/auth/me`, { credentials: 'include', signal: controller.signal }),
      fetch(`${api}/api/v1/organizations`, { credentials: 'include', signal: controller.signal }),
    ])
      .then(async ([identityResponse, organizationResponse]) => {
        if (!identityResponse.ok || !organizationResponse.ok) {
          setIdentity(null);
          return;
        }
        const identityPayload = (await identityResponse.json()) as Identity;
        const organizationsPayload = (await organizationResponse.json()) as OrganizationResponse;
        setIdentity(identityPayload.user);
        setOrganizations(organizationsPayload.organizations);
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
    return () => controller.abort();
  }, [isPublic, pathname]);

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setProfileOpen(false);
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const signOut = useCallback(async () => {
    setSigningOut(true);
    try {
      await fetch(`${api}/api/v1/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
      });
    } finally {
      setProfileOpen(false);
      setSigningOut(false);
      router.push('/login');
    }
  }, [router]);

  const allowedNavigation = useMemo(
    () =>
      navigation.filter(
        (item) => !item.roles || organizations.some((org) => item.roles?.includes(org.role)),
      ),
    [organizations],
  );

  if (isPublic || !loaded || !identity) {
    return <div className="min-h-[calc(100vh-140px)]">{children}</div>;
  }

  const organization = organizations[0] ?? null;
  const initials = (identity.name || identity.email || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 md:pl-16">
      {/* Desktop hover-expandable icon rail */}
      <aside
        aria-label="Application navigation"
        className="group/rail hidden md:flex fixed inset-y-0 left-0 z-40 w-16 hover:w-60 flex-col bg-[#0F172A] border-r border-white/10 text-slate-300 transition-[width] duration-200 ease-out overflow-hidden shadow-sm hover:shadow-2xl"
      >
        <div className="h-14 shrink-0 flex items-center gap-3 px-4 border-b border-white/10">
          <Link
            aria-label="HelpFlow workspace"
            className="flex items-center gap-3 min-w-0 text-white hover:text-white"
            href="/workspace"
          >
            <Image
              alt="HelpFlow"
              className="h-7 w-7 shrink-0 rounded-lg object-contain bg-white/95 p-0.5"
              height={28}
              src="/images/logo.png"
              width={28}
            />
            <span className="font-bold text-base tracking-tight whitespace-nowrap opacity-0 group-hover/rail:opacity-100 transition-opacity duration-150">
              HelpFlow
            </span>
          </Link>
        </div>

        <nav
          aria-label="Main navigation"
          className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-3 pb-6 space-y-1"
        >
          {allowedNavigation.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
                href={item.href}
                key={item.href}
                title={item.label}
              >
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                <span className="truncate opacity-0 group-hover/rail:opacity-100 transition-opacity duration-150">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Mobile / Tablet slide-over drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            aria-label="Mobile navigation"
            className="relative z-10 flex w-64 max-w-[82vw] flex-col bg-[#0F172A] text-slate-300 border-r border-white/10 h-full shadow-2xl"
          >
            <div className="h-14 shrink-0 flex items-center justify-between px-4 border-b border-white/10">
              <Link
                className="flex items-center gap-2.5 text-white hover:text-white"
                href="/workspace"
                onClick={() => setMobileMenuOpen(false)}
              >
                <Image
                  alt="HelpFlow"
                  className="h-7 w-7 shrink-0 rounded-lg object-contain bg-white/95 p-0.5"
                  height={28}
                  src="/images/logo.png"
                  width={28}
                />
                <span className="font-bold text-base tracking-tight">HelpFlow</span>
              </Link>
              <button
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                onClick={() => setMobileMenuOpen(false)}
                type="button"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav
              aria-label="Mobile main navigation"
              className="flex-1 overflow-y-auto px-3 py-3 pb-6 space-y-1"
            >
              {allowedNavigation.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <Link
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                    href={item.href}
                    key={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Unified Deep Slate-Indigo Top Navbar */}
      <header className="sticky top-0 z-30 h-14 border-b border-white/10 bg-[#0F172A]/95 backdrop-blur text-slate-100">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              aria-expanded={mobileMenuOpen}
              aria-label="Open navigation menu"
              className="md:hidden inline-flex items-center justify-center rounded-lg border border-white/15 bg-white/10 p-1.5 text-slate-100 hover:bg-white/15"
              onClick={() => setMobileMenuOpen(true)}
              type="button"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link
              className="md:hidden flex items-center gap-2 min-w-0 text-white hover:text-white"
              href="/workspace"
            >
              <Image
                alt="HelpFlow"
                className="h-7 w-7 shrink-0 rounded-lg object-contain bg-white/95 p-0.5"
                height={28}
                src="/images/logo.png"
                width={28}
              />
              <span className="font-bold text-sm tracking-tight">HelpFlow</span>
            </Link>
            <div className="hidden md:flex items-center gap-2.5 min-w-0">
              <span className="text-sm font-semibold text-white truncate">
                {organization?.name ?? 'HelpFlow Workspace'}
              </span>
              {organization?.role && (
                <span className="inline-flex items-center rounded-full bg-indigo-500/20 border border-indigo-400/30 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-200">
                  {organization.role}
                </span>
              )}
            </div>
          </div>

          {/* Active User Status Indicator & Profile Card */}
          <div className="relative" ref={profileRef}>
            <button
              aria-expanded={profileOpen}
              aria-haspopup="dialog"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 pl-1.5 pr-2.5 py-1 text-xs sm:text-sm font-medium text-slate-100 hover:bg-white/15 transition-colors"
              onClick={() => setProfileOpen((open) => !open)}
              type="button"
            >
              <span className="relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-xs font-bold text-white">
                {initials}
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0F172A] bg-emerald-400"
                />
              </span>
              <span className="hidden sm:inline max-w-[140px] truncate">{identity.name}</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-300 shrink-0" />
            </button>

            {profileOpen && (
              <div
                aria-label="Account profile"
                className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200 bg-white p-3.5 text-slate-900 shadow-2xl z-50"
                role="dialog"
              >
                <div className="flex items-start gap-3 pb-3 border-b border-slate-100">
                  <span className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-bold text-indigo-700">
                    {initials}
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 truncate mb-0">
                      {identity.name}
                    </p>
                    <p className="text-xs text-slate-500 truncate mb-1.5">{identity.email}</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                        />
                        Active session
                      </span>
                      {organization && (
                        <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {organization.role} · {organization.name}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="pt-2 flex flex-col gap-1">
                  <Link
                    className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                    href="/security"
                    onClick={() => setProfileOpen(false)}
                  >
                    <Lock className="h-4 w-4 text-slate-500" />
                    Account security
                  </Link>
                  <button
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    disabled={signingOut}
                    onClick={() => void signOut()}
                    type="button"
                  >
                    <LogOut className="h-4 w-4" />
                    {signingOut ? 'Signing out…' : 'Sign out'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5">{children}</div>
    </div>
  );
}
