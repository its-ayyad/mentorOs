"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getProfile, requireContext } from "@/lib/auth";
import { parseForm, run, type ActionResult } from "@/lib/actions";
import { BLOCK_CATEGORIES, calendarEventSchema, checkinSchema, dateISO, timeHM } from "@/lib/validation";
import { generateSchedule, reflow, type FixedItem, type WorkItem } from "@/lib/planner/generate";
import { addDays, daysBetween, localDate, localMinutes, minutesToTime, timeToMinutes, zonedToUtc } from "@/lib/time";
import { parseIcs } from "@/lib/integrations/ics";
import type { Repo } from "@/lib/data/repo";
import type { BlockCategory, CalendarEvent, PlanBlock } from "@/lib/data/types";
import { plural } from "@/lib/text";

const revalidate = () => revalidatePath("/", "layout");

export async function saveCheckin(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const d = parseForm(checkinSchema, fd);
    const hours = Math.round(((timeToMinutes(d.available_end) - timeToMinutes(d.available_start)) / 60) * 10) / 10;
    await repo.upsert("checkins", { ...d, available_hours: hours }, ["user_id", "date"]);
    revalidate();
    return "Check-in saved. Now generate your schedule.";
  });
}

export async function addCalendarEvent(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const tz = (await getProfile()).timezone;
    const d = parseForm(calendarEventSchema, fd);
    await repo.insert("calendar_events", {
      title: d.title, kind: d.kind, location: d.location, notes: d.notes, source: "manual",
      starts_at: zonedToUtc(d.date, d.start, tz).toISOString(), ends_at: zonedToUtc(d.date, d.end, tz).toISOString(),
    });
    revalidate();
    return "Commitment added";
  });
}

export async function deleteCalendarEvent(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    await repo.remove("calendar_events", z.string().uuid().parse(fd.get("id")));
    revalidate();
    return "Removed from MentorOS";
  });
}

export async function importIcs(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const tz = (await getProfile()).timezone;
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose an .ics file");
    if (file.size > 2_000_000) throw new Error("File larger than 2 MB");
    const today = localDate(new Date(), tz);
    const events = parseIcs(await file.text(), {
      timeZone: tz,
      windowStart: zonedToUtc(addDays(today, -1), "00:00", tz),
      windowEnd: zonedToUtc(addDays(today, 60), "00:00", tz),
    });
    if (!events.length) throw new Error("No events found in the next 60 days");
    const kind = z.enum(["class", "appointment", "event", "commitment"]).catch("event").parse(fd.get("kind"));
    for (const e of events.slice(0, 1000)) {
      await repo.upsert("calendar_events", {
        source: "ics", external_id: e.uid, title: e.title, location: e.location, kind,
        starts_at: e.start.toISOString(), ends_at: e.end.toISOString(),
      }, ["user_id", "source", "external_id"]);
    }
    revalidate();
    return `Imported ${plural(Math.min(events.length, 1000), "event")} for the next 60 days`;
  });
}

async function eventsForDay(repo: Repo, date: string, tz: string): Promise<CalendarEvent[]> {
  return repo.list("calendar_events", {
    gte: { ends_at: zonedToUtc(date, "00:00", tz).toISOString() },
    lt: { starts_at: zonedToUtc(addDays(date, 1), "00:00", tz).toISOString() },
    order: [{ column: "starts_at" }],
  });
}

function eventMinutes(e: CalendarEvent, date: string, tz: string): [number, number] {
  const dayStart = zonedToUtc(date, "00:00", tz).getTime();
  const s = Math.max(0, Math.round((new Date(e.starts_at).getTime() - dayStart) / 60000));
  const en = Math.min(24 * 60, Math.round((new Date(e.ends_at).getTime() - dayStart) / 60000));
  return [s, en];
}

