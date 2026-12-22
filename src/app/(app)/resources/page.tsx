import Link from "next/link";
import { requireContext } from "@/lib/auth";
import { RESOURCE_STATUSES, RESOURCE_TYPES } from "@/lib/validation";
import { SKILLS, skillName } from "@/lib/skills/catalog";
import { CSV_COLUMNS } from "@/lib/resources/csv";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { ResourceFields, TYPE_LABEL } from "@/components/resource-form";
import { Badge, btn, Card, Empty, Field, human, inputCls, PageHeader, ProgressBar, Stat, statusTone } from "@/components/ui";
import { deleteResource, importCsv, saveResource } from "./actions";

export const metadata = { title: "Resource Library" };

export default async function ResourcesPage(props: PageProps<"/resources">) {
  const sp = await props.searchParams;
  const pick = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const [type, status, skill, q] = [pick("type"), pick("status"), pick("skill"), pick("q").toLowerCase()];
  const { repo } = await requireContext();
  const all = await repo.list("resources", { order: [{ column: "status" }, { column: "name" }] });
  const rows = all.filter((r) =>
    (!type || r.type === type) && (!status || r.status === status) && (!skill || r.related_skills.includes(skill)) &&
    (!q || `${r.name} ${r.provider ?? ""} ${r.category ?? ""} ${r.notes ?? ""}`.toLowerCase().includes(q)));
  const active = all.filter((r) => r.status === "in_progress");
  const hoursLeft = all.filter((r) => r.status !== "completed" && r.status !== "dropped").reduce((n, r) => n + Number(r.estimated_remaining_hours ?? 0), 0);

  return (
    <>
      <PageHeader
        title="Resource Library"
        description="Everything you already own. Your mentor recommends these before anything new."
        actions={<Link href="/api/export/resources.csv" className={btn.secondary}>Export CSV</Link>}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="Resources" value={all.length} />
        <Stat label="In progress" value={active.length} />
        <Stat label="Completed" value={all.filter((r) => r.status === "completed").length} />
        <Stat label="Estimated hours left" value={Math.round(hoursLeft)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <form className="grid gap-2 sm:grid-cols-5" role="search">
              <input name="q" defaultValue={q} placeholder="Search…" aria-label="Search resources" className={`${inputCls} sm:col-span-2`} />
              <select name="type" defaultValue={type} aria-label="Type" className={inputCls}>
                <option value="">All types</option>
                {RESOURCE_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </select>
              <select name="status" defaultValue={status} aria-label="Status" className={inputCls}>
                <option value="">All statuses</option>
                {RESOURCE_STATUSES.map((s) => <option key={s} value={s}>{human(s)}</option>)}
              </select>
              <select name="skill" defaultValue={skill} aria-label="Skill" className={inputCls}>
                <option value="">All skills</option>
                {SKILLS.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
              </select>
              <div className="flex gap-2 sm:col-span-5">
                <button className={btn.secondary} type="submit">Filter</button>
                {(type || status || skill || q) && <Link href="/resources" className={btn.ghost}>Clear</Link>}
              </div>
            </form>
          </Card>
          {rows.length === 0 ? (
            <Empty>{all.length ? "No resources match these filters." : "Your library is empty. Add the courses, books and docs you already have, or import a CSV."}</Empty>
          ) : (
            <div className="space-y-2">
              {rows.map((r) => (
                <details key={r.id} className="group rounded-xl border border-line bg-card shadow-sm">
                  <summary className="p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{r.name}</span>
                      <Badge>{TYPE_LABEL[r.type]}</Badge>
                      <Badge tone={statusTone(r.status)}>{human(r.status)}</Badge>
                      {!r.owned && <Badge tone="warn">Not owned yet</Badge>}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
                      {r.provider && <span>{r.provider}</span>}
                      {r.category && <span>{r.category}</span>}
                      {r.estimated_remaining_hours != null && <span>~{r.estimated_remaining_hours}h left</span>}
                      {r.related_skills.map((s) => <span key={s}>#{skillName(s)}</span>)}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <ProgressBar value={r.progress} label={`${r.name} progress`} />
                      <span className="w-10 text-right text-xs tabular-nums text-muted">{r.progress}%</span>
                    </div>
                  </summary>
                  <div className="border-t border-line p-4">
                    {r.url && <p className="mb-3 text-sm"><a href={r.url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">{r.url}</a></p>}
                    {r.notes && <p className="mb-3 whitespace-pre-wrap text-sm text-muted">{r.notes}</p>}
                    <ActionForm action={saveResource}>
                      <ResourceFields r={r} />
                      <div className="mt-3 flex gap-2"><SubmitButton>Save</SubmitButton></div>
                    </ActionForm>
                    <div className="mt-3"><ActionButton action={deleteResource} fields={{ id: r.id }} variant="danger" confirm={`Delete "${r.name}"?`}>Delete</ActionButton></div>
                  </div>
                </details>
              ))}
            </div>
          )}
        </div>
        <div className="space-y-4">
          <Card title="Add resource">
            <ActionForm action={saveResource} resetOnSuccess>
              <ResourceFields />
              <div className="mt-3"><SubmitButton>Add resource</SubmitButton></div>
            </ActionForm>
          </Card>
          <Card title="Import CSV">
            <p className="mb-2 text-xs text-muted">
              Header row with any of: <code className="break-words">{CSV_COLUMNS.join(", ")}</code>. Only <code>name</code> is required.
              Separate related skills with semicolons using skill keys (e.g. <code>dsa; cpp</code>).
            </p>
            <ActionForm action={importCsv} resetOnSuccess className="space-y-2">
              <Field label="CSV file"><input type="file" name="file" accept=".csv,text/csv" className="text-sm" /></Field>
              <Field label="…or paste CSV"><textarea name="csv" rows={4} className={`${inputCls} font-mono text-xs`} /></Field>
              <SubmitButton variant="secondary">Import</SubmitButton>
            </ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}
