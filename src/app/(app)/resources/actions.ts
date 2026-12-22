"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { parseForm, run, type ActionResult } from "@/lib/actions";
import { resourceSchema } from "@/lib/validation";
import { parseResourcesCsv } from "@/lib/resources/csv";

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

export async function importCsv(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const file = fd.get("file");
    let text = String(fd.get("csv") ?? "");
    if (file instanceof File && file.size > 0) {
      if (file.size > 2_000_000) throw new Error("CSV file is larger than 2 MB");
      text = await file.text();
    }
    if (!text.trim()) throw new Error("Choose a CSV file or paste CSV text");
    const { valid, errors } = parseResourcesCsv(text);
    if (!valid.length) throw new Error(`No valid rows. ${errors.slice(0, 5).map((e) => `Row ${e.row}: ${e.message}`).join(" | ")}`);
    if (valid.length > 1000) throw new Error("At most 1000 rows per import");
    await repo.insertMany("resources", valid);
    revalidatePath("/resources");
    return `Imported ${valid.length} resource(s)${errors.length ? `; skipped ${errors.length} invalid row(s): ${errors.slice(0, 3).map((e) => `row ${e.row} (${e.message})`).join(", ")}` : ""}`;
  });
}