export async function generatePlan(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const profile = await getProfile();
    const tz = profile.timezone;
    const date = dateISO.parse(fd.get("date"));
    const [checkin] = await repo.list("checkins", { eq: { date }, limit: 1 });
    if (!checkin) throw new Error("Complete the morning check-in for this day first");

    const [events, tasks, goals, resources, attempts, existing] = await Promise.all([
      eventsForDay(repo, date, tz),
      repo.list("tasks", { in: { status: ["todo", "in_progress"] } }),
      repo.list("goals"),
      repo.list("resources", { eq: { status: "in_progress", owned: true } }),
      repo.list("coding_attempts", { eq: { resolve_status: "pending" }, lte: { next_review_date: date } }),
      repo.list("plan_blocks", { eq: { date } }),
    ]);
    const goalPriority = new Map(goals.map((g) => [g.id, g.priority]));
    const activeGoals = goals.filter((g) => !["completed", "abandoned"].includes(g.status));

    const fixed: FixedItem[] = events.map((e) => {
      const [start, end] = eventMinutes(e, date, tz);
      return { title: e.title, start, end, category: e.kind === "class" ? "university" : "commitment" };
    });

    const work: WorkItem[] = tasks
      .filter((t) => !t.due_date || daysBetween(date, t.due_date) <= 14)
      .map((t) => ({
        title: t.title,
        minutes: t.estimated_minutes ?? 45,
        category: t.category === "other" ? "personal" : t.category,
        priority: t.priority,
        dueInDays: t.due_date ? daysBetween(date, t.due_date) : null,
        goalPriority: t.goal_id ? goalPriority.get(t.goal_id) ?? null : null,
        deep: t.category === "study" || t.category === "practice",
        taskId: t.id,
        goalId: t.goal_id,
      }));

    if (attempts.length) {
      work.push({
        title: `Re-solve: ${attempts.slice(0, 3).map((a) => a.title).join(", ")}${attempts.length > 3 ? ` +${attempts.length - 3}` : ""}`,
        minutes: Math.min(90, 30 * attempts.length), category: "practice", priority: 2, dueInDays: 0, goalPriority: null, deep: true,
      });
    }
    // Continue owned, in-progress resources, preferring ones tied to top-priority goals' skills.
    const resourceScore = (skills: string[]) =>
      Math.min(5, ...activeGoals.filter((g) => g.related_skills.some((s) => skills.includes(s))).map((g) => g.priority));
    for (const r of [...resources].sort((a, b) => resourceScore(a.related_skills) - resourceScore(b.related_skills)).slice(0, 2)) {
      const p = resourceScore(r.related_skills);
      work.push({
        title: `Study: ${r.name}`, minutes: 60, category: "study", priority: p <= 4 ? p : 3, dueInDays: null,
        goalPriority: null, deep: true, resourceId: r.id,
      });
    }
    if (!work.length) throw new Error("Nothing to schedule: add tasks, mark a resource as in progress, or log coding attempts first");

    const blocks = generateSchedule({
      windowStart: checkin.available_start, windowEnd: checkin.available_end, energy: checkin.energy, fixed, work,
      sessionMinutes: profile.planner_prefs.session_minutes, breakMinutes: profile.planner_prefs.break_minutes,
    });

    // Replace anything not yet done; keep completed blocks as history.
    for (const b of existing) if (b.status !== "done") await repo.remove("plan_blocks", b.id);
    await repo.insertMany("plan_blocks", blocks.map((b, i) => ({
      date, title: b.title, category: b.category, fixed: b.fixed, position: i, source: "generator" as const,
      start_at: zonedToUtc(date, minutesToTime(b.start), tz).toISOString(),
      end_at: zonedToUtc(date, minutesToTime(b.end), tz).toISOString(),
      task_id: b.taskId ?? null, goal_id: b.goalId ?? null, resource_id: b.resourceId ?? null,
    })));
    revalidate();
    return `Generated ${blocks.length} blocks`;
  });
}

export async function addBlock(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const tz = (await getProfile()).timezone;
    const d = parseForm(z.object({
      date: dateISO, title: z.string().trim().min(1).max(200), start: timeHM, end: timeHM,
      category: z.enum(BLOCK_CATEGORIES), fixed: z.preprocess((v) => v === "on", z.boolean()),
    }).refine((x) => x.end > x.start, { message: "End must be after start", path: ["end"] }), fd);
    const count = (await repo.list("plan_blocks", { eq: { date: d.date } })).length;
    await repo.insert("plan_blocks", {
      date: d.date, title: d.title, category: d.category, fixed: d.fixed, source: "manual", position: count,
      start_at: zonedToUtc(d.date, d.start, tz).toISOString(), end_at: zonedToUtc(d.date, d.end, tz).toISOString(),
    });
    revalidate();
    return "Block added";
  });
}

