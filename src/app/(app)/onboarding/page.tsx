import { getProfile } from "@/lib/auth";
import { ONBOARDING_SECTIONS } from "@/lib/onboarding";
import { PageHeader } from "@/components/ui";
import { OnboardingWizard } from "./wizard";

export const metadata = { title: "Onboarding" };

export default async function OnboardingPage() {
  const profile = await getProfile();
  return (
    <>
      <PageHeader
        title="Let's get to know you"
        description="A short interview about your background, ambitions and constraints. MentorOS and Claude use it to tailor plans and recommendations."
      />
      <OnboardingWizard sections={ONBOARDING_SECTIONS} values={profile.answers} />
    </>
  );
}
