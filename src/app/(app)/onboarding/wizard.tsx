"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/actions";
import type { SectionDef } from "@/lib/onboarding";
import { AnswerFields } from "@/components/answer-fields";
import { btn, cx, ProgressBar } from "@/components/ui";
import { saveAnswers } from "../profile/actions";

export function OnboardingWizard({ sections, values }: { sections: SectionDef[]; values: Record<string, unknown> }) {
  const [step, setStep] = useState(0);
  const router = useRouter();
  const section = sections[step];
  const last = step === sections.length - 1;
  const [state, action, pending] = useActionState(async (prev: ActionResult, fd: FormData) => {
    const res = await saveAnswers(prev, fd);
    if (res.ok) {
      if (last) router.push("/?welcome=1");
      else setStep((s) => s + 1);
    }
    return res;
  }, { ok: true } as ActionResult);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <div className="mb-2 flex justify-between text-xs text-muted">
          <span>Step {step + 1} of {sections.length}</span>
          <span>{section.title}</span>
        </div>
        <ProgressBar value={((step + 1) / sections.length) * 100} label="Onboarding progress" />
      </div>
      <form key={section.key} action={action} className="rounded-xl border border-line bg-card p-5 shadow-sm">
        <h2 className="text-lg font-semibold">{section.title}</h2>
        <p className="mb-5 mt-1 text-sm text-muted">{section.intro}</p>
        <input type="hidden" name="section" value={section.key} />
        {last && <input type="hidden" name="complete" value="1" />}
        <AnswerFields section={section} values={values} />
        {!state.ok && <p className="mt-4 rounded-md bg-bad/10 px-3 py-2 text-sm text-bad">{state.error}</p>}
        <div className="mt-6 flex items-center justify-between">
          <button type="button" className={btn.ghost} disabled={step === 0 || pending} onClick={() => setStep((s) => s - 1)}>
            ← Back
          </button>
          <div className="flex gap-2">
            {!last && (
              <button type="button" className={btn.secondary} disabled={pending} onClick={() => setStep((s) => s + 1)}>
                Skip
              </button>
            )}
            <button type="submit" className={cx(btn.primary)} disabled={pending}>
              {pending ? "Saving…" : last ? "Finish" : "Save & continue"}
            </button>
          </div>
        </div>
      </form>
      <p className="mt-3 text-center text-xs text-muted">Every answer stays editable on the My Profile page.</p>
    </div>
  );
}
