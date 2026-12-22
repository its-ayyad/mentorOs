"use server";

import { revalidatePath } from "next/cache";
import { getProfile, requireContext } from "@/lib/auth";
import { formToObject, run, type ActionResult } from "@/lib/actions";
import { ONBOARDING_SECTIONS, sanitizeAnswers } from "@/lib/onboarding";
import { isValidTimeZone } from "@/lib/time";

/** Saves one section of the onboarding interview (also used by the profile editor). */
export async function saveAnswers(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const section = ONBOARDING_SECTIONS.find((s) => s.key === fd.get("section"));
    if (!section) throw new Error("Unknown section");
    const clean = sanitizeAnswers(section.fields, formToObject(fd));
    const profile = await getProfile();
    const answers = { ...profile.answers, ...clean };
    const planner = { ...profile.planner_prefs };
    if (typeof answers.day_start === "string") planner.day_start = answers.day_start;
    if (typeof answers.day_end === "string") planner.day_end = answers.day_end;
    if (typeof answers.session_length === "number") planner.session_minutes = answers.session_length;
    await repo.upsert("profiles", {
      answers,
      planner_prefs: planner,
      display_name: (answers.display_name as string | null) ?? profile.display_name,
      onboarding_completed: profile.onboarding_completed || fd.get("complete") === "1",
    }, ["user_id"]);
    revalidatePath("/", "layout");
    return `${section.title} saved`;
  });
}

export async function saveTimezone(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const tz = String(fd.get("timezone") ?? "").trim();
    if (!isValidTimeZone(tz)) throw new Error("Unknown timezone (use an IANA name like Asia/Amman)");
    await repo.upsert("profiles", { timezone: tz }, ["user_id"]);
    revalidatePath("/", "layout");
    return "Timezone saved";
  });
}