export async function setBlockStatus(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const id = z.string().uuid().parse(fd.get("id"));
    const status = z.enum(["planned", "done", "skipped"]).parse(fd.get("status"));
    const before = await repo.get("plan_blocks", id);
    if (!before) throw new Error("Block not found");
    const block = await repo.update("plan_blocks", id, { status });
    // The session logged for this block (if any) is replaced or removed.
    await repo.removeWhere("learning_sessions", { plan_block_id: id });
    // Undoing a completed block reopens the task it completed.
    if (before.status === "done" && status !== "done" && block.task_id) {
      const task = await repo.get("tasks", block.task_id);
      if (task?.status === "done") await repo.update("tasks", task.id, { status: "todo", completed_at: null });
    }
    // Completing a block linked to a task completes the task too.
    if (status === "done" && block.task_id) {
      const task = await repo.get("tasks", block.task_id);
      const remaining = (await repo.list("plan_blocks", { eq: { task_id: block.task_id, status: "planned" } })).length;
      if (task && task.status !== "done" && remaining === 0) {
        await repo.update("tasks", task.id, { status: "done", completed_at: new Date().toISOString() });
      }
    }
    // Completed study/practice blocks become learning sessions in the activity log.
    // A block finished before its planned end is logged as ending now, so the
    // activity log never contains sessions that start in the future.
    if (status === "done" && ["study", "practice", "career", "university"].includes(block.category)) {
      const minutes = Math.max(1, Math.round((new Date(block.end_at).getTime() - new Date(block.start_at).getTime()) / 60000));
      const now = Date.now();
      const plannedStart = new Date(block.start_at).getTime();
      const start = plannedStart + minutes * 60000 <= now ? plannedStart : now - minutes * 60000;
      await repo.insert("learning_sessions", {
        started_at: new Date(start).toISOString(),
        duration_minutes: minutes,
        plan_block_id: block.id,
        kind: block.category === "practice" ? "practice" : "study",
        title: block.title, goal_id: block.goal_id, task_id: block.task_id, resource_id: block.resource_id,
        notes: "Completed planned block",
      });
    }
    revalidate();
    return "Updated";
  });
}

export async function deleteBlock(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    await repo.remove("plan_blocks", z.string().uuid().parse(fd.get("id")));
    revalidate();
    return "Removed";
  });
}

/** Persists a drag-and-drop order: fixed blocks stay put, the rest are re-timed. */
export async function reorderBlocks(date: string, ids: string[]): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const tz = (await getProfile()).timezone;
    dateISO.parse(date);
    z.array(z.string().uuid()).max(200).parse(ids);
    const blocks = await repo.list("plan_blocks", { eq: { date } });
    const byId = new Map(blocks.map((b) => [b.id, b]));
    if (ids.length !== blocks.length || ids.some((id) => !byId.has(id))) throw new Error("The plan changed; reload and try again");
    const [checkin] = await repo.list("checkins", { eq: { date }, limit: 1 });
    const toMin = (iso: string) => localMinutes(new Date(iso), tz);
    const ordered = ids.map((id) => byId.get(id)!);
    const windowStart = checkin ? timeToMinutes(checkin.available_start) : Math.min(...ordered.map((b) => toMin(b.start_at)));
    const windowEnd = checkin ? timeToMinutes(checkin.available_end) : Math.max(...ordered.map((b) => toMin(b.end_at)));
    const result = reflow(ordered.map((b) => ({ id: b.id, start: toMin(b.start_at), end: toMin(b.end_at), fixed: b.fixed })), windowStart, windowEnd);
    for (const [i, r] of result.entries()) {
      const b = byId.get(r.id)!;
      const start_at = zonedToUtc(date, minutesToTime(r.start), tz).toISOString();
      const end_at = zonedToUtc(date, minutesToTime(Math.min(r.end, 24 * 60)), tz).toISOString();
      if (b.start_at !== start_at || b.end_at !== end_at || b.position !== i) {
        await repo.update("plan_blocks", b.id, { start_at, end_at, position: i });
      }
    }
    revalidate();
    return "Schedule updated";
  });
}

export async function decideProposal(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const tz = (await getProfile()).timezone;
    const id = z.string().uuid().parse(fd.get("id"));
    const approve = fd.get("decision") === "approve";
    const p = await repo.get("schedule_proposals", id);
    if (!p || p.status !== "pending") throw new Error("Proposal not found or already decided");
    if (approve) {
      const existing = await repo.list("plan_blocks", { eq: { date: p.date } });
      for (const b of existing) if (b.status === "planned") await repo.remove("plan_blocks", b.id);
      await repo.insertMany("plan_blocks", p.blocks.map((b, i): Partial<PlanBlock> => ({
        date: p.date, title: b.title, category: b.category as BlockCategory, notes: b.notes ?? null, position: i,
        fixed: b.category === "commitment", source: "claude_proposal",
        start_at: zonedToUtc(p.date, b.start, tz).toISOString(), end_at: zonedToUtc(p.date, b.end, tz).toISOString(),
      })));
    }
    await repo.update("schedule_proposals", id, { status: approve ? "approved" : "rejected", decided_at: new Date().toISOString() });
    revalidate();
    return approve ? "Proposal applied to your plan" : "Proposal rejected";
  });
}
