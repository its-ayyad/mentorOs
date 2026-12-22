import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isDemoMode, isSupabaseConfigured } from "@/lib/env";

export const metadata = { title: "Setup required" };

export default async function SetupPage() {
  await connection(); // configuration is read at request time
  if (isSupabaseConfigured() || isDemoMode()) redirect("/");
  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="text-xl font-semibold">MentorOS needs configuration</h1>
      <p className="mt-2 text-sm text-muted">
        This deployment has no Supabase project configured, and the local demo mode is disabled outside a development
        machine. Set these environment variables in your hosting provider (Vercel → Project → Settings → Environment
        Variables), then redeploy:
      </p>
      <pre className="mt-4 overflow-x-auto rounded-lg bg-soft p-4 text-xs">{`NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
SUPABASE_SERVICE_ROLE_KEY   (server only)`}</pre>
      <p className="mt-3 text-sm text-muted">See the README section “Deploying to Vercel” for every step.</p>
    </main>
  );
}
