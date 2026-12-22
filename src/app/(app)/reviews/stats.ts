import "server-only";
import type { Repo } from "@/lib/data/repo";
import { loadProfile } from "@/lib/auth";
import { addDays, zonedToUtc } from "@/lib/time";

export type Period = "daily" | "weekly" | "monthly";

export function periodEnd(period: Period, start: string): string {
  if (period === "daily") return addDays(start, 1);
  if (period === "weekly") return addDays(start, 7);
  const [y, m] = start.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
}

/** Facts about a period, computed from logged data (never estimated). */
export async function periodStats(repo: Repo, period: Period, start: string) {
  const tz = (await loadProfile(repo)).timezone;
  const end = periodEnd(period, start);
  const from = zonedToUtc(start, "00:00", tz).toISOString();
  const to = zonedToUtc(end, "00:00", tz).toISOString();
  const [sessions, tasks, blocks, attempts, notes] = await Promise.all([
    repo.list("learning_sessions", { gte: { started_at: from }, lt: { started_at: to } }),
    repo.list("tasks", { eq: { status: "done" }, gte: { completed_at: from }, lt: { completed_at: to } }),
    repo.list("plan_blocks", { gte: { date: start }, lt: { date: end } }),
    repo.list("coding_attempts", { gte: { attempted_at: from }, lt: { attempted_at: to } }),
    repo.list("activity_logs", { gte: { date: start }, lt: { date: end } }),
  ]);
  const work = blocks.filter((b) => b.category !== "break");
  return {
    from: start,
    to: end,
    study_minutes: sessions.filter((s) => s.kind !== "break").reduce((n, s) => n + s.duration_minutes, 0),
    sessions: sessions.filter((s) => s.kind !== "break").length,
    tasks_completed: tasks.length,
    blocks_planned: work.length,
    blocks_done: work.filter((b) => b.status === "done").length,
    blocks_skipped: work.filter((b) => b.status === "skipped").length,
    problems_attempted: attempts.length,
    problems_solved_independently: attempts.filter((a) => a.solved_independently && a.hints_used === 0).length,
    missed_commitments: notes.filter((n) => n.kind === "missed_commitment").length,
    wins: notes.filter((n) => n.kind === "win").map((n) => n.content),
  };
}
