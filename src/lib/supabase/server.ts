import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { supabasePublicConfig } from "../env";
import { supabaseSecretKey } from "../env.server";

/** Supabase client acting as the signed-in user (RLS applies). */
export async function createSessionClient() {
  const cfg = supabasePublicConfig();
  if (!cfg) throw new Error("Supabase is not configured");
  const cookieStore = await cookies();
  return createServerClient(cfg.url, cfg.key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component: the proxy refreshes the session instead.
        }
      },
    },
  });
}

/**
 * Client using the secret key (Postgres role `service_role`). Bypasses RLS, so it is used only in server code that
 * has already authenticated the caller (MCP token, cron secret, account
 * deletion) and always scopes queries to that one user.
 */
export function createServiceClient() {
  const cfg = supabasePublicConfig();
  const key = supabaseSecretKey();
  if (!cfg || !key) return null;
  return createClient(cfg.url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
