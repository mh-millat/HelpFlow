import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="container py-5">
      <div className="panel mx-auto p-4" style={{ maxWidth: 640 }}>
        <p className="eyebrow">404</p>
        <h1 className="text-xl font-semibold tracking-tight">This page was not found</h1>
        <p className="text-secondary">The requested HelpFlow page does not exist.</p>
        <Link className="hf-button primary-button" href="/">
          Return to workspace
        </Link>
      </div>
    </main>
  );
}
