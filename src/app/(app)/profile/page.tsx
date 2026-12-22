import Link from "next/link";
import { getProfile } from "@/lib/auth";
import { ONBOARDING_SECTIONS } from "@/lib/onboarding";
import { AnswerFields } from "@/components/answer-fields";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, btn, Card, Field, inputCls, PageHeader } from "@/components/ui";
import { saveAnswers, saveTimezone } from "./actions";

export const metadata = { title: "My Profile" };

export default async function ProfilePage() {
  const profile = await getProfile();
  return (
    <>
      <PageHeader
        title="My Profile"
        description="Your onboarding answers. Update them whenever your priorities change — the planner, mentor and Claude context use the latest version."
        actions={
          <>
            {!profile.onboarding_completed && <Link href="/onboarding" className={btn.primary}>Start guided onboarding</Link>}
            <Link href="/api/export/context.md" className={btn.secondary}>Download assistant context</Link>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={profile.onboarding_completed ? "ok" : "warn"}>{profile.onboarding_completed ? "Onboarding complete" : "Onboarding incomplete"}</Badge>
        <span className="text-muted">Last updated {new Date(profile.updated_at).toLocaleString("en-GB", { timeZone: profile.timezone })}</span>
      </div>
      <div className="space-y-4">
        <Card title="Timezone">
          <ActionForm action={saveTimezone} className="flex flex-wrap items-end gap-3">
            <Field label="IANA timezone" className="w-64"><input name="timezone" defaultValue={profile.timezone} className={inputCls} /></Field>
            <SubmitButton variant="secondary">Save</SubmitButton>
          </ActionForm>
        </Card>
        {ONBOARDING_SECTIONS.map((s) => (
          <details key={s.key} className="group rounded-xl border border-line bg-card shadow-sm" open={s.key === "background"}>
            <summary className="flex items-center justify-between p-4 sm:p-5">
              <span>
                <span className="font-semibold">{s.title}</span>
                <span className="ml-2 text-sm text-muted">{s.intro}</span>
              </span>
              <span className="text-muted group-open:rotate-90">›</span>
            </summary>
            <div className="border-t border-line p-4 sm:p-5">
              <ActionForm action={saveAnswers}>
                <input type="hidden" name="section" value={s.key} />
                <AnswerFields section={s} values={profile.answers} />
                <div className="mt-4"><SubmitButton>Save {s.title.toLowerCase()}</SubmitButton></div>
              </ActionForm>
            </div>
          </details>
        ))}
      </div>
    </>
  );
}
