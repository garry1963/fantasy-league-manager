export function NotBuiltYet({ label, stage }: { label: string; stage: number | null }) {
  return (
    <div className="card empty">
      <h2>{label}</h2>
      <p>This section has not been built yet. It is scheduled for development stage {stage ?? '–'}.</p>
      <p className="muted">The database tables and calculation rules it depends on are already in place.</p>
    </div>
  );
}
