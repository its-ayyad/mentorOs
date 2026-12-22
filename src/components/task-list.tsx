import type { Goal, Task } from "@/lib/data/types";
import { formatDate } from "@/lib/time";
import { TASK_CATEGORIES } from "@/lib/validation";
import { createTask, deleteTask, setTaskStatus } from "@/app/(app)/goals/actions";
import { ActionButton, ActionForm, SubmitButton } from "./forms";
import { Badge, Empty, Field, human, inputCls, priorityTone } from "./ui";

export function TaskList({ tasks, goals, today }: { tasks: Task[]; goals: Goal[]; today: string }) {
  const goalTitle = new Map(goals.map((g) => [g.id, g.title]));
  if (!tasks.length) return <Empty>No tasks here.</Empty>;
  return (
    <ul className="divide-y divide-line">
      {tasks.map((t) => (
        <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
          <ActionButton action={setTaskStatus} fields={{ id: t.id, status: t.status === "done" ? "todo" : "done" }} variant="ghost" className="text-base">
            <span aria-label={t.status === "done" ? "Mark not done" : "Mark done"}>{t.status === "done" ? "☑" : "☐"}</span>
          </ActionButton>
          <div className="min-w-0 flex-1">
            <div className={`text-sm ${t.status === "done" ? "text-muted line-through" : ""}`}>{t.title}</div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <Badge tone={priorityTone(t.priority)}>P{t.priority}</Badge>
              <span>{human(t.category)}</span>
              {t.estimated_minutes && <span>· {t.estimated_minutes} min</span>}
              {t.due_date && <span className={t.due_date < today && t.status !== "done" ? "text-bad" : ""}>· due {formatDate(t.due_date)}</span>}
              {t.goal_id && goalTitle.get(t.goal_id) && <span>· ◎ {goalTitle.get(t.goal_id)}</span>}
              {t.source === "claude" && <Badge tone="accent">via Claude</Badge>}
            </div>
          </div>
          {t.status !== "done" && t.status !== "in_progress" && (
            <ActionButton action={setTaskStatus} fields={{ id: t.id, status: "in_progress" }} variant="ghost">Start</ActionButton>
          )}
          <ActionButton action={deleteTask} fields={{ id: t.id }} variant="ghost" confirm={`Delete task "${t.title}"?`}>Delete</ActionButton>
        </li>
      ))}
    </ul>
  );
}

export function TaskForm({ goals, defaultGoalId, defaultDate }: { goals: Goal[]; defaultGoalId?: string; defaultDate?: string }) {
  return (
    <ActionForm action={createTask} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
      <Field label="Task" className="sm:col-span-2"><input name="title" required maxLength={300} className={inputCls} /></Field>
      <Field label="Goal">
        <select name="goal_id" defaultValue={defaultGoalId ?? ""} className={inputCls}>
          <option value="">— None —</option>
          {goals.filter((g) => !["completed", "abandoned"].includes(g.status)).map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
        </select>
      </Field>
      <Field label="Category">
        <select name="category" defaultValue="study" className={inputCls}>
          {TASK_CATEGORIES.map((c) => <option key={c} value={c}>{human(c)}</option>)}
        </select>
      </Field>
      <Field label="Priority">
        <select name="priority" defaultValue={2} className={inputCls}>
          {[1, 2, 3, 4].map((p) => <option key={p} value={p}>P{p}</option>)}
        </select>
      </Field>
      <Field label="Due date"><input name="due_date" type="date" defaultValue={defaultDate} className={inputCls} /></Field>
      <Field label="Estimated minutes"><input name="estimated_minutes" type="number" min={5} max={720} step={5} placeholder="45" className={inputCls} /></Field>
      <div className="flex items-end"><SubmitButton>Add task</SubmitButton></div>
    </ActionForm>
  );
}
