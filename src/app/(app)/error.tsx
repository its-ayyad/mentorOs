"use client";

import { btn } from "@/components/ui";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="rounded-xl border border-bad/30 bg-bad/5 p-6">
      <h2 className="font-semibold text-bad">Something went wrong</h2>
      <p className="mt-2 text-sm text-muted">{error.message || "Unexpected error"}</p>
      {error.digest && <p className="mt-1 text-xs text-muted">Reference: {error.digest}</p>}
      <button type="button" onClick={reset} className={`${btn.secondary} mt-4`}>Try again</button>
    </div>
  );
}
