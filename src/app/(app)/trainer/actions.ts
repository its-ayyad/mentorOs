"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getProfile, requireContext } from "@/lib/auth";
import { parseForm, run, type ActionResult } from "@/lib/actions";
import { checkbox, int, list, optInt, optText, optUrl, PROBLEM_SOURCES } from "@/lib/validation";
import { fetchCodeforcesProblem, MISTAKE_CATEGORIES, needsResolve, parseProblemUrl, RESOLVE_DELAY_DAYS } from "@/lib/trainer/problems";
import { addDays, localDate } from "@/lib/time";

const attemptSchema = z.object({
  problem_url: optUrl,
  // An empty select means "detect from the URL".
  source: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.enum(PROBLEM_SOURCES).optional()),
  title: optText(300),
  difficulty: optText(50),
  rating: optInt(0, 5000),
  topics: list,
  time_spent_minutes: optInt(0, 1440),
  solved: checkbox,
  solved_independently: checkbox,
  hints_used: int(0, 100, 0),
  language: optText(50),
  solution: optText(50000),
  time_complexity: optText(100),
  space_complexity: optText(100),
  mistakes: optText(5000),
  mistake_categories: list.pipe(z.array(z.enum(MISTAKE_CATEGORIES))),
  learned: optText(5000),
  verify: checkbox,
});

export async function logAttempt(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const profile = await getProfile();
    const d = parseForm(attemptSchema, fd);
    const parsed = d.problem_url ? parseProblemUrl(d.problem_url) : null;
    let title = d.title;
    let rating = d.rating;
    let topics = d.topics;
    let verified = false;
    let note = "";
    let verifyFailure = "";

    if (d.verify && parsed?.source === "codeforces" && parsed.contestId && parsed.index) {
      try {
        const info = await fetchCodeforcesProblem(parsed.contestId, parsed.index);
        if (info) {
          verified = true;
          title = title ?? info.name;
          rating = rating ?? info.rating;
          topics = [...new Set([...topics, ...info.tags])];
          if (d.title && d.title.toLowerCase() !== info.name.toLowerCase()) note = ` (Codeforces lists this problem as “${info.name}”)`;
        } else verifyFailure = "the Codeforces API does not list this problem";
      } catch {
        verifyFailure = "the Codeforces API could not be reached";
      }
    }
    if (!title) {
      throw new Error(
        verifyFailure
          ? `Could not verify this problem: ${verifyFailure}. Enter the title yourself.`
          : "Enter the problem title (MentorOS never guesses titles; Codeforces URLs can be verified automatically)",
      );
    }
    const source = d.source && d.source !== "other" ? d.source : parsed?.source ?? (d.problem_url ? "other" : "custom");
    const solved_independently = d.solved && d.solved_independently;
    const pending = needsResolve({ solved: d.solved, solved_independently, hints_used: d.hints_used });
    const today = localDate(new Date(), profile.timezone);
    await repo.insert("coding_attempts", {
      problem_url: d.problem_url, source, problem_ref: parsed?.ref ?? null, title, verified,
      difficulty: d.difficulty, rating, topics, time_spent_minutes: d.time_spent_minutes, solved: d.solved,
      solved_independently, hints_used: d.hints_used, language: d.language, solution: d.solution,
      time_complexity: d.time_complexity, space_complexity: d.space_complexity, mistakes: d.mistakes,
      mistake_categories: d.mistake_categories, learned: d.learned,
      resolve_status: pending ? "pending" : "not_needed",
      next_review_date: pending ? addDays(today, RESOLVE_DELAY_DAYS) : null,
    });
    revalidatePath("/trainer");
    if (verifyFailure) note = ` (saved unverified: ${verifyFailure})`;
    return `Attempt logged${verified ? " (verified via Codeforces API)" : ""}${note}${pending ? ` — re-solve scheduled in ${RESOLVE_DELAY_DAYS} days` : ""}`;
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
