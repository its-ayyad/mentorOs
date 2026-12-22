import type { Resource } from "@/lib/data/types";
import { RESOURCE_STATUSES, RESOURCE_TYPES } from "@/lib/validation";
import { SKILLS } from "@/lib/skills/catalog";
import { Field, human, inputCls } from "./ui";

export const TYPE_LABEL: Record<string, string> = {
  udemy: "Udemy course", book: "Book", youtube: "YouTube course", documentation: "Documentation", pdf: "PDF",
  github: "GitHub repository", project: "Personal project", online: "Online resource", other: "Other",
};

export function ResourceFields({ r }: { r?: Resource }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {r && <input type="hidden" name="id" value={r.id} />}
      <Field label="Name" className="sm:col-span-2"><input name="name" required maxLength={300} defaultValue={r?.name} className={inputCls} /></Field>
      <Field label="URL"><input name="url" type="url" defaultValue={r?.url ?? ""} placeholder="https://" className={inputCls} /></Field>
      <Field label="Provider / author"><input name="provider" maxLength={100} defaultValue={r?.provider ?? ""} className={inputCls} /></Field>
      <Field label="Type">
        <select name="type" defaultValue={r?.type ?? "udemy"} className={inputCls}>
          {RESOURCE_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
        </select>
      </Field>
      <Field label="Category"><input name="category" maxLength={100} defaultValue={r?.category ?? ""} placeholder="Backend, Algorithms…" className={inputCls} /></Field>
      <Field label="Status">
        <select name="status" defaultValue={r?.status ?? "not_started"} className={inputCls}>
          {RESOURCE_STATUSES.map((s) => <option key={s} value={s}>{human(s)}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Progress %"><input name="progress" type="number" min={0} max={100} defaultValue={r?.progress ?? 0} className={inputCls} /></Field>
        <Field label="Hours left"><input name="estimated_remaining_hours" type="number" min={0} step="0.5" defaultValue={r?.estimated_remaining_hours ?? ""} className={inputCls} /></Field>
      </div>
      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-xs font-medium text-muted">Related skills</legend>
        <div className="flex flex-wrap gap-1.5">
          {SKILLS.map((s) => (
            <label key={s.key} className="flex cursor-pointer items-center gap-1.5 rounded-md border border-line px-2 py-1 text-xs has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
              <input type="checkbox" name="related_skills" value={s.key} defaultChecked={r?.related_skills.includes(s.key)} />
              {s.name}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="owned" defaultChecked={r ? r.owned : true} />
        I already own / have access to this
      </label>
      <Field label="Personal notes" className="sm:col-span-2"><textarea name="notes" rows={2} defaultValue={r?.notes ?? ""} className={inputCls} /></Field>
    </div>
  );
}
