import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isDemoMode, isSupabaseConfigured, DEFAULT_TIMEZONE } from "./env";
import { DEMO_USER_ID, localRepo } from "./data/local";
import { supabaseRepo } from "./data/supabase";
import { createSessionClient } from "./supabase/server";
import type { Repo } from "./data/repo";
import type { Profile } from "./data/types";

export interface AppContext {
  mode: "demo" | "supabase";
  userId: string;
  email: string | null;
  repo: Repo;
}

/** Returns the current user's context, or null if nobody is signed in. */
export const getOptionalContext = cache(async (): Promise<AppContext | null> => {
  // Personal data must never be prerendered into a static page.
  await connection();
  if (isDemoMode()) {
    return { mode: "demo", userId: DEMO_USER_ID, email: null, repo: localRepo(DEMO_USER_ID) };
  }
  if (!isSupabaseConfigured()) return null;
  const client = await createSessionClient();
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return null;
  return { mode: "supabase", userId: data.user.id, email: data.user.email ?? null, repo: supabaseRepo(client, data.user.id) };
});

/** Use in pages and server actions that require a signed-in user. */
export async function requireContext(): Promise<AppContext> {
  const ctx = await getOptionalContext();
  if (!ctx) {
    if (!isSupabaseConfigured() && !isDemoMode()) redirect("/setup");
    redirect("/login");
  }
  return ctx;
}

export const getProfile = cache(async (): Promise<Profile> => {
  const ctx = await requireContext();
  return loadProfile(ctx.repo);
});

export async function loadProfile(repo: Repo): Promise<Profile> {
  const rows = await repo.list("profiles", { limit: 1 });
  if (rows[0]) return normalizeProfile(rows[0]);
  // The signup trigger normally creates this row; create it if missing.
  return normalizeProfile(await repo.upsert("profiles", { timezone: DEFAULT_TIMEZONE }, ["user_id"]));
}

function normalizeProfile(p: Profile): Profile {
  return {
    ...p,
    timezone: p.timezone || DEFAULT_TIMEZONE,
    answers: p.answers ?? {},
    planner_prefs: p.planner_prefs ?? {},
    notification_prefs: p.notification_prefs ?? {},
  };
}
