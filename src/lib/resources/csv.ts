import Papa from "papaparse";
import type { Resource } from "../data/types";
import { resourceSchema } from "../validation";
import { resolveSkillKey } from "../skills/names";
import type { z } from "zod";

export const CSV_COLUMNS = [
  "name", "url", "provider", "type", "category", "related_skills", "progress",
  "estimated_remaining_hours", "status", "owned", "notes",
] as const;

// Other common headers, so exports from Notion, Excel or course sites work as they are.
const HEADER_ALIASES: Record<string, (typeof CSV_COLUMNS)[number]> = {
  title: "name", course: "name", course_name: "name", course_title: "name", book: "name", book_title: "name", resource: "name",
  link: "url", website: "url", address: "url",
  author: "provider", authors: "provider", platform: "provider", publisher: "provider", instructor: "provider", source: "provider",
  kind: "type", format: "type", topic: "category", subject: "category",
  skills: "related_skills", skill: "related_skills", tags: "related_skills",
  completion: "progress", percent: "progress", percent_complete: "progress", "progress_%": "progress", "%": "progress",
  hours_left: "estimated_remaining_hours", remaining_hours: "estimated_remaining_hours",
  state: "status", own: "owned", comment: "notes", comments: "notes", description: "notes",
};
const TYPE_ALIASES: Record<string, string> = {
  udemy_course: "udemy", course: "online", online_course: "online", website: "online", article: "online", ebook: "book", textbook: "book",
  video: "youtube", videos: "youtube", youtube_course: "youtube", playlist: "youtube", docs: "documentation", repo: "github",
  repository: "github", github_repository: "github", personal_project: "project", online_resource: "online",
};
const STATUS_ALIASES: Record<string, string> = {
  done: "completed", complete: "completed", finished: "completed", read: "completed", started: "in_progress", reading: "in_progress",
  watching: "in_progress", active: "in_progress", ongoing: "in_progress", todo: "not_started", to_do: "not_started", new: "not_started",
  not_yet_started: "not_started", on_hold: "paused",
};
const slug = (s: string | undefined) => (s ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");

export function resourcesToCsv(rows: Resource[]): string {
  return Papa.unparse({
    fields: [...CSV_COLUMNS],
    data: rows.map((r) => [
      r.name, r.url ?? "", r.provider ?? "", r.type, r.category ?? "", r.related_skills.join("; "), r.progress,
      r.estimated_remaining_hours ?? "", r.status, r.owned ? "yes" : "no", r.notes ?? "",
    ]),
  });
}

export type ResourceInput = z.infer<typeof resourceSchema>;
export interface CsvImportResult {
  valid: ResourceInput[];
  errors: { row: number; message: string }[];
}

function headerName(h: string): string {
  const key = slug(h);
  return (CSV_COLUMNS as readonly string[]).includes(key) ? key : HEADER_ALIASES[key] ?? key;
}

/** True if the first line is a header row with a recognisable name column. */
export function looksLikeCsv(text: string): boolean {
  const first = Papa.parse<string[]>(text.replace(/^\uFEFF/, "").trim(), { preview: 1 }).data[0] ?? [];
  const names = first.map(headerName);
  return names.includes("name") && (first.length > 1 || first[0].trim().toLowerCase() === "name")
    && names.filter((n) => (CSV_COLUMNS as readonly string[]).includes(n)).length >= Math.min(2, first.length);
}

/** Parses a CSV with a header row. Common header and value variants are accepted; unknown columns are ignored. */
export function parseResourcesCsv(text: string): CsvImportResult {
  const used = new Set<string>();
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h, i) => {
      // If two columns mean the same thing, the first one wins.
      const n = headerName(h);
      if (!used.has(n)) {
        used.add(n);
        return n;
      }
      return `extra_${i}`;
    },
  });
  const valid: CsvImportResult["valid"] = [];
  // Papa warns about single-column files because it cannot detect a delimiter; that is fine here.
  const errors: CsvImportResult["errors"] = parsed.errors
    .filter((e) => e.code !== "UndetectableDelimiter")
    .map((e) => ({ row: (e.row ?? 0) + 2, message: e.message }));
  parsed.data.forEach((raw, i) => {
    const owned = (raw.owned ?? "yes").trim().toLowerCase();
    const type = slug(raw.type);
    const progress = (raw.progress ?? "").replace(/%/g, "").trim();
    const status = slug(raw.status) || (Number(progress) >= 100 ? "completed" : Number(progress) > 0 ? "in_progress" : "not_started");
    const candidate = {
      ...raw,
      progress,
      related_skills: (raw.related_skills ?? "").split(/[;,]/).map((s) => resolveSkillKey(s) ?? s.trim()).filter(Boolean),
      type: TYPE_ALIASES[type] ?? (type || "other"),
      status: STATUS_ALIASES[status] ?? status,
      owned: ["yes", "true", "1", "y", "on", ""].includes(owned) ? "on" : "off",
    };
    const res = resourceSchema.safeParse(candidate);
    if (res.success) valid.push(res.data);
    else errors.push({ row: i + 2, message: res.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") });
  });
  return { valid, errors };
}
