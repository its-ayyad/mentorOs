import Link from "next/link";
import type { Alignment } from "@/lib/insights";
import { formatMinutes } from "@/lib/insights";
import { Card, Empty } from "./ui";

/** Shows whether recent effort matches the user's top-priority goals. */
export function AlignmentCard({ a, days = 7 }: { a: Alignment; days?: number }) {
  const segs = [
    { label: "P1–P2 goals", value: a.alignedMinutes, cls: "bg-ok" },
    { label: "Lower-priority goals", value: a.otherGoalMinutes, cls: "bg-accent" },
    { label: "Not linked to a goal", value: a.unlinkedMinutes, cls: "bg-muted/50" },
  ];
  return (
    <Card title={`Priority alignment · last ${days} days`}>
      {a.totalMinutes === 0 ? (
        <Empty action={{ href: "/log", label: "Log a session" }}>No logged study time or completed tasks yet.</Empty>
      ) : (
        <>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-semibold tabular-nums">{a.alignedPct}%</span>
            <span className="text-sm text-muted">of {formatMinutes(a.totalMinutes)} went to P1–P2 goals</span>
          </div>
          <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-soft" aria-hidden>
            {segs.map((s) => s.value > 0 && <div key={s.label} className={s.cls} style={{ width: `${(s.value / a.totalMinutes) * 100}%` }} />)}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            {segs.map((s) => (
              <li key={s.label} className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${s.cls}`} />
                {s.label}: {formatMinutes(s.value)}
              </li>
            ))}
          </ul>
        </>
      )}
      {a.neglected.length > 0 && (
        <div className="mt-4 rounded-lg bg-warn/10 p-3 text-sm">
          <div className="font-medium text-warn">High-priority goals with no activity</div>
          <ul className="mt-1 list-inside list-disc text-muted">
            {a.neglected.slice(0, 5).map((g) => <li key={g.id}><Link href={`/goals/${g.id}`} className="hover:underline">{g.title}</Link></li>)}
          </ul>
        </div>
      )}
    </Card>
  );
}
