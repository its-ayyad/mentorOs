import type { SectionDef } from "@/lib/onboarding";
import { Field, inputCls } from "./ui";

/** Renders the inputs for one onboarding section, pre-filled with saved answers. */
export function AnswerFields({ section, values }: { section: SectionDef; values: Record<string, unknown> }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {section.fields.map((f) => {
        const v = values[f.key];
        const wide = f.type === "textarea" || f.type === "multiselect";
        const id = `f-${f.key}`;
        if (f.type === "multiselect") {
          const selected = Array.isArray(v) ? (v as string[]) : [];
          return (
            <fieldset key={f.key} className="sm:col-span-2">
              <legend className="mb-2 text-xs font-medium text-muted">{f.label}</legend>
              <div className="flex flex-wrap gap-2">
                {f.options!.map((o) => (
                  <label key={o} className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                    <input type="checkbox" name={f.key} value={o} defaultChecked={selected.includes(o)} className="accent-[var(--accent)]" />
                    {o}
                  </label>
                ))}
              </div>
            </fieldset>
          );
        }
        return (
          <Field key={f.key} label={f.label} hint={f.help} className={wide ? "sm:col-span-2" : undefined}>
            {f.type === "textarea" ? (
              <textarea id={id} name={f.key} rows={3} defaultValue={(v as string) ?? ""} placeholder={f.placeholder} className={inputCls} />
            ) : f.type === "select" ? (
              <select id={id} name={f.key} defaultValue={(v as string) ?? ""} className={inputCls}>
                <option value="">— Select —</option>
                {f.options!.map((o) => <option key={o}>{o}</option>)}
              </select>
            ) : (
              <input
                id={id}
                name={f.key}
                type={f.type}
                min={f.min}
                max={f.max}
                step={f.type === "number" ? "0.5" : undefined}
                defaultValue={v == null ? "" : String(v)}
                placeholder={f.placeholder}
                className={inputCls}
              />
            )}
          </Field>
        );
      })}
    </div>
  );
}
