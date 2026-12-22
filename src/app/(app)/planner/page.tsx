import Link from "next/link";
import { getProfile, requireContext } from "@/lib/auth";
import { addDays, formatClock, formatDate, localDate, zonedToUtc } from "@/lib/time";
import { BLOCK_CATEGORIES } from "@/lib/validation";
import { TaskForm, TaskList } from "@/components/task-list";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Badge, btn, Card, Empty, Field, human, inputCls, PageHeader } from "@/components/ui";
import { addBlock, addCalendarEvent, decideProposal, deleteCalendarEvent, generatePlan, importIcs, saveCheckin } from "./actions";
import { ScheduleBoard, type BoardBlock } from "./board";
import { plural } from "@/lib/text";

export const metadata = { title: "Daily Planner" };

export default async function PlannerPage(props: PageProps<"/planner">) {
  const { repo } = await requireContext();
  const profile = await getProfile();
  const tz = profile.timezone;
  const today = localDate(new Date(), tz);
  const sp = await props.searchParams;
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const dayStart = zonedToUtc(date, "00:00", tz).toISOString();
  const dayEnd = zonedToUtc(addDays(date, 1), "00:00", tz).toISOString();

  const [checkins, blocks, events, tasks, goals, proposals] = await Promise.all([
    repo.list("checkins", { eq: { date }, limit: 1 }),
    repo.list("plan_blocks", { eq: { date }, order: [{ column: "start_at" }, { column: "position" }] }),
    repo.list("calendar_events", { gte: { ends_at: dayStart }, lt: { starts_at: dayEnd }, order: [{ column: "starts_at" }] }),
    repo.list("tasks", { in: { status: ["todo", "in_progress"] }, order: [{ column: "priority" }, { column: "due_date" }] }),
    repo.list("goals", { order: [{ column: "priority" }] }),
    repo.list("schedule_proposals", { eq: { status: "pending" }, order: [{ column: "created_at", ascending: false }] }),
  ]);
  const checkin = checkins[0];
  const answers = profile.answers as Record<string, unknown>;
  const defStart = checkin?.available_start ?? profile.planner_prefs.day_start ?? (answers.day_start as string) ?? "09:00";
  const defEnd = checkin?.available_end ?? profile.planner_prefs.day_end ?? (answers.day_end as string) ?? "21:00";
  const now = new Date().getTime(); // request time (server component renders once per request)
  const board: BoardBlock[] = blocks.map((b) => ({
    id: b.id, title: b.title, category: b.category, fixed: b.fixed, status: b.status, source: b.source,
    start: formatClock(b.start_at, tz), end: formatClock(b.end_at, tz),
    current: new Date(b.start_at).getTime() <= now && now < new Date(b.end_at).getTime(),
  }));
  const dueTasks = tasks.filter((t) => !t.due_date || t.due_date <= addDays(date, 7));
  const laterTasks = tasks.filter((t) => t.due_date && t.due_date > addDays(date, 7));

  return (
    <>
      <PageHeader
        title="Daily Planner"
        description={`${formatDate(date)}${date === today ? " · today" : ""} · times in ${tz}`}
        actions={
          <div className="flex gap-1">
            <Link href={`/planner?date=${addDays(date, -1)}`} className={btn.secondary} aria-label="Previous day">←</Link>
            {date !== today && <Link href="/planner" className={btn.secondary}>Today</Link>}
            <Link href={`/planner?date=${addDays(date, 1)}`} className={btn.secondary} aria-label="Next day">→</Link>
          </div>
        }
      />
      {proposals.length > 0 && (
        <Card title="Schedule changes proposed by Claude" className="mb-4 border-accent/40">
          <div className="space-y-4">
            {proposals.map((p) => (
              <div key={p.id} className="rounded-lg border border-line p-3">
                <div className="text-sm"><Badge tone="accent">{formatDate(p.date)}</Badge> {p.summary}</div>
                <ul className="mt-2 space-y-0.5 text-xs text-muted">{p.blocks.map((b, i) => <li key={i}>{b.start}–{b.end} · {b.title} ({b.category})</li>)}</ul>
                <div className="mt-2 flex gap-2">
                  <ActionButton action={decideProposal} fields={{ id: p.id, decision: "approve" }} variant="primary" confirm="Replace the planned (not done) blocks for that day with this proposal?">Approve</ActionButton>
                  <ActionButton action={decideProposal} fields={{ id: p.id, decision: "reject" }}>Reject</ActionButton>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <Card
            title="Schedule"
            actions={checkin && (
              <ActionForm action={generatePlan} confirm={blocks.some((b) => b.status !== "done") ? "Regenerate? Blocks not marked done will be replaced." : undefined} showSuccess={false}>
                <input type="hidden" name="date" value={date} />
                <SubmitButton variant={blocks.length ? "secondary" : "primary"}>{blocks.length ? "Regenerate" : "Generate schedule"}</SubmitButton>
              </ActionForm>
            )}
          >
            {board.length === 0 ? (
              <Empty>{checkin ? "No blocks yet. Generate a schedule from your check-in, tasks, owned resources and re-solve queue — or add blocks manually." : "Start with the morning check-in."}</Empty>
            ) : (
              <ScheduleBoard key={board.map((b) => `${b.id}${b.start}${b.status}`).join("|")} date={date} blocks={board} />
            )}
            <details className="mt-4 border-t border-line pt-3">
              <summary className="text-sm text-accent">+ Add a block manually</summary>
              <ActionForm action={addBlock} resetOnSuccess className="mt-3 grid gap-2 sm:grid-cols-6">
                <input type="hidden" name="date" value={date} />
                <Field label="Title" className="sm:col-span-2"><input name="title" required className={inputCls} /></Field>
                <Field label="Start"><input name="start" type="time" required className={inputCls} /></Field>
                <Field label="End"><input name="end" type="time" required className={inputCls} /></Field>
                <Field label="Type">
                  <select name="category" className={inputCls}>{BLOCK_CATEGORIES.map((c) => <option key={c} value={c}>{human(c)}</option>)}</select>
                </Field>
                <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="fixed" /> Fixed</label>
                <div className="sm:col-span-6"><SubmitButton variant="secondary">Add block</SubmitButton></div>
              </ActionForm>
            </details>
          </Card>
          <Card title="Tasks due within a week">
            <TaskList tasks={dueTasks} goals={goals} today={today} />
            {laterTasks.length > 0 && <p className="mt-2 text-xs text-muted">{plural(laterTasks.length, "more task", "more tasks")} due later.</p>}
            <details className="mt-3 border-t border-line pt-3">
              <summary className="text-sm text-accent">+ Add task</summary>
              <div className="mt-3"><TaskForm goals={goals} defaultDate={date} /></div>
            </details>
          </Card>
        </div>
        <div className="space-y-4 lg:col-span-2">
          <Card title={checkin ? "Morning check-in ✓" : "Morning check-in"}>
            <ActionForm action={saveCheckin} className="space-y-3">
              <input type="hidden" name="date" value={date} />
              <Field label="Energy (1 = drained, 5 = excellent)">
                <div className="flex gap-1" role="radiogroup">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <label key={n} className="flex-1 cursor-pointer rounded-md border border-line py-1.5 text-center text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                      <input type="radio" name="energy" value={n} defaultChecked={(checkin?.energy ?? 3) === n} className="sr-only" />{n}
                    </label>
                  ))}
                </div>
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Available from"><input name="available_start" type="time" required defaultValue={defStart} className={inputCls} /></Field>
                <Field label="Until"><input name="available_end" type="time" required defaultValue={defEnd} className={inputCls} /></Field>
              </div>
              <Field label="Today's priorities"><textarea name="priorities" rows={2} defaultValue={checkin?.priorities ?? ""} className={inputCls} /></Field>
              <Field label="New commitments" hint="Add timed ones below so the planner works around them."><textarea name="new_commitments" rows={2} defaultValue={checkin?.new_commitments ?? ""} className={inputCls} /></Field>
              <Field label="Notes"><textarea name="notes" rows={2} defaultValue={checkin?.notes ?? ""} className={inputCls} /></Field>
              <SubmitButton>{checkin ? "Update check-in" : "Save check-in"}</SubmitButton>
            </ActionForm>
          </Card>
          <Card title="Classes, appointments & calendar">
            {events.length === 0 ? <p className="text-sm text-muted">No calendar events for this day.</p> : (
              <ul className="divide-y divide-line text-sm">
                {events.map((e) => (
                  <li key={e.id} className="flex items-center gap-2 py-1.5">
                    <span className="w-24 shrink-0 text-xs tabular-nums text-muted">{formatClock(e.starts_at, tz)}–{formatClock(e.ends_at, tz)}</span>
                    <span className="flex-1">{e.title}{e.location && <span className="text-xs text-muted"> · {e.location}</span>}</span>
                    <Badge>{e.source === "claude_connector" ? "via Claude" : e.source}</Badge>
                    <ActionButton action={deleteCalendarEvent} fields={{ id: e.id }} variant="ghost" confirm="Remove this event from MentorOS? (Your Google Calendar is not touched.)">✕</ActionButton>
                  </li>
                ))}
              </ul>
            )}
            <details className="mt-3 border-t border-line pt-3">
              <summary className="text-sm text-accent">+ Add class / appointment</summary>
              <ActionForm action={addCalendarEvent} resetOnSuccess className="mt-3 grid grid-cols-2 gap-2">
                <input type="hidden" name="date" value={date} />
                <Field label="Title" className="col-span-2"><input name="title" required className={inputCls} /></Field>
                <Field label="Start"><input name="start" type="time" required className={inputCls} /></Field>
                <Field label="End"><input name="end" type="time" required className={inputCls} /></Field>
                <Field label="Kind">
                  <select name="kind" className={inputCls}><option value="class">Class</option><option value="appointment">Appointment</option><option value="commitment">Commitment</option><option value="event">Event</option></select>
                </Field>
                <Field label="Location"><input name="location" className={inputCls} /></Field>
                <div className="col-span-2"><SubmitButton variant="secondary">Add</SubmitButton></div>
              </ActionForm>
            </details>
            <details className="mt-3 border-t border-line pt-3">
              <summary className="text-sm text-accent">Import .ics (Google Calendar export, timetable)</summary>
              <ActionForm action={importIcs} resetOnSuccess className="mt-3 space-y-2">
                <input type="file" name="file" accept=".ics,text/calendar" required className="text-sm" />
                <Field label="Treat events as">
                  <select name="kind" className={inputCls}><option value="class">Classes</option><option value="event">Events</option><option value="commitment">Commitments</option><option value="appointment">Appointments</option></select>
                </Field>
                <SubmitButton variant="secondary">Import next 60 days</SubmitButton>
              </ActionForm>
              <p className="mt-2 text-xs text-muted">Or ask Claude to read your Google Calendar with its connector and mirror events here through the MentorOS MCP connector (Settings).</p>
            </details>
          </Card>
        </div>
      </div>
    </>
  );
}
