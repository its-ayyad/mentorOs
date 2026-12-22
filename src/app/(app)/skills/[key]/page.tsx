import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProfile, requireContext } from "@/lib/auth";
import { levelLabel, publicQuiz, skillByKey, skillName } from "@/lib/skills/catalog";
import { summarizeSkills } from "@/lib/skills/summary";
import { awaitingReview } from "@/lib/profile";
import { mentorPrompt } from "@/lib/mentor";
import { analyzeAttempts } from "@/lib/trainer/problems";
import { formatDateTime } from "@/lib/time";
import { CopyButton } from "@/components/copy-button";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Badge, btn, Card, Empty, Field, human, inputCls, PageHeader, ProgressBar } from "@/components/ui";
import { deleteAssessment, submitEvidence } from "../actions";
import { RESULT_LABEL } from "../labels";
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
  const [assessments, resources, facts, attempts] = await Promise.all([
    repo.list("skill_assessments", { eq: { skill_key: key }, order: [{ column: "assessed_at" }] }),
    repo.list("resources"),
    repo.list("profile_facts", { eq: { skill_key: key, status: "active" }, order: [{ column: "created_at", ascending: false }] }),
    key === "dsa" || key === "competitive" ? repo.list("coding_attempts") : Promise.resolve([]),
  ]);
  const s = summarizeSkills(assessments).find((x) => x.skill.key === key)!;
  const owned = resources
    .filter((r) => r.related_skills.includes(key) && r.owned && r.status !== "dropped" && r.status !== "completed")
    .sort((a, b) => (a.status === "in_progress" ? -1 : 1) - (b.status === "in_progress" ? -1 : 1) || b.progress - a.progress);
  const trainer = attempts.length ? analyzeAttempts(attempts) : null;
  const results = s.history.filter((h) => h.source !== "self_report").reverse();
  const oldRatings = s.history.filter((h) => h.source === "self_report").reverse();
  const waiting = awaitingReview(facts);
  const said = facts.filter((f) => f.basis === "stated" && f.category !== "project");

  return (
    <>
      <PageHeader title={skill.name} description={skill.description} actions={<Link href="/skills" className={btn.secondary}>All skills</Link>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Card><div className="text-xs text-muted">Demonstrated</div><div className="mt-1 text-lg font-semibold">{levelLabel(s.demonstrated)}</div>{s.demonstratedSource && <div className="text-xs text-muted">from a {RESULT_LABEL[s.demonstratedSource as keyof typeof RESULT_LABEL].toLowerCase()}</div>}</Card>
        <Card><div className="text-xs text-muted">Prerequisites</div><div className="mt-1 flex flex-wrap gap-1">{skill.prerequisites.length ? skill.prerequisites.map((p) => <Link key={p} href={`/skills/${p}`}><Badge tone="accent">{skillName(p)}</Badge></Link>) : <span className="text-sm text-muted">None</span>}</div></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Results">
            {results.length === 0 ? <Empty>Not assessed yet. Take the quiz, or ask your mentor to test you.</Empty> : (
              <ul className="divide-y divide-line text-sm">
                {results.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-start gap-2 py-2">
                    <Badge>{RESULT_LABEL[h.source]}</Badge>
                    <span className="font-medium">{levelLabel(Number(h.level))}</span>
                    {h.score != null && <span className="text-muted">({h.score}/{h.max_score})</span>}
                    <span className="text-xs text-muted">{formatDateTime(h.assessed_at, profile.timezone)}</span>
                    <div className="w-full text-xs text-muted">
                      {h.strengths.length > 0 && <div>Strengths: {h.strengths.join(", ")}</div>}
                      {h.weaknesses.length > 0 && <div>Weaknesses: {h.weaknesses.join(", ")}</div>}
                      {h.evidence_url && <a href={h.evidence_url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">{h.evidence_url}</a>}
                      {h.notes && <div className="whitespace-pre-wrap">{h.notes}</div>}
                    </div>
                    <ActionButton action={deleteAssessment} fields={{ id: h.id }} variant="ghost" confirm="Delete this result?">Delete</ActionButton>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Conceptual quiz">
            <p className="mb-4 text-sm text-muted">{skill.quiz.length} questions, graded on the server. Your score maps to a demonstrated level between 0 and 3. Prefer a conversation? Ask your mentor to test you.</p>
            <div className="mb-4"><CopyButton text={`${mentorPrompt("assess").text} Test me on ${skill.name}.`} label="Copy a message for Claude" /></div>
            <Quiz skillKey={skill.key} questions={publicQuiz(skill)} />
          </Card>
        </div>
        <div className="space-y-4">
          {(said.length > 0 || oldRatings.length > 0) && (
            <Card title="What you've said about this">
              <p className="mb-2 text-xs text-muted">Self-reported. Not counted as a result.</p>
              <ul className="space-y-2 text-sm">
                {said.map((f) => <li key={f.id}>{f.content}</li>)}
                {oldRatings.map((h) => (
                  <li key={h.id} className="flex items-start justify-between gap-2">
                    <span>You rated yourself {levelLabel(Number(h.level))}{h.notes ? `: ${h.notes}` : ""}</span>
                    <ActionButton action={deleteAssessment} fields={{ id: h.id }} variant="ghost" confirm="Delete this entry?">Delete</ActionButton>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Submit work for review">
            <p className="mb-3 text-sm text-muted">Link a project, pull request or contest result. Your mentor reviews it and decides what it shows.</p>
            <ActionForm action={submitEvidence} resetOnSuccess className="space-y-3">
              <input type="hidden" name="skill_key" value={skill.key} />
              <Field label="Link"><input name="evidence_url" type="url" required placeholder="https://github.com/…" className={inputCls} /></Field>
              <Field label="What did you do?"><textarea name="content" rows={3} required minLength={10} maxLength={1000} className={inputCls} /></Field>
              <SubmitButton variant="secondary">Submit work</SubmitButton>
            </ActionForm>
            {waiting.length > 0 && (
              <ul className="mt-4 space-y-1 border-t border-line pt-3 text-sm">
                {waiting.map((f) => <li key={f.id}><a href={f.evidence_url!} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">{f.content}</a> <span className="text-xs text-muted">waiting for review</span></li>)}
              </ul>
            )}
          </Card>
          <Card title="Shown in tests">
            {s.strengths.length + s.weaknesses.length === 0 ? <p className="text-sm text-muted">Strengths and gaps appear here after a result.</p> : (
              <div className="space-y-2 text-sm">
                {s.strengths.length > 0 && <div><div className="text-xs text-muted">Strengths</div><div className="flex flex-wrap gap-1">{s.strengths.map((x) => <Badge key={x} tone="ok">{x}</Badge>)}</div></div>}
                {s.weaknesses.length > 0 && <div><div className="text-xs text-muted">To improve</div><div className="flex flex-wrap gap-1">{s.weaknesses.map((x) => <Badge key={x} tone="bad">{x}</Badge>)}</div></div>}
              </div>
            )}
          </Card>
          <Card title={s.demonstrated == null ? "Topics to start with" : "Next topics"}>
            {s.demonstrated == null && <p className="mb-2 text-xs text-muted">The usual starting points. They will adapt once you have a result.</p>}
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
