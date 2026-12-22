import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProfile, requireContext } from "@/lib/auth";
import { formatDate, formatDateTime, localDate } from "@/lib/time";
import { skillName } from "@/lib/skills/catalog";
import { GOAL_STATUSES } from "@/lib/validation";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { GoalFields, LEVEL_LABEL } from "@/components/goal-form";
import { TaskForm, TaskList } from "@/components/task-list";
import { Badge, btn, Card, Empty, Field, human, inputCls, PageHeader, priorityTone, ProgressBar, statusTone } from "@/components/ui";
import { deleteGoal, recordProgress, updateGoal } from "../actions";

export const metadata: Metadata = { title: "Goal" };

export default async function GoalDetail(props: PageProps<"/goals/[id]">) {
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { repo } = await requireContext();
  const profile = await getProfile();
  const goal = await repo.get("goals", id);
  if (!goal) notFound();
  const [goals, history, tasks, resources] = await Promise.all([
    repo.list("goals", { order: [{ column: "priority" }] }),
    repo.list("goal_progress", { eq: { goal_id: id }, order: [{ column: "recorded_at", ascending: false }] }),
    repo.list("tasks", { eq: { goal_id: id }, order: [{ column: "status" }, { column: "priority" }] }),
    repo.list("resources"),
  ]);
  const today = localDate(new Date(), profile.timezone);
  const parent = goal.parent_id ? goals.find((g) => g.id === goal.parent_id) : null;
  const subgoals = goals.filter((g) => g.parent_id === id);
  const related = resources.filter((r) => r.related_skills.some((s) => goal.related_skills.includes(s)) && r.status !== "dropped");

  return (
    <>
      <PageHeader
        title={goal.title}
        description={<span className="flex flex-wrap items-center gap-2">
          <Badge tone={priorityTone(goal.priority)}>P{goal.priority}</Badge>
          <Badge>{LEVEL_LABEL[goal.level]}</Badge>
          <Badge tone={statusTone(goal.status)}>{human(goal.status)}</Badge>
          {goal.deadline && <span>Due {formatDate(goal.deadline)}</span>}
          {parent && <span>· Part of <Link className="text-accent hover:underline" href={`/goals/${parent.id}`}>{parent.title}</Link></span>}
        </span>}
        actions={<Link href="/goals" className={btn.secondary}>All goals</Link>}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Progress">
            <div className="flex items-center gap-3">
              <ProgressBar value={goal.progress} label="Goal progress" />
              <span className="text-sm font-medium tabular-nums">{goal.progress}%</span>
            </div>
            {goal.metric_target != null && (
              <p className="mt-2 text-sm text-muted">Metric: {goal.metric_current ?? 0} / {goal.metric_target} {goal.metric_unit}</p>
            )}
            {goal.success_criteria && <p className="mt-2 text-sm"><span className="text-muted">Success criteria:</span> {goal.success_criteria}</p>}
            <ActionForm action={recordProgress} resetOnSuccess className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-4">
              <input type="hidden" name="id" value={goal.id} />
              <Field label="Progress %"><input name="progress" type="number" min={0} max={100} defaultValue={goal.progress} className={inputCls} /></Field>
              <Field label={`Metric value${goal.metric_unit ? ` (${goal.metric_unit})` : ""}`}><input name="metric_value" type="number" step="any" className={inputCls} /></Field>
              <Field label="Status">
                <select name="status" defaultValue={goal.status} className={inputCls}>
                  {GOAL_STATUSES.map((s) => <option key={s} value={s}>{human(s)}</option>)}
                </select>
              </Field>
              <Field label="Note"><input name="note" maxLength={2000} className={inputCls} /></Field>
              <div className="sm:col-span-4"><SubmitButton>Record progress</SubmitButton></div>
            </ActionForm>
          </Card>
          <Card title="Progress history">
            {history.length === 0 ? <Empty>No history yet.</Empty> : (
              <ol className="space-y-2 text-sm">
                {history.map((h) => (
                  <li key={h.id} className="flex flex-wrap gap-2">
                    <span className="w-36 shrink-0 text-muted">{formatDateTime(h.recorded_at, profile.timezone)}</span>
                    <span className="font-medium tabular-nums">{h.progress}%</span>
                    {h.metric_value != null && <span className="text-muted">({h.metric_value} {goal.metric_unit})</span>}
                    {h.status && <Badge tone={statusTone(h.status)}>{human(h.status)}</Badge>}
                    {h.note && <span className="text-muted">{h.note}</span>}
                  </li>
                ))}
              </ol>
            )}
          </Card>
          <Card title="Tasks for this goal">
            <TaskList tasks={tasks} goals={goals} today={today} />
            <details className="mt-3 border-t border-line pt-3">
              <summary className="text-sm text-accent">+ Add task</summary>
              <div className="mt-3"><TaskForm goals={goals} defaultGoalId={goal.id} /></div>
            </details>
          </Card>
          <Card title="Edit goal">
            <ActionForm action={updateGoal}>
              <input type="hidden" name="id" value={goal.id} />
              <GoalFields goal={goal} goals={goals} />
              <div className="mt-4 flex gap-2"><SubmitButton>Save changes</SubmitButton></div>
            </ActionForm>
            <div className="mt-4 border-t border-line pt-4">
              <ActionButton action={deleteGoal} fields={{ id: goal.id }} variant="danger" confirm="Delete this goal and its progress history? Sub-goals and tasks are kept but unlinked.">
                Delete goal
              </ActionButton>
            </div>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Sub-goals">
            {subgoals.length === 0 ? <p className="text-sm text-muted">None. Set this goal as the parent when creating a smaller goal.</p> : (
              <ul className="space-y-2 text-sm">
                {subgoals.map((s) => (
                  <li key={s.id}><Link href={`/goals/${s.id}`} className="hover:underline">{LEVEL_LABEL[s.level]}: {s.title}</Link> <span className="text-muted">{s.progress}%</span></li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Related skills & projects">
            <div className="flex flex-wrap gap-1.5">
              {goal.related_skills.map((s) => <Link key={s} href={`/skills/${s}`}><Badge tone="accent">{skillName(s)}</Badge></Link>)}
              {goal.related_projects.map((p) => <Badge key={p}>{p}</Badge>)}
              {!goal.related_skills.length && !goal.related_projects.length && <span className="text-sm text-muted">None linked.</span>}
            </div>
          </Card>
          <Card title="Your resources for this goal">
            {related.length === 0 ? <p className="text-sm text-muted">No owned resources match this goal&apos;s skills.</p> : (
              <ul className="space-y-2 text-sm">
                {related.map((r) => <li key={r.id}>{r.name} <span className="text-muted">· {r.progress}%</span></li>)}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
