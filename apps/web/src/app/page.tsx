import { ApiConnectionPanel } from '@/components/api-connection-panel';
import Link from 'next/link';

export default function HomePage() {
  return (
    <div className="app-shell min-h-screen flex flex-col md:flex-row">
      <aside className="sidebar flex flex-col p-3 lg:p-4">
        <Link aria-label="HelpFlow home" className="flex items-center gap-2 mb-4" href="/">
          <span aria-hidden="true" className="brand-mark">
            H
          </span>
          <span className="brand-name">HelpFlow</span>
        </Link>
        <nav aria-label="Main navigation" className="sidebar-nav">
          <Link
            aria-current="page"
            className="sidebar-link active flex items-center gap-2 px-3 py-2"
            href="/"
          >
            <span aria-hidden="true">◈</span>
            Dashboard
          </Link>
        </nav>
        <div className="mt-auto pt-4 text-sm text-secondary">Project foundation</div>
      </aside>

      <main className="main-content grow p-3 lg:p-4">
        <header className="topbar flex items-center justify-between rounded-2xl px-3 px-lg-4">
          <span className="font-semibold">Workspace foundation</span>
          <span className="inline-flex items-center gap-2 text-sm text-secondary">
            <span aria-hidden="true" className="status-dot" />
            Runtime status
          </span>
        </header>

        <section className="mx-auto mt-4" style={{ maxWidth: 1120 }}>
          <div className="mb-4">
            <p className="eyebrow mb-2">HelpFlow workspace</p>
            <h1 className="page-title mb-2">Welcome to your support workspace</h1>
            <p className="mb-0 text-secondary">
              The web app is connected to the HelpFlow API. Service status below comes from live
              health checks.
            </p>
          </div>
          <ApiConnectionPanel />
          <section className="panel mt-4 p-4">
            <h2 className="text-xl font-semibold tracking-tight">Get started</h2>
            <p className="text-secondary">
              Create an account to set up an organization workspace or sign in to an existing one.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link className="hf-button primary-button" href="/register">
                Create account
              </Link>
              <Link className="hf-button hf-button-outline-primary" href="/login">
                Sign in
              </Link>
            </div>
          </section>
        </section>
      </main>
    </div>
  );
}
