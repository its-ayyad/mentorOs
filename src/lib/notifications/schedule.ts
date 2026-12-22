// Pure logic deciding which notifications are due. The cron route runs it on
// a schedule; tests run it with fixed clocks.

import type { NotificationPrefs, PlanBlock, Task } from "../data/types";
import { localDate, localMinutes, timeToMinutes } from "../time";
import { plural } from "@/lib/text";

export type NotificationKind = "morning" | "upcoming" | "study" | "checkin" | "evening";

export interface DueNotification {
  kind: NotificationKind;
  dedupeKey: string;
  title: string;
  body: string;
  url: string;
}

export const DEFAULT_PREFS: Required<Omit<NotificationPrefs, "types">> & { types: Record<NotificationKind, boolean> } = {
  enabled: true,
  morning_time: "08:00",
  checkin_time: "14:00",
  evening_time: "21:30",
  upcoming_lead_minutes: 15,
  types: { morning: true, upcoming: true, study: true, checkin: true, evening: true },
};

export function resolvePrefs(p: NotificationPrefs | null | undefined) {
  return { ...DEFAULT_PREFS, ...(p ?? {}), types: { ...DEFAULT_PREFS.types, ...(p?.types ?? {}) } };
}

export interface ScheduleInput {
  now: Date;
  timeZone: string;
  prefs: NotificationPrefs | null | undefined;
  blocks: PlanBlock[]; // today's blocks
  tasks: Task[]; // open tasks
  hasCheckin: boolean;
  hasDailyReview: boolean;
  alreadySent: Set<string>;
  /** How late a time-of-day notification may still fire (covers cron jitter). */
  windowMinutes: number;
}

export function dueNotifications(i: ScheduleInput): DueNotification[] {
  const prefs = resolvePrefs(i.prefs);
  if (!prefs.enabled) return [];
  const today = localDate(i.now, i.timeZone);
  const nowMin = localMinutes(i.now, i.timeZone);
  const inWindow = (hm: string) => {
    const t = timeToMinutes(hm);
    return nowMin >= t && nowMin < t + i.windowMinutes;
  };
  const out: DueNotification[] = [];
  const push = (n: DueNotification) => {
    if (!i.alreadySent.has(n.dedupeKey)) out.push(n);
  };

  if (prefs.types.morning && inWindow(prefs.morning_time)) {
    const dueToday = i.tasks.filter((t) => t.due_date && t.due_date <= today).length;
    push({
      kind: "morning",
      dedupeKey: `morning:${today}`,
      title: "Good morning — plan your day",
      body: i.hasCheckin
        ? `Your plan is ready.${dueToday ? ` ${plural(dueToday, "task")} due today or overdue.` : ""}`
        : `Complete your morning check-in to generate today's schedule.${dueToday ? ` ${plural(dueToday, "task")} due.` : ""}`,
      url: "/planner",
    });
  }

  if (prefs.types.checkin && inWindow(prefs.checkin_time) && i.blocks.length) {
    const work = i.blocks.filter((b) => b.category !== "break");
    const done = work.filter((b) => b.status === "done").length;
    push({
      kind: "checkin",
      dedupeKey: `checkin:${today}`,
      title: "Progress check-in",
      body: `${done} of ${work.length} planned blocks done. Mark progress or adjust the plan.`,
      url: "/planner",
    });
  }

  if (prefs.types.evening && inWindow(prefs.evening_time) && !i.hasDailyReview) {
    push({
      kind: "evening",
      dedupeKey: `evening:${today}`,
      title: "Evening review",
      body: "Take 5 minutes to review today and set tomorrow's focus.",
      url: "/reviews",
    });
  }

  const lead = prefs.upcoming_lead_minutes;
  for (const b of i.blocks) {
    if (b.status !== "planned" || b.category === "break") continue;
    const startsIn = (new Date(b.start_at).getTime() - i.now.getTime()) / 60000;
    if (startsIn < 0 || startsIn > lead) continue;
    const study = b.category === "study" || b.category === "practice";
    if (study ? !prefs.types.study : !prefs.types.upcoming) continue;
    push({
      kind: study ? "study" : "upcoming",
      dedupeKey: `block:${b.id}:${b.start_at}`,
      title: study ? `Study session in ${Math.max(1, Math.round(startsIn))} min` : `Up next in ${Math.max(1, Math.round(startsIn))} min`,
      body: b.title,
      url: "/planner",
    });
  }
  return out;
}
