"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getProfile, requireContext } from "@/lib/auth";
import { parseForm, run, type ActionResult } from "@/lib/actions";
import { dateISO, sessionSchema } from "@/lib/validation";
import { skillByKey } from "@/lib/skills/catalog";
import { localDate, localTime, zonedToUtc } from "@/lib/time";

export async function logSession(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const tz = (await getProfile()).timezone;
    const d = parseForm(sessionSchema, fd);
    if (d.skill_key && !skillByKey(d.skill_key)) throw new Error("Unknown skill");
    if (d.resource_id && !(await repo.get("resources", d.resource_id))) throw new Error("Resource not found");
    if (d.goal_id && !(await repo.get("goals", d.goal_id))) throw new Error("Goal not found");
    const now = new Date();
    const start = d.date && d.start_time
      ? zonedToUtc(d.date, d.start_time, tz)
      : d.date
        ? zonedToUtc(d.date, localTime(new Date(now.getTime() - d.duration_minutes * 60000), tz), tz)
        : new Date(now.getTime() - d.duration_minutes * 60000);
    if (start.getTime() > now.getTime() + 60000) throw new Error("Sessions are logged after they happen; the start time is in the future");
    await repo.insert("learning_sessions", {
      started_at: start.toISOString(), duration_minutes: d.duration_minutes, kind: d.kind, title: d.title,
      skill_key: d.skill_key, resource_id: d.resource_id, goal_id: d.goal_id, productivity: d.productivity, notes: d.notes,
    });
    revalidatePath("/", "layout");
    return `Logged ${d.duration_minutes} min (${localDate(start, tz)})`;
  });
}

export async function logNote(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const d = parseForm(z.object({
      date: dateISO,
      kind: z.enum(["productivity_note", "missed_commitment", "win", "distraction"]),
      content: z.string().trim().min(1).max(2000),
    }), fd);
    await repo.insert("activity_logs", d);
    revalidatePath("/log");
    return "Noted";
  });
}

export async function deleteLogEntry(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const table = z.enum(["learning_sessions", "activity_logs"]).parse(fd.get("table"));
    await repo.remove(table, z.string().uuid().parse(fd.get("id")));
    revalidatePath("/", "layout");
    return "Deleted";
  });
}
