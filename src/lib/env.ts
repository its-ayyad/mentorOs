// Public configuration only: nothing here is secret. Secrets (Supabase secret
// key, VAPID private key, cron secret) are read in env.server.ts.

export const DEFAULT_TIMEZONE = "Asia/Amman";

export function supabasePublicConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // `||`, not `??`: a variable left empty must fall through to the legacy name.
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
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

export function appUrl(): string {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}
