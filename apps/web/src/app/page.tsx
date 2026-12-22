import { ApiConnectionPanel } from '@/components/api-connection-panel';
import Link from 'next/link';

export default function HomePage() {
  return (
    <div className="app-shell min-h-screen d-flex flex-column flex-md-row">
      <aside className="sidebar d-flex flex-column p-3 p-lg-4">
        <Link aria-label="HelpFlow home" className="d-flex align-items-center gap-2 mb-4" href="/">
          <span aria-hidden="true" className="brand-mark">
            H
          </span>
          <span className="brand-name">HelpFlow</span>
        </Link>
        <nav aria-label="Main navigation" className="sidebar-nav">
          <Link
            aria-current="page"
            className="sidebar-link active d-flex align-items-center gap-2 px-3 py-2"
            href="/"
          >
            <span aria-hidden="true">◈</span>
            Dashboard
          </Link>
        </nav>
        <div className="mt-auto pt-4 small text-secondary">Project foundation</div>
      </aside>

      <main className="main-content flex-grow-1 p-3 p-lg-4">
        <header className="topbar d-flex align-items-center justify-content-between rounded-4 px-3 px-lg-4">
          <span className="fw-semibold">Workspace foundation</span>
          <span className="d-inline-flex align-items-center gap-2 small text-secondary">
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
            <h2 className="h4">Get started</h2>
            <p className="text-secondary">
              Create an account to set up an organization workspace or sign in to an existing one.
            </p>
            <div className="d-flex flex-wrap gap-2">
              <Link className="btn primary-button" href="/register">
                Create account
              </Link>
              <Link className="btn btn-outline-primary" href="/login">
                Sign in
              </Link>
            </div>
          </section>
        </section>
      </main>
    </div>
  );
}
