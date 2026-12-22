import Papa from "papaparse";
import type { Resource } from "../data/types";
import { resourceSchema } from "../validation";
import type { z } from "zod";

export const CSV_COLUMNS = [
  "name", "url", "provider", "type", "category", "related_skills", "progress",
  "estimated_remaining_hours", "status", "owned", "notes",
] as const;

export function resourcesToCsv(rows: Resource[]): string {
  return Papa.unparse({
    fields: [...CSV_COLUMNS],
    data: rows.map((r) => [
      r.name, r.url ?? "", r.provider ?? "", r.type, r.category ?? "", r.related_skills.join("; "), r.progress,
      r.estimated_remaining_hours ?? "", r.status, r.owned ? "yes" : "no", r.notes ?? "",
    ]),
  });
}

export interface CsvImportResult {
  valid: z.infer<typeof resourceSchema>[];
  errors: { row: number; message: string }[];
}

/** Parses a CSV with a header row. Unknown columns are ignored. */
export function parseResourcesCsv(text: string): CsvImportResult {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, "_"),
  });
  const valid: CsvImportResult["valid"] = [];
  const errors: CsvImportResult["errors"] = parsed.errors.map((e) => ({ row: (e.row ?? 0) + 2, message: e.message }));
  parsed.data.forEach((raw, i) => {
    const owned = (raw.owned ?? "yes").trim().toLowerCase();
    const candidate = {
      ...raw,
      related_skills: (raw.related_skills ?? "").replace(/;/g, ","),
      type: (raw.type ?? "other").trim().toLowerCase() || "other",
      status: (raw.status ?? "not_started").trim().toLowerCase().replace(/\s+/g, "_") || "not_started",
      owned: ["yes", "true", "1", "y", "on", ""].includes(owned) ? "on" : "off",
    };
    const res = resourceSchema.safeParse(candidate);
    if (res.success) valid.push(res.data);
    else errors.push({ row: i + 2, message: res.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") });
  });
  return { valid, errors };
}
