"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { errorMessage, parseForm, run, type ActionResult } from "@/lib/actions";
import { resourceSchema } from "@/lib/validation";
import { findDuplicate } from "@/lib/resources/dedupe";
import { parseResourceList } from "@/lib/resources/parse-text";

export async function saveResource(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const data = parseForm(resourceSchema, fd);
    if (data.status === "completed") data.progress = 100;
    const id = fd.get("id");
    if (id) {
      await repo.update("resources", z.string().uuid().parse(id), data);
    } else {
      await repo.insert("resources", data);
    }
    revalidatePath("/resources");
    return id ? "Resource updated" : "Resource added";
  });
}

export async function deleteResource(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    await repo.remove("resources", z.string().uuid().parse(fd.get("id")));
    revalidatePath("/resources");
    return "Deleted";
  });
}

/** Quick add: a name, a link, or both. Details can follow later. */
export async function quickAdd(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const line = z.string().trim().min(1, "Enter a name or a link").max(2000).parse(fd.get("line"));
    const draft = parseResourceList(line.replace(/\s*\n\s*/g, " "))[0]?.resource;
    if (!draft) throw new Error("Enter a name or a link");
    const dup = findDuplicate(await repo.list("resources"), draft);
    if (dup) throw new Error(`Already in your library: ${dup.name}`);
    await repo.insert("resources", draft);
    revalidatePath("/", "layout");
    return `Added ${draft.name}`;
  });
}

export type ImportResult = { ok: true; added: number; skipped: string[] } | { ok: false; error: string };

/** Saves rows the user picked in the import preview. Duplicates are skipped. */
export async function importResources(rows: unknown): Promise<ImportResult> {
  try {
    const { repo } = await requireContext();
    const parsed = z.array(resourceSchema).min(1, "Select at least one resource").max(1000, "At most 1000 resources at a time").parse(rows);
    const known: { name: string; url: string | null }[] = await repo.list("resources");
    const fresh: typeof parsed = [];
    const skipped: string[] = [];
    for (const r of parsed) {
      if (findDuplicate(known, r)) skipped.push(r.name);
      else {
        fresh.push(r.status === "completed" ? { ...r, progress: 100 } : r);
        known.push(r);
      }
    }
    if (fresh.length) await repo.insertMany("resources", fresh);
    revalidatePath("/", "layout");
    return { ok: true, added: fresh.length, skipped };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}
