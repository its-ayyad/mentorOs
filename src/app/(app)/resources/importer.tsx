"use client";

import { useRef, useState, useTransition } from "react";
import { looksLikeCsv, parseResourcesCsv, type ResourceInput } from "@/lib/resources/csv";
import { findDuplicate } from "@/lib/resources/dedupe";
import { fileAsResource, parseResourceList } from "@/lib/resources/parse-text";
import { readFileText } from "@/lib/resources/read-file";
import { plural } from "@/lib/text";
import { btn, Field, human, inputCls } from "@/components/ui";
import { importResources } from "./actions";

interface Row {
  id: number;
  on: boolean;
  resource: ResourceInput;
  duplicate: boolean;
  isFile?: boolean;
}

/** Import from CSV, documents or pasted text, with a preview before anything is saved. */
export function Importer({ known }: { known: { name: string; url: string | null }[] }) {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [reading, setReading] = useState(false);
  const [saving, startSaving] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const selected = rows.filter((r) => r.on && r.resource.name.trim());

  function rowsFrom(content: string, isCsv: boolean, messages: string[]): Omit<Row, "id">[] {
    if (isCsv || looksLikeCsv(content)) {
      const { valid, errors } = parseResourcesCsv(content);
      if (errors.length) messages.push(`Skipped ${plural(errors.length, "row")}: ${errors.slice(0, 3).map((e) => `row ${e.row} (${e.message})`).join(", ")}`);
      return valid.map((resource) => ({ on: true, resource, duplicate: false }));
    }
    return parseResourceList(content).map((d) => ({ on: d.likely, resource: d.resource, duplicate: false }));
  }

  function show(found: Omit<Row, "id">[], messages: string[]) {
    const seen = [...known];
    setRows(found.map((r, id) => {
      const duplicate = !!findDuplicate(seen, r.resource);
      if (!duplicate) seen.push(r.resource);
      return { ...r, id, duplicate, on: r.on && !duplicate };
    }));
    setNotes(messages);
    if (!found.length) setError("No resources found. Put one on each line, or use a CSV with a name column.");
  }

  async function readFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(""); setDone(""); setReading(true);
    const messages: string[] = [];
    const found: Omit<Row, "id">[] = [];
    for (const file of [...files]) {
      try {
        const { text: content, note } = await readFileText(file);
        if (note) messages.push(`${file.name}: ${note}`);
        const isCsv = /\.(csv|tsv)$/i.test(file.name);
        if (!isCsv) found.push({ on: false, resource: fileAsResource(file.name), duplicate: false, isFile: true });
        found.push(...rowsFrom(content, isCsv, messages));
      } catch (e) {
        messages.push(e instanceof Error ? e.message : `${file.name} could not be read`);
      }
    }
    show(found, messages);
    setReading(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  function readText() {
    setError(""); setDone("");
    const messages: string[] = [];
    show(rowsFrom(text, false, messages), messages);
  }

  function save() {
    setError("");
    startSaving(async () => {
      const res = await importResources(selected.map((r) => r.resource));
      if (!res.ok) return setError(res.error);
      setDone(`Added ${plural(res.added, "resource")}${res.skipped.length ? `. Already in your library: ${res.skipped.join(", ")}` : ""}`);
      setRows([]); setNotes([]); setText("");
    });
  }

  const patch = (id: number, p: Partial<Row>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...p } : r)));

  return (
    <div className="space-y-3">
      <Field label="Choose files (CSV, PDF, Word, Markdown or text)">
        <input ref={fileRef} type="file" multiple accept=".csv,.tsv,.pdf,.docx,.md,.markdown,.txt" onChange={(e) => void readFiles(e.target.files)} className="w-full text-sm" />
      </Field>
      <Field label="Or paste a list, one resource per line">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder={"Clean Code by Robert C. Martin, 40%\nhttps://…"} className={inputCls} />
      </Field>
      <button type="button" className={btn.secondary} disabled={!text.trim() || reading} onClick={readText}>Preview</button>
      <div aria-live="polite" className="space-y-2 text-sm">
        {reading && <p className="text-muted">Reading…</p>}
        {error && <p className="rounded-md bg-bad/10 px-3 py-2 text-bad">{error}</p>}
        {done && <p className="text-ok">{done}</p>}
        {notes.map((n) => <p key={n} className="text-warn">{n}</p>)}
      </div>
      {rows.length > 0 && (
        <div className="rounded-lg border border-line">
          <p className="border-b border-line p-3 text-sm text-muted">Tick what to add. Names can be edited; nothing is saved until you add it.</p>
          <ul className="max-h-96 divide-y divide-line overflow-y-auto">
            {rows.map((r) => (
              <li key={r.id} className="flex items-start gap-2 p-2">
                <input type="checkbox" checked={r.on} disabled={r.duplicate} onChange={(e) => patch(r.id, { on: e.target.checked })} aria-label={`Add ${r.resource.name}`} className="mt-2.5" />
                <div className="min-w-0 flex-1">
                  <input value={r.resource.name} maxLength={300} disabled={r.duplicate} aria-label="Name" onChange={(e) => patch(r.id, { resource: { ...r.resource, name: e.target.value } })} className={`${inputCls} py-1`} />
                  <div className="mt-0.5 truncate text-xs text-muted">
                    {r.duplicate ? "Already in your library or this list" : [
                      r.isFile ? "The document itself (only the entry is saved, not the file)" : human(r.resource.type),
                      r.resource.provider, r.resource.progress ? `${r.resource.progress}%` : null, r.resource.url,
                    ].filter(Boolean).join(" · ")}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="border-t border-line p-3">
            <button type="button" className={btn.primary} disabled={!selected.length || saving} onClick={save}>{saving ? "Adding…" : `Add ${plural(selected.length, "resource")}`}</button>
          </div>
        </div>
      )}
    </div>
  );
}
