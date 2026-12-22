import "server-only";
import { supabaseKeyKind } from "./supabase/keys";

// Secrets. `server-only` makes the build fail if client code ever imports this file.

/**
 * Elevated Supabase key; it bypasses Row Level Security.
 * SUPABASE_SECRET_KEY (sb_secret_…) wins. SUPABASE_SERVICE_ROLE_KEY is the
 * legacy fallback. A publishable or anon key put here by mistake is ignored.
 */
export function supabaseSecretKey(): string | null {
  for (const value of [process.env.SUPABASE_SECRET_KEY, process.env.SUPABASE_SERVICE_ROLE_KEY]) {
    const key = value?.trim();
    if (key && supabaseKeyKind(key) !== "public") return key;
  }
  return null;
}

export function vapidConfig(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

export function cronSecret(): string | null {
  return process.env.CRON_SECRET || null;
}
