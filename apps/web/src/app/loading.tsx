export default function Loading() {
  return (
    <main aria-busy="true" aria-live="polite" className="container py-5">
      <div className="hf-placeholder-glow" aria-hidden="true">
        <span className="hf-placeholder col-span-3 mb-3" />
        <span className="hf-placeholder col-span-7 mb-2" />
        <span className="hf-placeholder col-span-5" />
      </div>
      <p className="sr-only">Loading HelpFlow workspace…</p>
    </main>
  );
}
