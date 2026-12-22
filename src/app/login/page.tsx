import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getOptionalContext } from "@/lib/auth";
import { isDemoMode, isSupabaseConfigured } from "@/lib/env";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, inputCls } from "@/components/ui";
import { signIn, signUp } from "./actions";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  await connection(); // configuration is read at request time
  if (isDemoMode()) redirect("/");
  if (!isSupabaseConfigured()) redirect("/setup");
  if (await getOptionalContext()) redirect("/");
  return (
    <main className="safe-top grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-xl bg-accent text-lg font-bold text-accent-fg">M</div>
          <h1 className="text-xl font-semibold">MentorOS</h1>
          <p className="text-sm text-muted">Your personal operating system</p>
        </div>
        <div className="rounded-xl border border-line bg-card p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold">Sign in</h2>
          <ActionForm action={signIn} className="space-y-3">
            <Field label="Email"><input name="email" type="email" autoComplete="email" required className={inputCls} /></Field>
            <Field label="Password"><input name="password" type="password" autoComplete="current-password" required minLength={8} className={inputCls} /></Field>
            <SubmitButton className="w-full">Sign in</SubmitButton>
          </ActionForm>
          <details className="mt-5 border-t border-line pt-4">
            <summary className="text-sm text-accent">First time? Create your account</summary>
            <ActionForm action={signUp} className="mt-3 space-y-3">
              <Field label="Email"><input name="email" type="email" autoComplete="email" required className={inputCls} /></Field>
              <Field label="Password (min. 8 characters)"><input name="password" type="password" autoComplete="new-password" required minLength={8} className={inputCls} /></Field>
              <SubmitButton variant="secondary" className="w-full">Create account</SubmitButton>
            </ActionForm>
            <p className="mt-2 text-xs text-muted">
              MentorOS is single-user by design. After creating your account, disable new sign-ups in Supabase (see README).
            </p>
          </details>
        </div>
      </div>
    </main>
  );
}
