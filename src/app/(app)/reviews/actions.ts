"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { parseForm, run, type ActionResult } from "@/lib/actions";
import { reviewSchema } from "@/lib/validation";
import { periodStats } from "@/lib/reviews";

export async function saveReview(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const d = parseForm(reviewSchema, fd);
    const stats = await periodStats(repo, d.period, d.period_start);
    await repo.upsert("reviews", { ...d, stats: stats as unknown as Record<string, unknown> }, ["user_id", "period", "period_start"]);
    revalidatePath("/reviews");
    return "Review saved";
  });
}

export async function deleteReview(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    await repo.remove("reviews", z.string().uuid().parse(fd.get("id")));
    revalidatePath("/reviews");
    return "Deleted";
  });
}
