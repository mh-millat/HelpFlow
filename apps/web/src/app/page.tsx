import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  Inbox,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import { ApiConnectionPanel } from '@/components/api-connection-panel';

const features = [
  {
    icon: Inbox,
    title: 'Shared Inbox',
    description:
      'Manage customer conversations, ticket assignments, internal notes, and priority workflows from one queue.',
  },
  {
    icon: Building2,
    title: 'Multi-Tenant Workspaces',
    description:
      'Strict organization isolation with server-enforced RBAC across Owners, Admins, Supervisors, Agents, Viewers, and Customers.',
  },
  {
    icon: BookOpen,
    title: 'AI Knowledge Base & RAG',
    description:
      'Ground agent-assist replies and summaries in published, tenant-scoped knowledge articles with source citations.',
  },
  {
    icon: MessageSquare,
    title: 'Real-Time Live Chat',
    description:
      'Authenticated Socket.IO updates, verified-domain website chat widget, and fail-closed malware-scanned attachments.',
  },
  {
    icon: BarChart3,
    title: 'SLA & Analytics',
    description:
      'Timezone-aware business hours, automated breach escalation, CSAT capture, and bounded operational metrics.',
  },
  {
    icon: ShieldCheck,
    title: 'Enterprise Security',
    description:
      'TOTP MFA, OIDC SSO foundations, scoped API keys, signed webhooks, audit logs, and recoverable org deletion.',
  },
];

const steps = [
  {
    step: '01',
    title: 'Create your workspace',
    detail: 'Register an account, create an organization, and invite teammates by role.',
  },
  {
    step: '02',
    title: 'Connect channels & KB',
    detail: 'Verify your website domain for live chat and publish help-center articles.',
  },
  {
    step: '03',
    title: 'Resolve with AI & SLAs',
    detail: 'Route tickets automatically, review AI suggestions, and track SLA compliance.',
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Unified Dark Slate-Indigo Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0F172A]/95 backdrop-blur text-slate-100">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
          <Link className="flex items-center gap-2.5 text-white hover:text-white" href="/">
            <Image
              alt="HelpFlow"
              className="h-7 w-7 shrink-0 rounded-lg object-contain bg-white/95 p-0.5"
              height={28}
              src="/images/logo.png"
              width={28}
            />
            <span className="font-bold text-base tracking-tight">HelpFlow</span>
          </Link>
          <div className="flex items-center gap-2.5">
            <Link
              className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-100 hover:bg-white/10 transition-colors"
              href="/login"
            >
              Sign in
            </Link>
            <Link
              className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-white hover:bg-indigo-500 transition-colors shadow-sm"
              href="/register"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      <main className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-10">
        {/* Hero Section */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              <Image
                alt=""
                className="h-4 w-4 object-contain"
                height={16}
                src="/images/logo.png"
                width={16}
              />
              AI-Powered Multi-Tenant Customer Support
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12]">
              Unified support operations, built for real teams.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 max-w-2xl leading-relaxed">
              Manage shared inboxes, customer tickets, knowledge bases, SLA routing, and
              human-reviewed AI assistance in one strictly isolated multi-tenant workspace.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 transition-colors"
                href="/register"
              >
                Get Started
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                href="/login"
              >
                Sign in
              </Link>
            </div>
          </div>

          {/* Sleek Workspace Preview Card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Image
                    alt="HelpFlow"
                    className="h-6 w-6 rounded-md object-contain"
                    height={24}
                    src="/images/logo.png"
                    width={24}
                  />
                  <span className="text-sm font-semibold text-slate-900">
                    Shared Inbox · Live Queue
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Socket.IO Ready
                </span>
              </div>
              <div className="space-y-2">
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate mb-0.5">
                      Domain allowlist &amp; widget session setup
                    </p>
                    <p className="text-[11px] text-slate-500 mb-0">
                      Assigned: Agent · SLA 14m remaining
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                    OPEN
                  </span>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate mb-0.5">
                      KB RAG citation review &amp; draft reply
                    </p>
                    <p className="text-[11px] text-slate-500 mb-0">Agent Assist · Human-reviewed</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                    PENDING
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Highlights Grid */}
        <section aria-labelledby="highlights-heading" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="eyebrow mb-1">Platform capabilities</p>
              <h2
                className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 mb-0"
                id="highlights-heading"
              >
                Everything needed for structured customer support
              </h2>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <div
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-2"
                  key={feature.title}
                >
                  <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Icon aria-hidden="true" className="h-4 w-4" />
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 mb-0">{feature.title}</h3>
                  <p className="text-sm text-slate-600 mb-0 leading-relaxed">
                    {feature.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* How It Works + Architecture Trust Row */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {steps.map((item) => (
              <div className="space-y-1" key={item.step}>
                <span className="text-xs font-bold tracking-wider text-indigo-600">
                  STEP {item.step}
                </span>
                <h3 className="text-sm font-semibold text-slate-900 mb-0">{item.title}</h3>
                <p className="text-xs sm:text-sm text-slate-600 mb-0">{item.detail}</p>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-100 pt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700">
              PostgreSQL · Prisma · Redis · NestJS · Next.js
            </span>
            <span>Role-based access control &amp; tenant isolation enforced server-side</span>
          </div>
        </section>

        {/* Live API Health Status */}
        <ApiConnectionPanel />
      </main>
    </div>
  );
}
