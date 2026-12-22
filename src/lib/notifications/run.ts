import "server-only";
import type { Repo } from "../data/repo";
import { loadProfile } from "../auth";
import { localDate } from "../time";
import { dueNotifications } from "./schedule";
import { sendToUser } from "./push";

export interface RunResult {
  userId: string;
  due: number;
  sent: { kind: string; accepted: number; failed: number }[];
}

/** Evaluates and sends due notifications for one user. */
export async function runForUser(repo: Repo, now: Date, windowMinutes: number): Promise<RunResult> {
  const profile = await loadProfile(repo);
  const today = localDate(now, profile.timezone);
  const [blocks, tasks, checkins, reviews, log] = await Promise.all([
    repo.list("plan_blocks", { eq: { date: today } }),
    repo.list("tasks", { in: { status: ["todo", "in_progress"] } }),
    repo.list("checkins", { eq: { date: today }, limit: 1 }),
    repo.list("reviews", { eq: { period: "daily", period_start: today }, limit: 1 }),
    repo.list("notification_log", { gte: { sent_at: new Date(now.getTime() - 2 * 86400000).toISOString() } }),
  ]);
  const due = dueNotifications({
    now, timeZone: profile.timezone, prefs: profile.notification_prefs, blocks, tasks,
    hasCheckin: checkins.length > 0, hasDailyReview: reviews.length > 0,
    alreadySent: new Set(log.map((l) => l.dedupe_key)), windowMinutes,
  });
  const sent: RunResult["sent"] = [];
  for (const n of due) {
    // Claim the dedupe key first so overlapping cron runs cannot double-send.
    let claimed;
    try {
      claimed = await repo.insert("notification_log", { kind: n.kind, dedupe_key: n.dedupeKey, title: n.title, body: n.body });
    } catch {
      continue; // unique violation: another run already sent it
    }
    const r = await sendToUser(repo, { title: n.title, body: n.body, url: n.url, tag: n.dedupeKey });
    await repo.update("notification_log", claimed.id, { delivered: r.accepted });
    sent.push({ kind: n.kind, accepted: r.accepted, failed: r.failed });
  }
  return { userId: repo.userId, due: due.length, sent };
}
