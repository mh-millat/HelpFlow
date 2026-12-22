'use client';

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="container py-5" role="alert">
      <div className="panel mx-auto p-4" style={{ maxWidth: 640 }}>
        <p className="eyebrow">Workspace error</p>
        <h1 className="h3">This page could not be loaded</h1>
        <p className="text-secondary">
          Try loading the workspace again. If the problem continues, check the application logs.
        </p>
        <button className="btn primary-button" onClick={reset} type="button">
          Try again
        </button>
      </div>
    </main>
  );
}
