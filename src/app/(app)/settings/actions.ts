"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { getProfile, requireContext } from "@/lib/auth";
import { formToObject, run, type ActionResult } from "@/lib/actions";
import { timeHM } from "@/lib/validation";
import { generateToken, SCOPE_KEYS } from "@/lib/tokens";
import { isPushConfigured, sendToUser } from "@/lib/notifications/push";
import { wipeLocalUser } from "@/lib/data/local";
import { createServiceClient, createSessionClient } from "@/lib/supabase/server";
import { TABLE_NAMES } from "@/lib/data/types";

const subSchema = z.object({
  endpoint: z.string().url().startsWith("https://").max(2000),
  keys: z.object({ p256dh: z.string().min(10).max(500), auth: z.string().min(8).max(200) }),
});

export async function savePushSubscription(sub: unknown): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const s = subSchema.parse(sub);
    const ua = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
    const existing = await repo.list("push_subscriptions", { eq: { endpoint: s.endpoint } });
    if (existing[0]) await repo.update("push_subscriptions", existing[0].id, { p256dh: s.keys.p256dh, auth: s.keys.auth, user_agent: ua, failure_count: 0 });
    else await repo.insert("push_subscriptions", { endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth, user_agent: ua });
    revalidatePath("/settings");
    return "This device is subscribed";
  });
}

export async function removePushSubscription(endpoint: string): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    await repo.removeWhere("push_subscriptions", { endpoint: z.string().max(2000).parse(endpoint) });
    revalidatePath("/settings");
    return "Unsubscribed";
  });
}

export async function deletePushSubscription(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    await repo.remove("push_subscriptions", z.string().uuid().parse(fd.get("id")));
    revalidatePath("/settings");
    return "Removed";
  });
}

export async function sendTestPush(): Promise<ActionResult> {
  return run(async () => {
    if (!isPushConfigured()) throw new Error("Web Push is not configured on the server (VAPID keys missing)");
    const { repo } = await requireContext();
    const r = await sendToUser(repo, { title: "MentorOS test", body: "If you can read this, notifications reach this device.", url: "/settings", tag: "test" });
    if (r.accepted === 0) throw new Error(`No push service accepted the message (${r.failed} failed, ${r.removed} expired subscriptions removed)`);
    return `Push service accepted ${r.accepted} delivery(ies). Check the device: acceptance is not proof it was displayed.`;
  });
}

export async function saveNotificationPrefs(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const o = formToObject(fd);
    const d = z.object({
      morning_time: timeHM, checkin_time: timeHM, evening_time: timeHM,
      upcoming_lead_minutes: z.coerce.number().int().min(5).max(120),
    }).parse(o);
    const on = (k: string) => o[k] === "on";
    await repo.upsert("profiles", {
      notification_prefs: {
        ...d, enabled: on("enabled"),
        types: { morning: on("t_morning"), upcoming: on("t_upcoming"), study: on("t_study"), checkin: on("t_checkin"), evening: on("t_evening") },
      },
    }, ["user_id"]);
    revalidatePath("/settings");
    return "Notification preferences saved";
  });
}

export async function savePlannerPrefs(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const profile = await getProfile();
    const d = z.object({
      day_start: timeHM, day_end: timeHM,
      session_minutes: z.coerce.number().int().min(15).max(180),
      break_minutes: z.coerce.number().int().min(5).max(60),
    }).refine((x) => x.day_end > x.day_start, { message: "Day end must be after start" }).parse(formToObject(fd));
    await repo.upsert("profiles", { planner_prefs: { ...profile.planner_prefs, ...d } }, ["user_id"]);
    revalidatePath("/settings");
    return "Planner defaults saved";
  });
}

export type TokenResult = ActionResult & { token?: string };

export async function createApiToken(_: TokenResult, fd: FormData): Promise<TokenResult> {
  try {
    const { repo } = await requireContext();
    const name = z.string().trim().min(1, "Name the token").max(100).parse(fd.get("name"));
    const scopes = fd.getAll("scopes").map(String).filter((s) => (SCOPE_KEYS as string[]).includes(s));
    if (!scopes.includes("read")) scopes.unshift("read");
    const days = z.coerce.number().int().min(0).max(365).parse(fd.get("expires_days") ?? 90);
    const { token, hash, prefix } = generateToken();
    await repo.insert("api_tokens", {
      name, token_hash: hash, token_prefix: prefix, scopes,
      expires_at: days ? new Date(Date.now() + days * 86400000).toISOString() : null,
    });
    revalidatePath("/settings");
    return { ok: true, message: "Token created. Copy it now: it will not be shown again.", token };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed" };
  }
}

export async function revokeApiToken(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    await repo.update("api_tokens", z.string().uuid().parse(fd.get("id")), { revoked_at: new Date().toISOString() });
    revalidatePath("/settings");
    return "Token revoked";
  });
}

export async function deleteAllData(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    if (fd.get("confirm") !== "DELETE") throw new Error('Type DELETE to confirm');
    const ctx = await requireContext();
    if (ctx.mode === "demo") {
      await wipeLocalUser(ctx.userId);
    } else {
      // Children first; profiles row is reset rather than removed.
      for (const t of [...TABLE_NAMES].reverse()) if (t !== "profiles") await ctx.repo.removeWhere(t, {});
      await ctx.repo.upsert("profiles", { answers: {}, planner_prefs: {}, notification_prefs: {}, onboarding_completed: false, display_name: null }, ["user_id"]);
    }
    revalidatePath("/", "layout");
    return "All your MentorOS data was deleted";
  });
}

export async function deleteAccount(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const res = await run(async () => {
    if (fd.get("confirm") !== "DELETE MY ACCOUNT") throw new Error('Type DELETE MY ACCOUNT to confirm');
    const ctx = await requireContext();
    if (ctx.mode === "demo") throw new Error("Demo mode has no account; use 'Delete all data' instead");
    const service = createServiceClient();
    if (!service) throw new Error("Account deletion needs SUPABASE_SERVICE_ROLE_KEY on the server");
    // Cascading foreign keys remove every row owned by the user.
    const { error } = await service.auth.admin.deleteUser(ctx.userId);
    if (error) throw new Error(error.message);
    await (await createSessionClient()).auth.signOut();
  });
  if (!res.ok) return res;
  redirect("/login");
}
