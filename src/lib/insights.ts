import type { CodingAttempt, Goal, LearningSession, Task } from "./data/types";
import { addDays, localDate } from "./time";

export function activeDays(
  sessions: LearningSession[],
  attempts: CodingAttempt[],
  tasks: Task[],
  timeZone: string,
): Set<string> {
  const days = new Set<string>();
  for (const s of sessions) if (s.kind !== "break") days.add(localDate(new Date(s.started_at), timeZone));
  for (const a of attempts) days.add(localDate(new Date(a.attempted_at), timeZone));
  for (const t of tasks) if (t.status === "done" && t.completed_at) days.add(localDate(new Date(t.completed_at), timeZone));
  return days;
}

/** Consecutive active days ending today (or yesterday, if today has no activity yet). */
export function streak(days: Set<string>, today: string): { current: number; best: number; activeToday: boolean } {
  let current = 0;
  let cursor = days.has(today) ? today : addDays(today, -1);
  while (days.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }
  let best = 0;
  for (const d of days) {
    if (days.has(addDays(d, -1))) continue; // not the start of a run
    let len = 0;
    let c = d;
    while (days.has(c)) {
      len++;
      c = addDays(c, 1);
    }
    best = Math.max(best, len);
  }
  return { current, best, activeToday: days.has(today) };
}

export interface Alignment {
  totalMinutes: number;
  alignedMinutes: number; // linked to a priority 1–2 goal (directly or via skill)
  otherGoalMinutes: number;
  unlinkedMinutes: number;
  alignedPct: number;
  perGoal: { goal: Goal; minutes: number }[];
  neglected: Goal[]; // active priority 1–2 goals with no activity in the window
}

/**
 * How much recent effort went into high-priority goals. A session counts as
 * aligned if it is linked to a P1/P2 goal, or its skill is one of that goal's
 * related skills. Completed tasks count with their estimated minutes.
 */
export function computeAlignment(goals: Goal[], sessions: LearningSession[], tasks: Task[]): Alignment {
  const active = goals.filter((g) => !["completed", "abandoned"].includes(g.status));
  const byId = new Map(goals.map((g) => [g.id, g]));
  const top = active.filter((g) => g.priority <= 2);
  const minutesByGoal = new Map<string, number>();
  let total = 0, aligned = 0, other = 0, unlinked = 0;

  const attribute = (minutes: number, goalId: string | null, skill: string | null) => {
    total += minutes;
    let goal = goalId ? byId.get(goalId) : undefined;
    if (!goal && skill) goal = top.find((g) => g.related_skills.includes(skill)) ?? active.find((g) => g.related_skills.includes(skill));
    if (!goal) {
      unlinked += minutes;
      return;
    }
    minutesByGoal.set(goal.id, (minutesByGoal.get(goal.id) ?? 0) + minutes);
    if (goal.priority <= 2) aligned += minutes;
    else other += minutes;
  };

  for (const s of sessions) if (s.kind !== "break") attribute(s.duration_minutes, s.goal_id, s.skill_key);
  // A done task counts at its estimate only when no session was logged for it;
  // otherwise its logged sessions already carry the real time.
  const loggedTasks = new Set(sessions.map((s) => s.task_id).filter(Boolean));
  for (const t of tasks) if (t.status === "done" && !loggedTasks.has(t.id)) attribute(t.estimated_minutes ?? 30, t.goal_id, null);

  return {
    totalMinutes: total,
    alignedMinutes: aligned,
    otherGoalMinutes: other,
    unlinkedMinutes: unlinked,
    alignedPct: total ? Math.round((aligned / total) * 100) : 0,
    perGoal: [...minutesByGoal.entries()]
      .map(([id, minutes]) => ({ goal: byId.get(id)!, minutes }))
      .sort((a, b) => b.minutes - a.minutes),
    neglected: top.filter((g) => !minutesByGoal.has(g.id)),
  };
}

export function minutesByDay(sessions: LearningSession[], from: string, to: string, timeZone: string) {
  const map = new Map<string, number>();
  for (let d = from; d <= to; d = addDays(d, 1)) map.set(d, 0);
  for (const s of sessions) {
    if (s.kind === "break") continue;
    const d = localDate(new Date(s.started_at), timeZone);
    if (map.has(d)) map.set(d, (map.get(d) ?? 0) + s.duration_minutes);
  }
  return [...map.entries()].map(([date, minutes]) => ({ date, minutes }));
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}
