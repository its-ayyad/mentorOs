import { timingSafeEqual } from "node:crypto";
import { isDemoMode } from "@/lib/env";
import { cronSecret } from "@/lib/env.server";
import { localRepo } from "@/lib/data/local";
import { supabaseRepo } from "@/lib/data/supabase";
import { createServiceClient } from "@/lib/supabase/server";
import { isPushConfigured } from "@/lib/notifications/push";
import { runForUser, type RunResult } from "@/lib/notifications/run";

// Called by a scheduler (Vercel Cron, Supabase pg_cron or GitHub Actions) with
// `Authorization: Bearer $CRON_SECRET`. Vercel Cron sends that header
// automatically when CRON_SECRET is set in the project.
export const dynamic = "force-dynamic";

function authorized(req: Request): boolean {
  const secret = cronSecret();
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!isPushConfigured()) return Response.json({ ok: false, reason: "Web Push is not configured" }, { status: 503 });

  const windowMinutes = Math.min(180, Math.max(5, Number(process.env.NOTIFICATION_WINDOW_MINUTES ?? 60)));
  const now = new Date();
  const results: RunResult[] = [];

  if (isDemoMode()) {
    results.push(await runForUser(localRepo(), now, windowMinutes));
  } else {
    const service = createServiceClient();
    if (!service) return Response.json({ ok: false, reason: "SUPABASE_SECRET_KEY is not set" }, { status: 503 });
    const { data, error } = await service.from("push_subscriptions").select("user_id");
    if (error) return Response.json({ ok: false, reason: error.message }, { status: 500 });
    for (const userId of new Set((data ?? []).map((r) => r.user_id as string))) {
      try {
        results.push(await runForUser(supabaseRepo(service, userId), now, windowMinutes));
      } catch (e) {
        console.error("notification run failed", e);
      }
    }
  }
  return Response.json({
    ok: true,
    ranAt: now.toISOString(),
    users: results.length,
    notifications: results.reduce((n, r) => n + r.sent.length, 0),
    accepted: results.reduce((n, r) => n + r.sent.reduce((m, s) => m + s.accepted, 0), 0),
  });
}

export const POST = GET;
