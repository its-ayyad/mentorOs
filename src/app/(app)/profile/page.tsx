import Link from "next/link";
import { getProfile, requireContext } from "@/lib/auth";
import type { ProfileFact } from "@/lib/data/types";
import { ESSENTIAL_FIELDS, ONBOARDING_SECTIONS, visibleFields } from "@/lib/onboarding";
import { FACT_CATEGORIES, FACT_CATEGORY_LABEL, FACT_SOURCE_LABEL } from "@/lib/profile";
import { levelLabel, skillName } from "@/lib/skills/catalog";
import { summarizeSkills } from "@/lib/skills/summary";
import { formatDate, localDate } from "@/lib/time";
import { mentorPrompt } from "@/lib/mentor";
import { AnswerFields } from "@/components/answer-fields";
import { CopyButton } from "@/components/copy-button";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Badge, btn, Card, Field, inputCls, PageHeader } from "@/components/ui";
import { addFact, deleteFact, editFact, saveAnswers, saveEssentials } from "./actions";

export const metadata = { title: "My Profile" };

function Fact({ f, tz }: { f: ProfileFact; tz: string }) {
  return (
    <li className="py-2.5 text-sm">
      <div className="flex flex-wrap items-start gap-2">
        <span className="min-w-0 flex-1 basis-60">{f.content}</span>
        <Badge tone={f.basis === "observed" ? "ok" : "accent"}>{f.basis === "observed" ? "Observed" : "You said"}</Badge>
        <ActionButton action={deleteFact} fields={{ id: f.id }} variant="ghost" confirm="Forget this? It is removed for good.">Forget</ActionButton>
      </div>
      <div className="text-xs text-muted">
        {f.skill_key && <><Link href={`/skills/${f.skill_key}`} className="hover:text-accent">{skillName(f.skill_key)}</Link> · </>}
        {FACT_SOURCE_LABEL[f.source]}, {formatDate(localDate(new Date(f.created_at), tz))}
        {f.evidence && <> · Evidence: {f.evidence}</>}
        {f.evidence_url && <> · <a href={f.evidence_url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">{f.evidence_url}</a></>}
      </div>
      {f.basis === "stated" && (
        <details className="mt-1">
          <summary className="text-xs text-accent">Correct this</summary>
          <ActionForm action={editFact} className="mt-2 flex flex-wrap gap-2">
            <input type="hidden" name="id" value={f.id} />
            <input name="content" defaultValue={f.content} required maxLength={1000} aria-label="Corrected text" className={`${inputCls} min-w-0 flex-1`} />
            <SubmitButton variant="secondary">Save</SubmitButton>
          </ActionForm>
        </details>
      )}
    </li>
  );
}

export default async function ProfilePage() {
  const { repo } = await requireContext();
  const profile = await getProfile();
  const [facts, assessments] = await Promise.all([
    repo.list("profile_facts", { eq: { status: "active" }, order: [{ column: "created_at", ascending: false }] }),
    repo.list("skill_assessments", { order: [{ column: "assessed_at" }] }),
  ]);
  const skills = summarizeSkills(assessments).filter((s) => s.demonstrated != null).sort((a, b) => b.demonstrated! - a.demonstrated!);
  const start = mentorPrompt("start").text;

  return (
    <>
      <PageHeader
        title="My Profile"
        description="This builds up as you talk to your mentor, take tests and finish projects. You never have to fill it in, but you can correct or remove anything."
        actions={<Link href="/api/export/context.md" className={btn.secondary}>Download context for Claude</Link>}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="What your mentor knows">
            {facts.length === 0 ? (
              <div className="text-sm">
                <p className="text-muted">Nothing yet. Tell Claude Duet about yourself and it will show up here.</p>
                <div className="mt-3"><CopyButton text={start} label="Copy a message to start" /></div>
              </div>
            ) : (
              <div className="space-y-5">
                {FACT_CATEGORIES.map((c) => ({ c, rows: facts.filter((f) => f.category === c) })).filter((g) => g.rows.length).map(({ c, rows }) => (
                  <section key={c}>
                    <h3 className="text-sm font-medium">{FACT_CATEGORY_LABEL[c]}</h3>
                    <ul className="divide-y divide-line">{rows.map((f) => <Fact key={f.id} f={f} tz={profile.timezone} />)}</ul>
                  </section>
                ))}
              </div>
            )}
            <details className="mt-4 border-t border-line pt-3">
              <summary className="text-sm text-accent">Add something yourself</summary>
              <ActionForm action={addFact} resetOnSuccess className="mt-3 grid gap-2 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
                <Field label="About"><select name="category" defaultValue="background" className={inputCls}>{FACT_CATEGORIES.map((c) => <option key={c} value={c}>{FACT_CATEGORY_LABEL[c]}</option>)}</select></Field>
                <Field label="In your own words"><input name="content" required maxLength={1000} className={inputCls} /></Field>
                <SubmitButton variant="secondary">Add</SubmitButton>
              </ActionForm>
            </details>
          </Card>
          <section>
            <h2 className="mb-1 mt-6 text-sm font-semibold">Details</h2>
            <p className="mb-3 text-sm text-muted">Optional. Your mentor fills these in from conversation; edit them by hand if you prefer.</p>
            <div className="space-y-2">
              {ONBOARDING_SECTIONS.map((s) => (
                <details key={s.key} className="group rounded-xl border border-line bg-card shadow-sm">
                  <summary className="flex items-center justify-between p-4">
                    <span><span className="text-sm font-medium">{s.title}</span> <span className="ml-1 text-sm text-muted">{s.intro}</span></span>
                    <span aria-hidden className="text-muted group-open:rotate-90">›</span>
                  </summary>
                  <div className="border-t border-line p-4">
                    <ActionForm action={saveAnswers}>
                      <input type="hidden" name="section" value={s.key} />
                      <AnswerFields fields={visibleFields(s, profile.answers)} values={profile.answers} />
                      <div className="mt-4"><SubmitButton variant="secondary">Save</SubmitButton></div>
                    </ActionForm>
                  </div>
                </details>
              ))}
            </div>
          </section>
        </div>
        <div className="space-y-4">
          <Card title="Demonstrated skills">
            {skills.length === 0 ? (
              <p className="text-sm text-muted">Not assessed yet. Levels appear here only after a <Link href="/skills" className="text-accent hover:underline">test or reviewed project</Link>.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {skills.map((s) => (
                  <li key={s.skill.key} className="flex justify-between gap-2">
                    <Link href={`/skills/${s.skill.key}`} className="hover:text-accent">{s.skill.name}</Link>
                    <span className="shrink-0 text-muted">{levelLabel(s.demonstrated)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Essentials">
            <ActionForm action={saveEssentials}>
              <AnswerFields fields={ESSENTIAL_FIELDS} values={profile.answers} stacked />
              <Field label="Timezone" className="mt-4"><input name="timezone" required defaultValue={profile.timezone} className={inputCls} /></Field>
              <div className="mt-4"><SubmitButton variant="secondary">Save</SubmitButton></div>
            </ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}
