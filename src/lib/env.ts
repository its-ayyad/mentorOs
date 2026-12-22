// Central place to read configuration. Server-only values are never exposed
// through NEXT_PUBLIC_* names, so they cannot reach the browser bundle.

export const DEFAULT_TIMEZONE = "Asia/Amman";

export function supabasePublicConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  return supabasePublicConfig() !== null;
}

/**
 * Demo mode stores data in a local JSON file and has no login. It is only
 * allowed on a developer machine: never on Vercel, and never in a production
 * build unless MENTOROS_ALLOW_DEMO=true is set explicitly (for `next start`
 * smoke tests on localhost).
 */
export function isDemoMode(): boolean {
  if (isSupabaseConfigured()) return false;
  if (process.env.VERCEL) return false;
  if (process.env.NODE_ENV === "production" && process.env.MENTOROS_ALLOW_DEMO !== "true") return false;
  return true;
}

export function serviceRoleKey(): string | null {
  return process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? null;
}

export function vapidConfig(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

export function cronSecret(): string | null {
  return process.env.CRON_SECRET ?? null;
}

export function appUrl(): string {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}
