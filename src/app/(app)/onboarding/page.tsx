import { getProfile } from "@/lib/auth";
import { ESSENTIAL_FIELDS } from "@/lib/onboarding";
import { AnswerFields } from "@/components/answer-fields";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, inputCls, PageHeader } from "@/components/ui";
import { saveEssentials, skipOnboarding } from "../profile/actions";

export const metadata = { title: "Welcome" };

export default async function OnboardingPage() {
  const profile = await getProfile();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Welcome to MentorOS"
        description="A few basics so your first plan makes sense. Leave anything blank. Everything else comes up naturally when you talk to your mentor in Claude Duet."
      />
      <Card>
        <ActionForm action={saveEssentials}>
          <input type="hidden" name="onboarding" value="1" />
          <AnswerFields fields={ESSENTIAL_FIELDS} values={profile.answers} />
          <Field label="Timezone" className="mt-4 sm:w-1/2"><input name="timezone" required defaultValue={profile.timezone} className={inputCls} /></Field>
          <div className="mt-6"><SubmitButton>Save and meet your mentor</SubmitButton></div>
        </ActionForm>
        <div className="mt-3 border-t border-line pt-3">
          <ActionButton action={skipOnboarding} fields={{}} variant="ghost">Skip, I&apos;ll tell my mentor instead</ActionButton>
        </div>
      </Card>
      <p className="mt-3 text-sm text-muted">You won&apos;t be asked to rate your skills or list your weaknesses. MentorOS learns those from tests, projects and practice.</p>
    </div>
  );
}
