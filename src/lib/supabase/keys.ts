// Recognises Supabase API keys by their format, so a key in the wrong variable
// is caught. Pure functions; no key is stored, logged or returned here.

export type KeyKind = "public" | "elevated" | "unknown";

/**
 * New keys: sb_publishable_… / sb_secret_…
 * Legacy keys: JWTs whose `role` claim is `anon` or `service_role`.
 */
export function supabaseKeyKind(key: string): KeyKind {
  if (key.startsWith("sb_publishable_")) return "public";
  if (key.startsWith("sb_secret_")) return "elevated";
  const payload = key.split(".")[1];
  if (!key.startsWith("eyJ") || !payload) return "unknown";
  try {
    const { role } = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as { role?: string };
    if (role === "anon") return "public";
    if (role === "service_role") return "elevated";
  } catch {
    // Not a JWT we can read.
  }
  return "unknown";
}

/** Names of NEXT_PUBLIC_* variables that hold an elevated key and would leak it to the browser. */
export function leakedKeyVariables(env: Record<string, string | undefined>): string[] {
  return Object.keys(env).filter((name) => name.startsWith("NEXT_PUBLIC_") && supabaseKeyKind(env[name]?.trim() ?? "") === "elevated");
}
