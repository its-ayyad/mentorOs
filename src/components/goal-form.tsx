import type { Goal } from "@/lib/data/types";
import { GOAL_LEVELS, GOAL_STATUSES } from "@/lib/validation";
import { SKILLS } from "@/lib/skills/catalog";
import { Field, human, inputCls } from "./ui";

export const LEVEL_LABEL: Record<string, string> = {
  long_term: "Long-term", annual: "Annual", quarterly: "Quarterly", monthly: "Monthly", weekly: "Weekly",
};

/** Inputs shared by the create and edit goal forms. */
export function GoalFields({ goal, goals }: { goal?: Goal; goals: Goal[] }) {
  const parents = goals.filter((g) => g.id !== goal?.id);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Title" className="sm:col-span-2"><input name="title" required maxLength={200} defaultValue={goal?.title} className={inputCls} /></Field>
      <Field label="Level">
        <select name="level" defaultValue={goal?.level ?? "quarterly"} className={inputCls}>
          {GOAL_LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
        </select>
      </Field>
      <Field label="Parent goal (optional)">
        <select name="parent_id" defaultValue={goal?.parent_id ?? ""} className={inputCls}>
          <option value="">— None —</option>
          {parents.map((g) => <option key={g.id} value={g.id}>{LEVEL_LABEL[g.level]}: {g.title}</option>)}
        </select>
      </Field>
      <Field label="Priority">
        <select name="priority" defaultValue={goal?.priority ?? 2} className={inputCls}>
          <option value={1}>P1 — Critical</option>
          <option value={2}>P2 — High</option>
          <option value={3}>P3 — Medium</option>
          <option value={4}>P4 — Low</option>
        </select>
      </Field>
      <Field label="Deadline"><input name="deadline" type="date" defaultValue={goal?.deadline ?? ""} className={inputCls} /></Field>
      <Field label="Measurable success criteria" className="sm:col-span-2" hint="How will you know it's done? e.g. 'Solve 150 Codeforces problems rated ≥1400'">
        <textarea name="success_criteria" rows={2} defaultValue={goal?.success_criteria ?? ""} className={inputCls} />
      </Field>
      <div className="grid grid-cols-3 gap-2 sm:col-span-2">
        <Field label="Metric current"><input name="metric_current" type="number" step="any" defaultValue={goal?.metric_current ?? ""} className={inputCls} /></Field>
        <Field label="Metric target"><input name="metric_target" type="number" step="any" defaultValue={goal?.metric_target ?? ""} className={inputCls} /></Field>
        <Field label="Unit"><input name="metric_unit" maxLength={50} defaultValue={goal?.metric_unit ?? ""} placeholder="problems" className={inputCls} /></Field>
      </div>
      <Field label="Status">
        <select name="status" defaultValue={goal?.status ?? "active"} className={inputCls}>
          {GOAL_STATUSES.map((s) => <option key={s} value={s}>{human(s)}</option>)}
        </select>
      </Field>
      <Field label="Progress %"><input name="progress" type="number" min={0} max={100} defaultValue={goal?.progress ?? 0} className={inputCls} /></Field>
      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-xs font-medium text-muted">Related skills</legend>
        <div className="flex flex-wrap gap-1.5">
          {SKILLS.map((s) => (
            <label key={s.key} className="flex cursor-pointer items-center gap-1.5 rounded-md border border-line px-2 py-1 text-xs has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
              <input type="checkbox" name="related_skills" value={s.key} defaultChecked={goal?.related_skills.includes(s.key)} />
              {s.name}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Related projects (comma-separated)" className="sm:col-span-2">
        <input name="related_projects" defaultValue={goal?.related_projects.join(", ") ?? ""} className={inputCls} />
      </Field>
      <Field label="Description" className="sm:col-span-2"><textarea name="description" rows={2} defaultValue={goal?.description ?? ""} className={inputCls} /></Field>
    </div>
  );
}
