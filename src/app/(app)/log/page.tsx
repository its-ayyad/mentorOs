import { getProfile, requireContext } from "@/lib/auth";
import { addDays, formatClock, formatDate, localDate, zonedToUtc } from "@/lib/time";
import { formatMinutes } from "@/lib/insights";
import { SESSION_KINDS } from "@/lib/validation";
import { SKILLS, skillName } from "@/lib/skills/catalog";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Empty, Field, human, inputCls, PageHeader } from "@/components/ui";
import { deleteLogEntry, logNote, logSession } from "./actions";

export const metadata = { title: "Activity Log" };

const NOTE_LABEL = { productivity_note: "Note", missed_commitment: "Missed commitment", win: "Win", distraction: "Distraction" } as const;

export default async function LogPage() {
  const { repo } = await requireContext();
  const tz = (await getProfile()).timezone;
  const today = localDate(new Date(), tz);
  const from = addDays(today, -13);
  const [sessions, notes, resources, goals] = await Promise.all([
    repo.list("learning_sessions", { gte: { started_at: zonedToUtc(from, "00:00", tz).toISOString() }, order: [{ column: "started_at", ascending: false }] }),
    repo.list("activity_logs", { gte: { date: from }, order: [{ column: "created_at", ascending: false }] }),
    repo.list("resources", { order: [{ column: "name" }] }),
    repo.list("goals", { order: [{ column: "priority" }] }),
  ]);
  const days: string[] = [];
  for (let d = today; d >= from; d = addDays(d, -1)) days.push(d);

  return (
    <>
      <PageHeader
        title="Activity Log"
        description="A voluntary record of study sessions, focus time, breaks and notes. Nothing is tracked automatically: no keylogging, screenshots, browsing history or message access."
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {days.map((d) => {
            const s = sessions.filter((x) => localDate(new Date(x.started_at), tz) === d);
            const n = notes.filter((x) => x.date === d);
            if (!s.length && !n.length) return null;
            const focus = s.filter((x) => x.kind !== "break").reduce((m, x) => m + x.duration_minutes, 0);
            return (
              <Card key={d} title={`${formatDate(d)}${d === today ? " · today" : ""}`} actions={<span className="text-xs text-muted">{formatMinutes(focus)} focused</span>}>
                <ul className="divide-y divide-line text-sm">
                  {s.map((x) => (
                    <li key={x.id} className="flex flex-wrap items-center gap-2 py-1.5">
                      <span className="w-12 text-xs tabular-nums text-muted">{formatClock(x.started_at, tz)}</span>
                      <Badge tone={x.kind === "break" ? "neutral" : "accent"}>{human(x.kind)} · {formatMinutes(x.duration_minutes)}</Badge>
                      <span className="flex-1">{x.title ?? ""}{x.skill_key && <span className="text-xs text-muted"> #{skillName(x.skill_key)}</span>}</span>
                      {x.productivity && <span className="text-xs text-muted">focus {x.productivity}/5</span>}
                      {x.source === "claude" && <Badge tone="accent">via Claude</Badge>}
                      <ActionButton action={deleteLogEntry} fields={{ table: "learning_sessions", id: x.id }} variant="ghost" confirm="Delete this session?">✕</ActionButton>
                    </li>
                  ))}
                  {n.map((x) => (
                    <li key={x.id} className="flex items-center gap-2 py-1.5">
                      <Badge tone={x.kind === "win" ? "ok" : x.kind === "missed_commitment" || x.kind === "distraction" ? "bad" : "neutral"}>{NOTE_LABEL[x.kind]}</Badge>
                      <span className="flex-1">{x.content}</span>
                      <ActionButton action={deleteLogEntry} fields={{ table: "activity_logs", id: x.id }} variant="ghost" confirm="Delete this note?">✕</ActionButton>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
          {!sessions.length && !notes.length && <Empty>Nothing logged in the last 14 days.</Empty>}
        </div>
        <div className="space-y-4">
          <Card title="Log a session">
            <ActionForm action={logSession} resetOnSuccess className="grid grid-cols-2 gap-2">
              <Field label="Date"><input name="date" type="date" defaultValue={today} max={today} className={inputCls} /></Field>
              <Field label="Start (optional)"><input name="start_time" type="time" className={inputCls} /></Field>
              <Field label="Minutes"><input name="duration_minutes" type="number" min={1} max={1440} defaultValue={50} required className={inputCls} /></Field>
              <Field label="Kind">
                <select name="kind" className={inputCls}>{SESSION_KINDS.map((k) => <option key={k} value={k}>{human(k)}</option>)}</select>
              </Field>
              <Field label="What did you work on?" className="col-span-2"><input name="title" maxLength={200} className={inputCls} /></Field>
              <Field label="Skill">
                <select name="skill_key" className={inputCls}><option value="">—</option>{SKILLS.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select>
              </Field>
              <Field label="Focus (1–5)">
                <select name="productivity" className={inputCls}><option value="">—</option>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select>
              </Field>
              <Field label="Resource" className="col-span-2">
                <select name="resource_id" className={inputCls}><option value="">—</option>{resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
              </Field>
              <Field label="Goal" className="col-span-2">
                <select name="goal_id" className={inputCls}><option value="">—</option>{goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select>
              </Field>
              <Field label="Notes" className="col-span-2"><textarea name="notes" rows={2} className={inputCls} /></Field>
              <div className="col-span-2"><SubmitButton>Log session</SubmitButton></div>
            </ActionForm>
          </Card>
          <Card title="Add a note">
            <ActionForm action={logNote} resetOnSuccess className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Field label="Date"><input name="date" type="date" defaultValue={today} className={inputCls} /></Field>
                <Field label="Type">
                  <select name="kind" className={inputCls}>{Object.entries(NOTE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                </Field>
              </div>
              <Field label="Content"><textarea name="content" rows={2} required className={inputCls} /></Field>
              <SubmitButton variant="secondary">Add note</SubmitButton>
            </ActionForm>
          </Card>
          <Card title="Optional integrations (future)">
            <p className="text-sm text-muted">
              The log is designed so opt-in sources (e.g. a browser extension that reports only time on chosen learning sites) can add
              sessions later through the same <code>learning_sessions</code> table with a distinct source and an explicit consent
              switch. None are installed.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
