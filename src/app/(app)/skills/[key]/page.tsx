import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProfile, requireContext } from "@/lib/auth";
import { LEVELS, levelLabel, publicQuiz, skillByKey, skillName } from "@/lib/skills/catalog";
import { summarizeSkills } from "@/lib/skills/summary";
import { analyzeAttempts } from "@/lib/trainer/problems";
import { formatDateTime } from "@/lib/time";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Badge, btn, Card, Empty, Field, human, inputCls, PageHeader, ProgressBar } from "@/components/ui";
import { deleteAssessment, recordPractical, selfReport } from "../actions";
import { Quiz } from "./quiz";

export async function generateMetadata(props: PageProps<"/skills/[key]">): Promise<Metadata> {
  const { key } = await props.params;
  return { title: skillByKey(key) ? skillName(key) : "Skill" };
}

export default async function SkillPage(props: PageProps<"/skills/[key]">) {
  const { key } = await props.params;
  const skill = skillByKey(key);
  if (!skill) notFound();
  const { repo } = await requireContext();
  const profile = await getProfile();
  const [assessments, resources, attempts] = await Promise.all([
    repo.list("skill_assessments", { eq: { skill_key: key }, order: [{ column: "assessed_at" }] }),
    repo.list("resources"),
    key === "dsa" || key === "competitive" ? repo.list("coding_attempts") : Promise.resolve([]),
  ]);
  const s = summarizeSkills(assessments).find((x) => x.skill.key === key)!;
  const owned = resources
    .filter((r) => r.related_skills.includes(key) && r.owned && r.status !== "dropped" && r.status !== "completed")
    .sort((a, b) => (a.status === "in_progress" ? -1 : 1) - (b.status === "in_progress" ? -1 : 1) || b.progress - a.progress);
  const trainer = attempts.length ? analyzeAttempts(attempts) : null;
  const sourceLabel: Record<string, string> = { self_report: "Self-report", quiz: "Quiz", practical: "Practical evidence", claude_mentor: "Claude mentor" };

  return (
    <>
      <PageHeader title={skill.name} description={skill.description} actions={<Link href="/skills" className={btn.secondary}>All skills</Link>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card><div className="text-xs text-muted">Self-reported</div><div className="mt-1 text-lg font-semibold">{levelLabel(s.selfReported)}</div></Card>
        <Card><div className="text-xs text-muted">Demonstrated</div><div className="mt-1 text-lg font-semibold text-ok">{levelLabel(s.demonstrated)}</div>{s.demonstratedSource && <div className="text-xs text-muted">via {sourceLabel[s.demonstratedSource]}</div>}</Card>
        <Card><div className="text-xs text-muted">Prerequisites</div><div className="mt-1 flex flex-wrap gap-1">{skill.prerequisites.length ? skill.prerequisites.map((p) => <Link key={p} href={`/skills/${p}`}><Badge tone="accent">{skillName(p)}</Badge></Link>) : <span className="text-sm text-muted">None</span>}</div></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Conceptual quiz">
            <p className="mb-4 text-sm text-muted">{skill.quiz.length} questions, graded on the server. Your score maps to a demonstrated level between 0 and 3.</p>
            <Quiz skillKey={skill.key} questions={publicQuiz(skill)} />
          </Card>
          <Card title="Record practical evidence">
            <p className="mb-3 text-sm text-muted">Levels 4–5 require evidence you can point to: a project, a contest result, a reviewed pull request. Link it so the claim is verifiable.</p>
            <ActionForm action={recordPractical} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="skill_key" value={skill.key} />
              <Field label="Level shown by this evidence">
                <select name="level" defaultValue={3} className={inputCls}>{LEVELS.map((l) => <option key={l.value} value={l.value}>{l.value} · {l.label}</option>)}</select>
              </Field>
              <Field label="Evidence URL"><input name="evidence_url" type="url" placeholder="https://github.com/…" className={inputCls} /></Field>
              <Field label="What does it demonstrate?" className="sm:col-span-2"><textarea name="notes" rows={3} required minLength={10} className={inputCls} /></Field>
              <Field label="Strengths shown (comma-separated)"><input name="strengths" className={inputCls} /></Field>
              <Field label="Weaknesses found (comma-separated)"><input name="weaknesses" className={inputCls} /></Field>
              <div><SubmitButton variant="secondary">Record evidence</SubmitButton></div>
            </ActionForm>
          </Card>
          <Card title="Assessment history">
            {s.history.length === 0 ? <Empty>No assessments yet.</Empty> : (
              <ul className="divide-y divide-line text-sm">
                {[...s.history].reverse().map((h) => (
                  <li key={h.id} className="flex flex-wrap items-start gap-2 py-2">
                    <Badge tone={h.source === "self_report" ? "accent" : "ok"}>{sourceLabel[h.source]}</Badge>
                    <span className="font-medium">Level {Number(h.level)}</span>
                    {h.score != null && <span className="text-muted">({h.score}/{h.max_score})</span>}
                    <span className="text-xs text-muted">{formatDateTime(h.assessed_at, profile.timezone)}</span>
                    <div className="w-full text-xs text-muted">
                      {h.strengths.length > 0 && <div>Strengths: {h.strengths.join(", ")}</div>}
                      {h.weaknesses.length > 0 && <div>Weaknesses: {h.weaknesses.join(", ")}</div>}
                      {h.evidence_url && <a href={h.evidence_url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">{h.evidence_url}</a>}
                      {h.notes && <div className="whitespace-pre-wrap">{h.notes}</div>}
                    </div>
                    <ActionButton action={deleteAssessment} fields={{ id: h.id }} variant="ghost" confirm="Delete this assessment entry?">Delete</ActionButton>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Self-assessment">
            <ActionForm action={selfReport} className="space-y-3">
              <input type="hidden" name="skill_key" value={skill.key} />
              <Field label="Where do you think you are?">
                <select name="level" defaultValue={s.selfReported ?? 1} className={inputCls}>{LEVELS.map((l) => <option key={l.value} value={l.value}>{l.value} · {l.label}</option>)}</select>
              </Field>
              <Field label="Notes"><textarea name="notes" rows={2} className={inputCls} /></Field>
              <SubmitButton variant="secondary">Save self-assessment</SubmitButton>
            </ActionForm>
          </Card>
          <Card title="Strengths & weaknesses (demonstrated)">
            {s.strengths.length + s.weaknesses.length === 0 ? <p className="text-sm text-muted">Take the quiz or record evidence to see these.</p> : (
              <div className="space-y-2 text-sm">
                {s.strengths.length > 0 && <div><div className="text-xs text-muted">Strengths</div><div className="flex flex-wrap gap-1">{s.strengths.map((x) => <Badge key={x} tone="ok">{x}</Badge>)}</div></div>}
                {s.weaknesses.length > 0 && <div><div className="text-xs text-muted">Weaknesses</div><div className="flex flex-wrap gap-1">{s.weaknesses.map((x) => <Badge key={x} tone="bad">{x}</Badge>)}</div></div>}
              </div>
            )}
          </Card>
          <Card title="Recommended next topics">
            <ul className="list-inside list-disc text-sm">{s.nextTopics.map((t) => <li key={t}>{t}</li>)}</ul>
          </Card>
          <Card title="Your resources for this skill">
            {owned.length === 0 ? (
              <p className="text-sm text-muted">You don&apos;t own an active resource tagged with this skill. <Link href="/resources" className="text-accent hover:underline">Tag one</Link> before looking for something new.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {owned.map((r) => (
                  <li key={r.id}>
                    <div className="flex justify-between gap-2"><span>{r.name}</span><span className="text-xs text-muted">{human(r.status)}</span></div>
                    <ProgressBar value={r.progress} label={`${r.name} progress`} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Practice projects">
            <ul className="list-inside list-disc text-sm">{skill.projects.map((p) => <li key={p}>{p}</li>)}</ul>
          </Card>
          {trainer && (
            <Card title="From the Coding Trainer">
              <p className="text-sm">{trainer.independent} of {trainer.totalAttempts} logged problems solved independently without hints.</p>
              {trainer.recurring.length > 0 && <ul className="mt-2 list-inside list-disc text-xs text-muted">{trainer.recurring.map((r) => <li key={r}>{r}</li>)}</ul>}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
