import Link from "next/link";
import { getProfile, requireContext } from "@/lib/auth";
import { activeDays, computeAlignment, formatMinutes, minutesByDay, streak } from "@/lib/insights";
import { summarizeSkills } from "@/lib/skills/summary";
import { addDays, localDate, startOfWeek, zonedToUtc } from "@/lib/time";
import { AlignmentCard } from "@/components/alignment";
import { Card, Empty, PageHeader, ProgressBar, Stat } from "@/components/ui";
import { ProblemsChart, SkillsChart, StudyChart } from "./charts";

export const metadata = { title: "Progress Analytics" };

export default async function AnalyticsPage() {
  const { repo } = await requireContext();
  const tz = (await getProfile()).timezone;
  const today = localDate(new Date(), tz);
  const from30 = addDays(today, -29);
  const since30 = zonedToUtc(from30, "00:00", tz).toISOString();
  const [sessions, allSessions, attempts, tasks, goals, assessments, blocks] = await Promise.all([
    repo.list("learning_sessions", { gte: { started_at: since30 } }),
    repo.list("learning_sessions", { order: [{ column: "started_at", ascending: false }], limit: 2000 }),
    repo.list("coding_attempts", { order: [{ column: "attempted_at" }] }),
    repo.list("tasks"),
    repo.list("goals", { order: [{ column: "priority" }] }),
    repo.list("skill_assessments", { order: [{ column: "assessed_at" }] }),
    repo.list("plan_blocks", { gte: { date: from30 } }),
  ]);
  const byDay = minutesByDay(sessions, from30, today, tz);
  const total30 = byDay.reduce((n, d) => n + d.minutes, 0);
  const st = streak(activeDays(allSessions, attempts, tasks, tz), today);
  const since7 = zonedToUtc(addDays(today, -7), "00:00", tz).toISOString();
  const alignment = computeAlignment(goals, sessions.filter((s) => s.started_at >= since7), tasks.filter((t) => t.status === "done" && (t.completed_at ?? "") >= since7));

  const weeks: { label: string; independent: number; assisted: number }[] = [];
  const thisWeek = startOfWeek(today);
  for (let i = 11; i >= 0; i--) {
    const ws = addDays(thisWeek, -7 * i);
    const inWeek = attempts.filter((a) => {
      const d = localDate(new Date(a.attempted_at), tz);
      return d >= ws && d < addDays(ws, 7);
    });
    const independent = inWeek.filter((a) => a.solved_independently && a.hints_used === 0).length;
    weeks.push({ label: ws.slice(5), independent, assisted: inWeek.length - independent });
  }
  const skills = summarizeSkills(assessments)
    .filter((s) => s.selfReported != null || s.demonstrated != null)
    .map((s) => ({ name: s.skill.name, self: s.selfReported, demonstrated: s.demonstrated }));
  const work = blocks.filter((b) => b.category !== "break" && b.date <= today);
  const activeGoals = goals.filter((g) => !["completed", "abandoned"].includes(g.status));

  return (
    <>
      <PageHeader title="Progress Analytics" description="Everything here is computed from what you logged. Empty charts mean nothing has been recorded yet — not zero ability." />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="Study time · 30 days" value={formatMinutes(total30)} hint={`${formatMinutes(Math.round(total30 / 30))} / day average`} />
        <Stat label="Learning streak" value={`${st.current} day${st.current === 1 ? "" : "s"}`} hint={`Best: ${st.best}`} />
        <Stat label="Plan completion · 30 days" value={work.length ? `${Math.round((work.filter((b) => b.status === "done").length / work.length) * 100)}%` : "—"} hint={`${work.filter((b) => b.status === "done").length} of ${work.length} blocks`} />
        <Stat label="Goals completed" value={goals.filter((g) => g.status === "completed").length} hint={`${activeGoals.length} active`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Study minutes per day">{total30 ? <StudyChart data={byDay.map((d) => ({ label: d.date.slice(5), minutes: d.minutes }))} /> : <Empty action={{ href: "/log", label: "Log a session" }}>No sessions in the last 30 days.</Empty>}</Card>
        <Card title="Coding problems per week">{attempts.length ? <ProblemsChart data={weeks} /> : <Empty action={{ href: "/trainer", label: "Log an attempt" }}>No coding attempts yet.</Empty>}</Card>
        <Card title="Skills: self-reported vs demonstrated">{skills.length ? <SkillsChart data={skills} /> : <Empty action={{ href: "/skills", label: "Assess a skill" }}>No skill assessments yet.</Empty>}</Card>
        <div className="space-y-4">
          <AlignmentCard a={alignment} />
          <Card title="Active goals">
            {activeGoals.length === 0 ? <Empty action={{ href: "/goals", label: "Add a goal" }}>No active goals.</Empty> : (
              <ul className="space-y-3 text-sm">
                {activeGoals.slice(0, 8).map((g) => (
                  <li key={g.id}>
                    <div className="flex justify-between gap-2"><Link href={`/goals/${g.id}`} className="hover:text-accent">{g.title}</Link><span className="tabular-nums text-muted">{g.progress}%</span></div>
                    <ProgressBar value={g.progress} label={`${g.title} progress`} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
