import "server-only";
import * as webpush from "web-push";
import { vapidConfig } from "../env.server";
import type { Repo } from "../data/repo";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export function isPushConfigured() {
  return vapidConfig() !== null;
}

/**
 * Sends a notification to every subscription of the repo's user. Subscriptions
 * the push service reports as gone (404/410) are deleted. Returns how many
 * deliveries the push service accepted — acceptance is not proof the device
 * displayed it.
 */
export async function sendToUser(repo: Repo, payload: PushPayload): Promise<{ accepted: number; failed: number; removed: number }> {
  const cfg = vapidConfig();
  if (!cfg) throw new Error("Web Push is not configured (set NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT)");
  const subs = await repo.list("push_subscriptions");
  let accepted = 0, failed = 0, removed = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
        { vapidDetails: cfg, TTL: 60 * 60, urgency: "normal" },
      );
      accepted++;
      await repo.update("push_subscriptions", s.id, { last_success_at: new Date().toISOString(), failure_count: 0 });
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await repo.remove("push_subscriptions", s.id);
        removed++;
      } else {
        failed++;
        await repo.update("push_subscriptions", s.id, { failure_count: s.failure_count + 1 });
      }
    }
  }));
  return { accepted, failed, removed };
}
