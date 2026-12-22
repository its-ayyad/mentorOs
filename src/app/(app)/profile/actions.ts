"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getProfile, requireContext } from "@/lib/auth";
import { formToObject, parseForm, run, type ActionResult } from "@/lib/actions";
import { ESSENTIAL_FIELDS, ONBOARDING_SECTIONS, visibleFields } from "@/lib/onboarding";
import { FACT_CATEGORIES, saveProfileAnswers } from "@/lib/profile";
import { isValidTimeZone } from "@/lib/time";

const timezone = z.string().trim().refine(isValidTimeZone, "Unknown timezone (use an IANA name like Asia/Amman)");

/** Saves one optional section of the profile. */
export async function saveAnswers(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const section = ONBOARDING_SECTIONS.find((s) => s.key === fd.get("section"));
    if (!section) throw new Error("Unknown section");
    const profile = await getProfile();
    await saveProfileAnswers(repo, visibleFields(section, profile.answers), formToObject(fd));
    revalidatePath("/", "layout");
    return `${section.title} saved`;
  });
}

/** The essentials: the onboarding form and the first card of the profile page. */
export async function saveEssentials(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const onboarding = fd.get("onboarding") === "1";
  const res = await run(async () => {
    const { repo } = await requireContext();
    await saveProfileAnswers(repo, ESSENTIAL_FIELDS, formToObject(fd), {
      timezone: timezone.parse(fd.get("timezone")),
      onboarding_completed: onboarding,
    });
    revalidatePath("/", "layout");
    return "Saved";
  });
  if (res.ok && onboarding) redirect("/mentor");
  return res;
}

export async function skipOnboarding(): Promise<ActionResult> {
  const res = await run(async () => {
    const { repo } = await requireContext();
    await repo.upsert("profiles", { onboarding_completed: true }, ["user_id"]);
    revalidatePath("/", "layout");
  });
  if (res.ok) redirect("/mentor");
  return res;
}

export async function addFact(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const d = parseForm(z.object({ category: z.enum(FACT_CATEGORIES), content: z.string().trim().min(1, "Write something first").max(1000) }), fd);
    await repo.insert("profile_facts", { ...d, basis: "stated", source: "app" });
    revalidatePath("/", "layout");
    return "Added";
  });
}

export async function editFact(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const d = parseForm(z.object({ id: z.string().uuid(), content: z.string().trim().min(1, "Write something first").max(1000) }), fd);
    const fact = await repo.get("profile_facts", d.id);
    if (!fact) throw new Error("Not found");
    // An observation is tied to its evidence, so rewording it would misrepresent the result.
    if (fact.basis === "observed") throw new Error("Observed results can't be reworded. Forget it instead if it's wrong.");
    await repo.update("profile_facts", d.id, { content: d.content });
    revalidatePath("/", "layout");
    return "Updated";
  });
}

export async function deleteFact(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    await repo.remove("profile_facts", z.string().uuid().parse(fd.get("id")));
    revalidatePath("/", "layout");
    return "Forgotten";
  });
}
