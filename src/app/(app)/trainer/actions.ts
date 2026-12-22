"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getProfile, requireContext } from "@/lib/auth";
import { parseForm, run, type ActionResult } from "@/lib/actions";
import { RESOLVE_DELAY_DAYS } from "@/lib/trainer/problems";
import { attemptSchema, saveAttempt } from "@/lib/trainer/log";
import { addDays, localDate } from "@/lib/time";

export async function logAttempt(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const profile = await getProfile();
    const { message } = await saveAttempt(repo, profile.timezone, parseForm(attemptSchema, fd));
    revalidatePath("/trainer");
    return message;
  });
}

export async function recordResolve(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const profile = await getProfile();
    const id = z.string().uuid().parse(fd.get("id"));
    const success = fd.get("result") === "success";
    const a = await repo.get("coding_attempts", id);
    if (!a) throw new Error("Attempt not found");
    const today = localDate(new Date(), profile.timezone);
    await repo.update("coding_attempts", id, {
      resolve_status: success ? "success" : "pending",
      review_count: a.review_count + 1,
      next_review_date: success ? null : addDays(today, RESOLVE_DELAY_DAYS),
    });
    revalidatePath("/trainer");
    return success ? "Marked as re-solved" : `Rescheduled for ${addDays(today, RESOLVE_DELAY_DAYS)}`;
  });
}

export async function deleteAttempt(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    await repo.remove("coding_attempts", z.string().uuid().parse(fd.get("id")));
    revalidatePath("/trainer");
    return "Deleted";
  });
}
