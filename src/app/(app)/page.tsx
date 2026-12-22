import Link from "next/link";
import { getProfile, requireContext } from "@/lib/auth";
import { improvementAreas } from "@/lib/improve";
import { activeDays, computeAlignment, formatMinutes, streak } from "@/lib/insights";
import { levelLabel } from "@/lib/skills/catalog";
import { buildRoadmap, focusItems } from "@/lib/skills/roadmap";
import { summarizeSkills } from "@/lib/skills/summary";
import { addDays, formatClock, formatDate, localDate, zonedToUtc } from "@/lib/time";
import { plural } from "@/lib/text";
import { ActionButton } from "@/components/forms";
import { Badge, btn, Card, cx, PageHeader, ProgressBar } from "@/components/ui";
import { setTaskStatus } from "./goals/actions";
import { setBlockStatus } from "./planner/actions";

export const metadata = { title: "Dashboard" };

const More = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Link href={href} className="text-xs text-accent hover:underline">{children}</Link>
);
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export default async function Dashboard() {
  const { repo } = await requireContext();
  const profile = await getProfile();
  const tz = profile.timezone;
  const now = new Date();
  const today = localDate(now, tz);
  const since7 = zonedToUtc(addDays(today, -6), "00:00", tz).toISOString();
  const [blocks, checkins, tasks, goals, sessions, attempts, assessments, proposals, resources, facts] = await Promise.all([
    repo.list("plan_blocks", { eq: { date: today }, order: [{ column: "start_at" }] }),
    repo.list("checkins", { eq: { date: today }, limit: 1 }),
    repo.list("tasks", { order: [{ column: "priority" }, { column: "due_date" }] }),
    repo.list("goals", { order: [{ column: "priority" }, { column: "deadline" }] }),
    repo.list("learning_sessions", { order: [{ column: "started_at", ascending: false }], limit: 1000 }),
    repo.list("coding_attempts", { order: [{ column: "attempted_at", ascending: false }], limit: 500 }),
    repo.list("skill_assessments", { order: [{ column: "assessed_at" }] }),
    repo.list("schedule_proposals", { eq: { status: "pending" }, order: [{ column: "date" }] }),
    repo.list("resources"),
    repo.list("profile_facts", { eq: { status: "active" } }),
  ]);

  const work = blocks.filter((b) => b.category !== "break");
  const current = work.find((b) => b.status === "planned" && new Date(b.start_at) <= now && now < new Date(b.end_at));
  const nextBlock = current ?? work.find((b) => b.status === "planned" && new Date(b.start_at) > now);
  const open = tasks.filter((t) => t.status === "todo" || t.status === "in_progress");
  const rank = (t: (typeof open)[number]) => (t.status === "in_progress" ? 0 : t.due_date && t.due_date <= today ? 1 : 2);
  const nextTask = [...open].sort((a, b) => rank(a) - rank(b) || a.priority - b.priority)[0];

  const activeGoals = goals.filter((g) => !["completed", "abandoned"].includes(g.status));
  const stated = text(checkins[0]?.priorities) ?? text(profile.answers.top_priorities) ?? text(profile.answers.main_goal);

  const st = streak(activeDays(sessions, attempts, tasks, tz), today);
  const week = sessions.filter((s) => s.started_at >= since7);
  const weekDone = tasks.filter((t) => t.status === "done" && (t.completed_at ?? "") >= since7);
  const alignment = computeAlignment(goals, week, weekDone);

  const summaries = summarizeSkills(assessments);
  const roadmap = buildRoadmap(summaries, goals, resources);
  const focus = focusItems(roadmap);
  const assessed = summaries.filter((s) => s.demonstrated != null).length;
  const areas = improvementAreas(summaries, attempts, facts);

  const hour = Number(formatClock(now, tz).slice(0, 2));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <>
      <PageHeader
        title={`${greeting}${profile.display_name ? `, ${profile.display_name}` : ""}`}
        description={formatDate(today)}
        actions={<Link href="/mentor" className={btn.primary}>Talk to your mentor</Link>}
      />
      {!profile.onboarding_completed && (
        <Card className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">New here? A few basics are enough. Your mentor learns the rest as you talk.</p>
            <Link href="/onboarding" className={btn.secondary}>Get started</Link>
          </div>
        </Card>
      )}
      {proposals.length > 0 && (
        <Card className="mb-4 border-accent/40">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">Your mentor proposed {plural(proposals.length, "schedule change")}. Nothing changes until you approve.</p>
            <Link href={`/planner?date=${proposals[0].date}`} className={btn.secondary}>Review</Link>
          </div>
        </Card>
      )}

      <Card title={current ? "Now" : "Next task"} className="mb-4">
        {nextBlock ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xl font-semibold">{nextBlock.title}</div>
              <div className="mt-1 text-sm text-muted">{formatClock(nextBlock.start_at, tz)}–{formatClock(nextBlock.end_at, tz)}</div>
            </div>
            <ActionButton action={setBlockStatus} fields={{ id: nextBlock.id, status: "done" }} className="px-3 py-2 text-sm">Mark done</ActionButton>
          </div>
        ) : nextTask ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xl font-semibold">{nextTask.title}</div>
              <div className="mt-1 text-sm text-muted">
                {[nextTask.due_date ? `${nextTask.due_date < today ? "Overdue since" : "Due"} ${formatDate(nextTask.due_date)}` : null, nextTask.estimated_minutes ? formatMinutes(nextTask.estimated_minutes) : null].filter(Boolean).join(", ") || "No due date"}
              </div>
            </div>
            <ActionButton action={setTaskStatus} fields={{ id: nextTask.id, status: "done" }} className="px-3 py-2 text-sm">Mark done</ActionButton>
          </div>
        ) : (
          <p className="text-sm text-muted">Nothing waiting. Ask your mentor what to do next.</p>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Current priorities" actions={<More href="/goals">All goals</More>}>
          {activeGoals.length ? (
            <ul className="space-y-3">
              {activeGoals.slice(0, 3).map((g) => (
                <li key={g.id}>
                  <div className="mb-1 flex justify-between gap-3 text-sm">
                    <Link href={`/goals/${g.id}`} className="font-medium hover:text-accent">{g.title}</Link>
                    <span className="tabular-nums text-muted">{g.progress}%</span>
                  </div>
                  <ProgressBar value={g.progress} label={`${g.title} progress`} />
                </li>
              ))}
            </ul>
          ) : stated ? (
            <div className="text-sm">
              <p className="whitespace-pre-wrap">{stated}</p>
              <p className="mt-2 text-muted">Your mentor can turn this into goals you can track.</p>
            </div>
          ) : <p className="text-sm text-muted">No goals yet. Tell your mentor what you&apos;re working towards.</p>}
        </Card>

        <Card title="Today's plan" actions={<More href="/planner">Open planner</More>}>
          {work.length ? (
            <ul className="space-y-2 text-sm">
              {work.map((b) => (
                <li key={b.id} className="flex gap-3">
                  <span className="w-24 shrink-0 tabular-nums text-muted">{formatClock(b.start_at, tz)}–{formatClock(b.end_at, tz)}</span>
                  <span className={cx("min-w-0 flex-1", b.id === current?.id && "font-medium", b.status !== "planned" && "text-muted line-through")}>{b.title}</span>
                  {b.status !== "planned" && <span className="text-xs text-muted">{b.status === "done" ? "Done" : "Skipped"}</span>}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">No plan for today yet. Ask your mentor to plan your day, or make one in the planner.</p>}
        </Card>

        <Card title="Engineering roadmap" actions={<More href="/roadmap">Full roadmap</More>}>
          <p className="mb-3 text-xs text-muted">{assessed ? `${assessed} of ${summaries.length} skills assessed.` : "Nothing assessed yet, so this follows your goals and the usual order."}</p>
          <ol className="space-y-3 text-sm">
            {focus.map((i, n) => (
              <li key={i.summary.skill.key} className="flex gap-3">
                <span className="w-4 shrink-0 tabular-nums text-muted">{n + 1}</span>
                <div className="min-w-0">
                  <Link href={`/skills/${i.summary.skill.key}`} className="font-medium hover:text-accent">{i.summary.skill.name}</Link>
                  <span className="ml-2 text-xs text-muted">{i.summary.demonstrated == null ? "Not assessed" : `Level ${levelLabel(i.summary.demonstrated)}`}</span>
                  <div className="text-muted">{i.ownedResources[0] ? `Continue with ${i.ownedResources[0].name}` : `Next: ${i.summary.nextTopics.slice(0, 2).join(", ")}`}</div>
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <Card title="Needs improvement" actions={<More href="/skills">All results</More>}>
          {areas.length ? (
            <ul className="space-y-3 text-sm">
              {areas.slice(0, 4).map((a) => (
                <li key={`${a.skillKey}-${a.title}`}>
                  <Link href={a.href} className="font-medium hover:text-accent">{a.title}</Link>
                  {a.basis === "stated" && <span className="ml-2"><Badge>Not tested</Badge></span>}
                  <div className="text-xs text-muted">{a.evidence}</div>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">Nothing to show yet. This fills in from tests, coding practice and reviewed projects, never from guesses.</p>}
        </Card>
      </div>

      <Card title="Progress, last 7 days" className="mt-4" actions={<More href="/analytics">Details</More>}>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            ["Study time", formatMinutes(week.filter((s) => s.kind !== "break").reduce((n, s) => n + s.duration_minutes, 0))],
            ["Tasks done", String(weekDone.length)],
            ["Streak", plural(st.current, "day")],
            ["Time on top goals", alignment.totalMinutes ? `${alignment.alignedPct}%` : "No data"],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </>
  );
}
