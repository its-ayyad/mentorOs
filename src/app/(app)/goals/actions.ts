"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { parseForm, run, type ActionResult } from "@/lib/actions";
import { GOAL_STATUSES, goalSchema, int, optNum, optText, taskSchema, TASK_STATUSES } from "@/lib/validation";
import type { Repo } from "@/lib/data/repo";

async function checkParent(repo: Repo, parentId: string | null, selfId?: string) {
  if (!parentId) return;
  if (parentId === selfId) throw new Error("A goal cannot be its own parent");
  if (!(await repo.get("goals", parentId))) throw new Error("Parent goal not found");
}

export async function createGoal(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const data = parseForm(goalSchema, fd);
    await checkParent(repo, data.parent_id);
    const goal = await repo.insert("goals", data);
    await repo.insert("goal_progress", { goal_id: goal.id, progress: goal.progress, metric_value: goal.metric_current, status: goal.status, note: "Goal created" });
    revalidatePath("/goals");
    return "Goal created";
  });
}

export async function updateGoal(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const id = z.string().uuid().parse(fd.get("id"));
    const data = parseForm(goalSchema, fd);
    await checkParent(repo, data.parent_id, id);
    const before = await repo.get("goals", id);
    if (!before) throw new Error("Goal not found");
    await repo.update("goals", id, data);
    if (before.progress !== data.progress || before.status !== data.status || before.metric_current !== data.metric_current) {
      await repo.insert("goal_progress", { goal_id: id, progress: data.progress, metric_value: data.metric_current, status: data.status, note: "Edited" });
    }
    revalidatePath("/goals");
    revalidatePath(`/goals/${id}`);
    return "Goal updated";
  });
}

const progressSchema = z.object({
  id: z.string().uuid(),
  progress: int(0, 100, 0),
  metric_value: optNum(-1e9, 1e9),
  status: z.enum(GOAL_STATUSES),
  note: optText(2000),
});

export async function recordProgress(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const d = parseForm(progressSchema, fd);
    await repo.update("goals", d.id, {
      progress: d.progress,
      status: d.progress === 100 && d.status !== "abandoned" ? "completed" : d.status,
      ...(d.metric_value != null ? { metric_current: d.metric_value } : {}),
    });
    await repo.insert("goal_progress", { goal_id: d.id, progress: d.progress, metric_value: d.metric_value, status: d.status, note: d.note });
    revalidatePath(`/goals/${d.id}`);
    revalidatePath("/goals");
    return "Progress recorded";
  });
}

export async function deleteGoal(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { repo } = await requireContext();
  const id = z.string().uuid().parse(fd.get("id"));
  await repo.remove("goals", id);
  revalidatePath("/goals");
  redirect("/goals");
}

// ---- Tasks (shared by Goals and Planner) ----

export async function createTask(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const data = parseForm(taskSchema, fd);
    if (data.goal_id && !(await repo.get("goals", data.goal_id))) throw new Error("Goal not found");
    await repo.insert("tasks", data);
    revalidatePath("/", "layout");
    return "Task added";
  });
}

export async function setTaskStatus(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const id = z.string().uuid().parse(fd.get("id"));
    const status = z.enum(TASK_STATUSES).parse(fd.get("status"));
    await repo.update("tasks", id, { status, completed_at: status === "done" ? new Date().toISOString() : null });
    revalidatePath("/", "layout");
    return "Task updated";
  });
}

export async function deleteTask(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    await repo.remove("tasks", z.string().uuid().parse(fd.get("id")));
    revalidatePath("/", "layout");
    return "Task deleted";
  });
}
