export default function Loading() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-48 rounded bg-soft" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-24 rounded-xl bg-soft" />
        <div className="h-24 rounded-xl bg-soft" />
        <div className="h-24 rounded-xl bg-soft" />
      </div>
      <div className="h-64 rounded-xl bg-soft" />
    </div>
  );
}
