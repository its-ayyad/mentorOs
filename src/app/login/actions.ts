"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { run, type ActionResult } from "@/lib/actions";
import { createSessionClient } from "@/lib/supabase/server";
import { appUrl } from "@/lib/env";

const creds = z.object({
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});

export async function signIn(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const parsed = creds.safeParse({ email: fd.get("email"), password: fd.get("password") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const supabase = await createSessionClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { ok: false, error: error.message };
  redirect("/");
}

export async function signUp(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const data = creds.parse({ email: fd.get("email"), password: fd.get("password") });
    const supabase = await createSessionClient();
    const origin = (await headers()).get("origin") ?? appUrl();
    const { data: res, error } = await supabase.auth.signUp({
      ...data,
      options: { emailRedirectTo: `${origin}/auth/callback` },
    });
    if (error) throw new Error(error.message);
    if (res.session) redirect("/onboarding");
    return "Check your inbox to confirm your email, then sign in.";
  });
}
