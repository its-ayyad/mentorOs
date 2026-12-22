import Link from "next/link";
import { getProfile, requireContext } from "@/lib/auth";
import { activeDays, computeAlignment, formatMinutes, streak } from "@/lib/insights";
import { skillName } from "@/lib/skills/catalog";
import { addDays, daysBetween, formatClock, formatDate, formatDateTime, localDate, zonedToUtc } from "@/lib/time";
import { AlignmentCard } from "@/components/alignment";
import { setTaskStatus } from "./goals/actions";
import { ActionButton } from "@/components/forms";
import { Badge, btn, Card, Empty, PageHeader, priorityTone, ProgressBar, Stat } from "@/components/ui";
import { plural } from "@/lib/text";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const { repo } = await requireContext();
  const profile = await getProfile();
  const tz = profile.timezone;
  const now = new Date();
  const today = localDate(now, tz);
  const since7 = zonedToUtc(addDays(today, -7), "00:00", tz).toISOString();
  const [blocks, checkins, tasks, goals, sessions, attempts, assessments, proposals, events] = await Promise.all([
    repo.list("plan_blocks", { eq: { date: today }, order: [{ column: "start_at" }] }),
    repo.list("checkins", { eq: { date: today }, limit: 1 }),
    repo.list("tasks", { order: [{ column: "priority" }, { column: "due_date" }] }),
    repo.list("goals", { order: [{ column: "priority" }, { column: "deadline" }] }),
    repo.list("learning_sessions", { order: [{ column: "started_at", ascending: false }], limit: 1000 }),
    repo.list("coding_attempts", { order: [{ column: "attempted_at", ascending: false }], limit: 500 }),
    repo.list("skill_assessments", { order: [{ column: "assessed_at", ascending: false }], limit: 5 }),
    repo.list("schedule_proposals", { eq: { status: "pending" } }),
    repo.list("calendar_events", { gte: { starts_at: now.toISOString() }, order: [{ column: "starts_at" }], limit: 1 }),
  ]);
  const checkin = checkins[0];
  const current = blocks.find((b) => new Date(b.start_at) <= now && now < new Date(b.end_at) && b.status === "planned");
  const next = blocks.find((b) => new Date(b.start_at) > now && b.status === "planned" && b.category !== "break");
  const nextEvent = events[0];
  const open = tasks.filter((t) => t.status === "todo" || t.status === "in_progress");
  const overdue = open.filter((t) => t.due_date && t.due_date < today);
  const priorities = open.filter((t) => (t.due_date && t.due_date <= today) || t.priority === 1).slice(0, 6);
  const activeGoals = goals.filter((g) => !["completed", "abandoned"].includes(g.status));
  const st = streak(activeDays(sessions, attempts, tasks, tz), today);
  const todayMinutes = sessions.filter((s) => s.kind !== "break" && localDate(new Date(s.started_at), tz) === today).reduce((n, s) => n + s.duration_minutes, 0);
  const alignment = computeAlignment(goals, sessions.filter((s) => s.started_at >= since7), tasks.filter((t) => t.status === "done" && (t.completed_at ?? "") >= since7));
  const resolvesDue = attempts.filter((a) => a.resolve_status === "pending" && a.next_review_date && a.next_review_date <= today).length;
  const hour = Number(formatClock(now, tz).slice(0, 2));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <>
      <PageHeader
        title={`${greeting}${profile.display_name ? `, ${profile.display_name}` : ""}`}
        description={`${formatDate(today)} · ${tz}`}
        actions={<Link href="/planner" className={btn.primary}>{checkin ? "Open today's plan" : "Morning check-in"}</Link>}
      />
      {!profile.onboarding_completed && (
        <Card className="mb-4 border-accent/40">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">Start with the guided onboarding so MentorOS knows your goals, time and constraints.</p>
            <Link href="/onboarding" className={btn.primary}>Start onboarding</Link>
          </div>
        </Card>
      )}
      {proposals.length > 0 && (
        <Card className="mb-4 border-accent/40">
          <p className="text-sm">Claude proposed {proposals.length} schedule change{proposals.length > 1 ? "s" : ""}. <Link href={`/planner?date=${proposals[0].date}`} className="text-accent hover:underline">Review in the planner</Link></p>
        </Card>
      )}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Now" value={<span className="text-base">{current ? current.title : "Nothing scheduled"}</span>} hint={current ? `until ${formatClock(current.end_at, tz)}` : checkin ? undefined : "No plan yet today"} />
        <Stat label="Next" value={<span className="text-base">{next ? next.title : nextEvent ? nextEvent.title : "—"}</span>} hint={next ? `at ${formatClock(next.start_at, tz)}` : nextEvent ? formatDateTime(nextEvent.starts_at, tz) : undefined} />
        <Stat label="Learning streak" value={`${st.current} day${st.current === 1 ? "" : "s"}`} hint={st.activeToday ? `Active today · ${formatMinutes(todayMinutes)}` : "Log something today to keep it"} />
        <Stat label="Outstanding tasks" value={open.length} hint={overdue.length ? <span className="text-bad">{overdue.length} overdue</span> : resolvesDue ? `${plural(resolvesDue, "re-solve")} due` : "None overdue"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Today's priorities" actions={<Link href="/planner" className="text-xs text-accent hover:underline">Planner →</Link>}>
            {checkin?.priorities && <p className="mb-3 whitespace-pre-wrap rounded-lg bg-soft p-3 text-sm">{checkin.priorities}</p>}
            {priorities.length === 0 ? <Empty>No P1 or due tasks. {open.length ? "" : "Add tasks in the planner."}</Empty> : (
              <ul className="divide-y divide-line">
                {priorities.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 py-2 text-sm">
                    <ActionButton action={setTaskStatus} fields={{ id: t.id, status: "done" }} variant="ghost"><span aria-label="Mark done">☐</span></ActionButton>
                    <Badge tone={priorityTone(t.priority)}>P{t.priority}</Badge>
                    <span className="flex-1">{t.title}</span>
                    {t.due_date && <span className={`text-xs ${t.due_date < today ? "text-bad" : "text-muted"}`}>{t.due_date < today ? `${daysBetween(t.due_date, today)}d overdue` : "today"}</span>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Today's schedule">
            {blocks.length === 0 ? <Empty action={{ href: "/planner", label: "Plan today" }}>No schedule for today yet.</Empty> : (
              <ol className="space-y-1 text-sm">
                {blocks.map((b) => (
                  <li key={b.id} className={`flex gap-3 rounded-md px-2 py-1 ${b.id === current?.id ? "bg-accent-soft" : ""} ${b.status !== "planned" ? "text-muted line-through" : ""}`}>
                    <span className="w-24 shrink-0 tabular-nums text-muted">{formatClock(b.start_at, tz)}–{formatClock(b.end_at, tz)}</span>
                    <span>{b.title}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
          <Card title="Goal progress" actions={<Link href="/goals" className="text-xs text-accent hover:underline">Goals →</Link>}>
            {activeGoals.length === 0 ? <Empty action={{ href: "/goals", label: "Create a goal" }}>No active goals.</Empty> : (
              <ul className="space-y-3">
                {activeGoals.slice(0, 6).map((g) => (
                  <li key={g.id}>
                    <div className="mb-1 flex items-center gap-2 text-sm">
                      <Badge tone={priorityTone(g.priority)}>P{g.priority}</Badge>
                      <Link href={`/goals/${g.id}`} className="flex-1 hover:text-accent">{g.title}</Link>
                      <span className="tabular-nums text-muted">{g.progress}%</span>
                    </div>
                    <ProgressBar value={g.progress} label={`${g.title} progress`} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <AlignmentCard a={alignment} />
          <Card title="Recent assessments" actions={<Link href="/skills" className="text-xs text-accent hover:underline">Skills →</Link>}>
            {assessments.length === 0 ? <Empty action={{ href: "/skills", label: "Assess a skill" }}>No assessments yet.</Empty> : (
              <ul className="space-y-2 text-sm">
                {assessments.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-2">
                    <span className="flex-1">{skillName(a.skill_key)}</span>
                    <Badge tone={a.source === "self_report" ? "accent" : "ok"}>{a.source === "self_report" ? "self" : a.source.replace("_", " ")}</Badge>
                    <span className="tabular-nums">L{Number(a.level)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Coding practice">
            <p className="text-sm">{attempts.length} attempts logged · {attempts.filter((a) => a.solved_independently && a.hints_used === 0).length} solved alone.</p>
            {resolvesDue > 0 && <p className="mt-1 text-sm text-warn">{plural(resolvesDue, "re-solve")} due.</p>}
            <Link href="/trainer" className={`${btn.secondary} mt-3`}>Open trainer</Link>
          </Card>
        </div>
      </div>
    </>
  );
}
