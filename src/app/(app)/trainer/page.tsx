import { getProfile, requireContext } from "@/lib/auth";
import { analyzeAttempts, MISTAKE_CATEGORIES } from "@/lib/trainer/problems";
import { formatDate, formatDateTime, localDate } from "@/lib/time";
import { PROBLEM_SOURCE_LABEL, PROBLEM_SOURCES } from "@/lib/validation";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Empty, Field, human, inputCls, PageHeader, Stat } from "@/components/ui";
import { deleteAttempt, logAttempt, recordResolve } from "./actions";

export const metadata = { title: "Coding Trainer" };

export default async function TrainerPage() {
  const { repo } = await requireContext();
  const profile = await getProfile();
  const tz = profile.timezone;
  const today = localDate(new Date(), tz);
  const attempts = await repo.list("coding_attempts", { order: [{ column: "attempted_at", ascending: false }] });
  const report = analyzeAttempts(attempts);
  const due = attempts.filter((a) => a.resolve_status === "pending" && a.next_review_date && a.next_review_date <= today);
  const upcoming = attempts.filter((a) => a.resolve_status === "pending" && a.next_review_date && a.next_review_date > today);
  const journal = attempts.filter((a) => a.mistakes || a.mistake_categories.length);

  return (
    <>
      <PageHeader title="Coding Trainer" description="Log every serious attempt. MentorOS tracks independence, hints and mistakes, schedules re-solves, and surfaces recurring weaknesses. It does not run code or fetch problem statements." />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="Attempts" value={report.totalAttempts} />
        <Stat label="Solved" value={report.solved} />
        <Stat label="Independent, no hints" value={report.independent} hint={report.totalAttempts ? `${Math.round((report.independent / report.totalAttempts) * 100)}%` : undefined} />
        <Stat label="Avg. time" value={report.avgMinutes != null ? `${report.avgMinutes}m` : "—"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title={`Re-solve queue${due.length ? ` · ${due.length} due` : ""}`}>
            {due.length === 0 ? <p className="text-sm text-muted">Nothing due today.{upcoming.length ? ` ${upcoming.length} scheduled later.` : ""}</p> : (
              <ul className="divide-y divide-line">
                {due.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <span className="flex-1">{a.problem_url ? <a href={a.problem_url} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-accent">{a.title}</a> : a.title} <span className="text-xs text-muted">due {formatDate(a.next_review_date!)}</span></span>
                    <ActionButton action={recordResolve} fields={{ id: a.id, result: "success" }}>Solved it alone</ActionButton>
                    <ActionButton action={recordResolve} fields={{ id: a.id, result: "fail" }} variant="ghost">Still stuck</ActionButton>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Recurring weaknesses">
            {report.recurring.length === 0 ? <p className="text-sm text-muted">Patterns appear once the same mistake or weak topic shows up at least twice.</p> : (
              <ul className="list-inside list-disc text-sm">{report.recurring.map((r) => <li key={r}>{r}</li>)}</ul>
            )}
            {report.topicStats.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted"><tr><th className="py-1 font-medium">Topic</th><th className="font-medium">Attempts</th><th className="font-medium">Independent</th><th className="font-medium">Rate</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {report.topicStats.slice(0, 12).map((t) => (
                      <tr key={t.topic}><td className="py-1">{t.topic}</td><td>{t.attempts}</td><td>{t.independent}</td><td><Badge tone={t.weak ? "bad" : t.rate >= 0.7 ? "ok" : "warn"}>{Math.round(t.rate * 100)}%</Badge></td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title="Attempts">
            {attempts.length === 0 ? <Empty>No attempts logged yet.</Empty> : (
              <div className="space-y-2">
                {attempts.map((a) => (
                  <details key={a.id} className="rounded-lg border border-line">
                    <summary className="flex flex-wrap items-center gap-2 p-3 text-sm">
                      <span className="font-medium">{a.title}</span>
                      <Badge>{PROBLEM_SOURCE_LABEL[a.source as keyof typeof PROBLEM_SOURCE_LABEL] ?? human(a.source)}{a.problem_ref ? ` ${a.problem_ref}` : ""}</Badge>
                      {a.verified && <Badge tone="ok">verified</Badge>}
                      {a.rating && <Badge tone="accent">{a.rating}</Badge>}
                      {a.difficulty && <Badge>{a.difficulty}</Badge>}
                      <Badge tone={a.solved ? (a.solved_independently && a.hints_used === 0 ? "ok" : "warn") : "bad"}>
                        {a.solved ? (a.solved_independently && a.hints_used === 0 ? "solved alone" : `solved with help${a.hints_used ? ` (${a.hints_used} ${a.hints_used === 1 ? "hint" : "hints"})` : ""}`) : "not solved"}
                      </Badge>
                      {a.resolve_status !== "not_needed" && <Badge tone={a.resolve_status === "success" ? "ok" : "warn"}>re-solve: {a.resolve_status}</Badge>}
                      <span className="ml-auto text-xs text-muted">{formatDateTime(a.attempted_at, tz)}</span>
                    </summary>
                    <div className="space-y-2 border-t border-line p-3 text-sm">
                      {a.problem_url && <a href={a.problem_url} target="_blank" rel="noopener noreferrer" className="block break-all text-accent hover:underline">{a.problem_url}</a>}
                      <div className="flex flex-wrap gap-x-4 text-xs text-muted">
                        {a.time_spent_minutes != null && <span>Time: {a.time_spent_minutes} min</span>}
                        {a.language && <span>Language: {a.language}</span>}
                        {a.time_complexity && <span>Time: {a.time_complexity}</span>}
                        {a.space_complexity && <span>Space: {a.space_complexity}</span>}
                        {a.topics.length > 0 && <span>Topics: {a.topics.join(", ")}</span>}
                      </div>
                      {a.mistake_categories.length > 0 && <div className="flex flex-wrap gap-1">{a.mistake_categories.map((m) => <Badge key={m} tone="bad">{m}</Badge>)}</div>}
                      {a.mistakes && <p><span className="text-muted">Mistakes:</span> {a.mistakes}</p>}
                      {a.learned && <p><span className="text-muted">Learned:</span> {a.learned}</p>}
                      {a.solution && <pre className="max-h-80 overflow-auto rounded-md bg-soft p-3 text-xs"><code>{a.solution}</code></pre>}
                      <ActionButton action={deleteAttempt} fields={{ id: a.id }} variant="danger" confirm="Delete this attempt?">Delete</ActionButton>
                    </div>
                  </details>
                ))}
              </div>
            )}
          </Card>
          <Card title="Mistake journal">
            {journal.length === 0 ? <p className="text-sm text-muted">Mistakes you record on attempts appear here.</p> : (
              <ul className="space-y-3 text-sm">
                {journal.slice(0, 30).map((a) => (
                  <li key={a.id}>
                    <div className="font-medium">{a.title} <span className="text-xs font-normal text-muted">{formatDate(localDate(new Date(a.attempted_at), tz))}</span></div>
                    {a.mistake_categories.length > 0 && <div className="text-xs text-bad">{a.mistake_categories.join(" · ")}</div>}
                    {a.mistakes && <p className="text-muted">{a.mistakes}</p>}
                    {a.learned && <p className="text-xs">→ {a.learned}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Log an attempt">
            <ActionForm action={logAttempt} resetOnSuccess className="space-y-3">
              <Field label="Problem URL" hint="Codeforces, LeetCode, AtCoder, CSES, HackerRank, Kattis, SPOJ or any link"><input name="problem_url" type="url" placeholder="https://codeforces.com/problemset/problem/…" className={inputCls} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="verify" defaultChecked /> Verify Codeforces problems via the official API</label>
              <Field label="Title" hint="Required unless verified from Codeforces"><input name="title" maxLength={300} className={inputCls} /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Source">
                  <select name="source" defaultValue="" className={inputCls}>
                    <option value="">Detect from URL</option>
                    {PROBLEM_SOURCES.map((s) => <option key={s} value={s}>{PROBLEM_SOURCE_LABEL[s]}</option>)}
                  </select>
                </Field>
                <Field label="Difficulty"><input name="difficulty" placeholder="Easy / Div2 B" className={inputCls} /></Field>
                <Field label="Rating"><input name="rating" type="number" min={0} max={5000} className={inputCls} /></Field>
                <Field label="Minutes spent"><input name="time_spent_minutes" type="number" min={0} max={1440} className={inputCls} /></Field>
              </div>
              <Field label="Topics (comma-separated)"><input name="topics" placeholder="greedy, binary search" className={inputCls} /></Field>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" name="solved" /> Solved</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="solved_independently" /> Independently</label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Hints used"><input name="hints_used" type="number" min={0} max={100} defaultValue={0} className={inputCls} /></Field>
                <Field label="Language"><input name="language" placeholder="C++" className={inputCls} /></Field>
                <Field label="Time complexity"><input name="time_complexity" placeholder="O(n log n)" className={inputCls} /></Field>
                <Field label="Space complexity"><input name="space_complexity" placeholder="O(n)" className={inputCls} /></Field>
              </div>
              <Field label="My solution"><textarea name="solution" rows={5} className={`${inputCls} font-mono text-xs`} /></Field>
              <fieldset>
                <legend className="mb-1 text-xs font-medium text-muted">Mistake categories</legend>
                <div className="flex flex-wrap gap-1.5">
                  {MISTAKE_CATEGORIES.map((m) => (
                    <label key={m} className="flex cursor-pointer items-center gap-1 rounded-md border border-line px-2 py-1 text-xs has-[:checked]:border-bad has-[:checked]:bg-bad/10">
                      <input type="checkbox" name="mistake_categories" value={m} /> {m}
                    </label>
                  ))}
                </div>
              </fieldset>
              <Field label="Mistakes"><textarea name="mistakes" rows={2} className={inputCls} /></Field>
              <Field label="What I learned"><textarea name="learned" rows={2} className={inputCls} /></Field>
              <SubmitButton>Log attempt</SubmitButton>
            </ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}
