import "server-only";
import { z } from "zod";
import type { Repo } from "../data/repo";
import type { CodingAttempt } from "../data/types";
import { addDays, localDate } from "../time";
import { checkbox, int, list, optInt, optText, optUrl, PROBLEM_SOURCES } from "../validation";
import { fetchCodeforcesProblem, MISTAKE_CATEGORIES, needsResolve, parseProblemUrl, RESOLVE_DELAY_DAYS } from "./problems";

export const attemptSchema = z.object({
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

/** Saves one attempt. Titles are never guessed: they come from the user or the Codeforces API. */
export async function saveAttempt(repo: Repo, timeZone: string, d: z.infer<typeof attemptSchema>): Promise<{ attempt: CodingAttempt; message: string }> {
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
  const today = localDate(new Date(), timeZone);
  const attempt = await repo.insert("coding_attempts", {
    problem_url: d.problem_url, source, problem_ref: parsed?.ref ?? null, title, verified,
    difficulty: d.difficulty, rating, topics, time_spent_minutes: d.time_spent_minutes, solved: d.solved,
    solved_independently, hints_used: d.hints_used, language: d.language, solution: d.solution,
    time_complexity: d.time_complexity, space_complexity: d.space_complexity, mistakes: d.mistakes,
    mistake_categories: d.mistake_categories, learned: d.learned,
    resolve_status: pending ? "pending" : "not_needed",
    next_review_date: pending ? addDays(today, RESOLVE_DELAY_DAYS) : null,
  });
  if (verifyFailure) note = ` (saved unverified: ${verifyFailure})`;
  return {
    attempt,
    message: `Attempt logged${verified ? " (verified via Codeforces API)" : ""}${note}${pending ? ` — re-solve scheduled in ${RESOLVE_DELAY_DAYS} days` : ""}`,
  };
}
