import "server-only";
import type { Repo } from "./data/repo";
import type { FactCategory, Profile, ProfileFact } from "./data/types";
import { loadProfile } from "./auth";
import { sanitizeAnswers, type FieldDef } from "./onboarding";

/** Validates answers for the given fields and merges them into the profile. */
export async function saveProfileAnswers(
  repo: Repo,
  fields: FieldDef[],
  input: Record<string, unknown>,
  extra: { timezone?: string; onboarding_completed?: boolean } = {},
): Promise<Profile> {
  const clean = sanitizeAnswers(fields, input);
  const profile = await loadProfile(repo);
  const answers = { ...profile.answers, ...clean };
  const planner = { ...profile.planner_prefs };
  if (typeof clean.day_start === "string") planner.day_start = clean.day_start;
  if (typeof clean.day_end === "string") planner.day_end = clean.day_end;
  if (typeof clean.session_length === "number") planner.session_minutes = clean.session_length;
  if (planner.day_start && planner.day_end && planner.day_end <= planner.day_start) {
    throw new Error("The end of your day must be after its start");
  }
  return repo.upsert("profiles", {
    answers,
    planner_prefs: planner,
    display_name: "display_name" in clean ? (clean.display_name as string | null) : profile.display_name,
    onboarding_completed: profile.onboarding_completed || !!extra.onboarding_completed,
    ...(extra.timezone ? { timezone: extra.timezone } : {}),
  }, ["user_id"]);
}

export const FACT_CATEGORY_LABEL: Record<FactCategory, string> = {
  background: "Background", experience: "Experience", skill: "Skills you've described", project: "Projects",
  ambition: "Ambitions", priority: "Priorities", commitment: "Commitments", interest: "Interests",
  preference: "How you like to work", constraint: "Constraints", strength: "Strengths", challenge: "Challenges", other: "Other",
};
export const FACT_CATEGORIES = Object.keys(FACT_CATEGORY_LABEL) as [FactCategory, ...FactCategory[]];
export const FACT_SOURCE_LABEL: Record<ProfileFact["source"], string> = {
  conversation: "from a conversation", assessment: "from an assessment", project: "from a project",
  practice: "from practice", app: "added by you",
};

/** Submitted project evidence that no mentor assessment has reviewed yet. */
export const awaitingReview = (facts: ProfileFact[]) =>
  facts.filter((f) => f.status === "active" && f.category === "project" && f.evidence_url && f.skill_key && !f.reviewed_at);
