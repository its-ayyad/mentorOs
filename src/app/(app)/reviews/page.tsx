import Link from "next/link";
import { getProfile, requireContext } from "@/lib/auth";
import { formatDate, localDate, startOfMonth, startOfWeek } from "@/lib/time";
import { formatMinutes } from "@/lib/insights";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, cx, Empty, Field, inputCls, PageHeader, Stat } from "@/components/ui";
import { deleteReview, saveReview } from "./actions";
import { periodStats, type Period } from "@/lib/reviews";
import { plural } from "@/lib/text";

export const metadata = { title: "Daily Reviews" };

const PROMPTS: Record<Period, { wins: string; challenges: string; lessons: string; next: string }> = {
  daily: { wins: "What went well today?", challenges: "What got in the way?", lessons: "What did you learn?", next: "Tomorrow's top focus" },
  weekly: { wins: "Biggest wins this week", challenges: "What slowed you down?", lessons: "Lessons and adjustments", next: "Next week's 1–3 objectives" },
  monthly: { wins: "Achievements this month", challenges: "Recurring obstacles", lessons: "What will you change?", next: "Next month's priorities" },
};

export default async function ReviewsPage(props: PageProps<"/reviews">) {
  const sp = await props.searchParams;
  const period: Period = sp.period === "weekly" || sp.period === "monthly" ? sp.period : "daily";
  const { repo } = await requireContext();
  const tz = (await getProfile()).timezone;
  const today = localDate(new Date(), tz);
  const start = period === "daily" ? today : period === "weekly" ? startOfWeek(today) : startOfMonth(today);
  const [stats, existing, history] = await Promise.all([
    periodStats(repo, period, start),
    repo.list("reviews", { eq: { period, period_start: start }, limit: 1 }),
    repo.list("reviews", { eq: { period }, order: [{ column: "period_start", ascending: false }], limit: 30 }),
  ]);
  const current = existing[0];
  const p = PROMPTS[period];

  return (
    <>
      <PageHeader title="Reviews" description="Short, honest reflections. Facts are computed from what you logged; the reflections are yours." />
      <nav className="mb-4 flex gap-1" aria-label="Review period">
        {(["daily", "weekly", "monthly"] as Period[]).map((x) => (
          <Link key={x} href={`/reviews?period=${x}`} aria-current={x === period ? "page" : undefined}
            className={cx("rounded-lg px-3 py-1.5 text-sm capitalize", x === period ? "bg-accent text-accent-fg" : "border border-line bg-card text-muted hover:text-fg")}>
            {x}
          </Link>
        ))}
      </nav>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="Study time" value={formatMinutes(stats.study_minutes)} hint={`${stats.sessions} sessions`} />
        <Stat label="Planned blocks done" value={`${stats.blocks_done}/${stats.blocks_planned}`} hint={stats.blocks_skipped ? `${stats.blocks_skipped} skipped` : undefined} />
        <Stat label="Tasks completed" value={stats.tasks_completed} />
        <Stat label="Problems solved alone" value={`${stats.problems_solved_independently}/${stats.problems_attempted}`} hint={stats.missed_commitments ? plural(stats.missed_commitments, "missed commitment") : undefined} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={`${period[0].toUpperCase()}${period.slice(1)} review · ${formatDate(start)}`} className="lg:col-span-2">
          <ActionForm action={saveReview} className="space-y-3">
            <input type="hidden" name="period" value={period} />
            <input type="hidden" name="period_start" value={start} />
            <Field label="Overall rating">
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n} className="flex-1 cursor-pointer rounded-md border border-line py-1.5 text-center text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                    <input type="radio" name="rating" value={n} defaultChecked={current?.rating === n} className="sr-only" />{n}
                  </label>
                ))}
              </div>
            </Field>
            <Field label={p.wins}><textarea name="wins" rows={2} defaultValue={current?.wins ?? (stats.wins.length ? stats.wins.join("\n") : "")} className={inputCls} /></Field>
            <Field label={p.challenges}><textarea name="challenges" rows={2} defaultValue={current?.challenges ?? ""} className={inputCls} /></Field>
            <Field label={p.lessons}><textarea name="lessons" rows={2} defaultValue={current?.lessons ?? ""} className={inputCls} /></Field>
            <Field label={p.next}><textarea name="next_focus" rows={2} defaultValue={current?.next_focus ?? ""} className={inputCls} /></Field>
            <SubmitButton>{current ? "Update review" : "Save review"}</SubmitButton>
          </ActionForm>
        </Card>
        <Card title="Past reviews">
          {history.length === 0 ? <Empty>No {period} reviews yet.</Empty> : (
            <ul className="space-y-3 text-sm">
              {history.map((r) => (
                <li key={r.id} className="border-b border-line pb-2 last:border-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{formatDate(r.period_start)}</span>
                    {r.rating && <Badge tone="accent">{r.rating}/5</Badge>}
                    <span className="ml-auto"><ActionButton action={deleteReview} fields={{ id: r.id }} variant="ghost" confirm="Delete this review?">✕</ActionButton></span>
                  </div>
                  {r.wins && <p className="mt-1 line-clamp-2 text-muted">+ {r.wins}</p>}
                  {r.next_focus && <p className="line-clamp-2 text-muted">→ {r.next_focus}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
