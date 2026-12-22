export default function Loading() {
  return (
    <main aria-busy="true" aria-live="polite" className="container py-5">
      <div className="placeholder-glow" aria-hidden="true">
        <span className="placeholder col-3 mb-3" />
        <span className="placeholder col-7 mb-2" />
        <span className="placeholder col-5" />
      </div>
      <p className="visually-hidden">Loading HelpFlow workspace…</p>
    </main>
  );
}
