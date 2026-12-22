"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { parseForm, run, type ActionResult } from "@/lib/actions";
import { gradeQuiz, skillByKey, type QuizGrade } from "@/lib/skills/catalog";
import { reqUrl } from "@/lib/validation";

const skillKey = z.string().refine((k) => !!skillByKey(k), "Unknown skill");

/**
 * Submits real work for a skill. It carries no level: a mentor assessment
 * decides that after reviewing it.
 */
export async function submitEvidence(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const d = parseForm(z.object({
      skill_key: skillKey,
      evidence_url: reqUrl,
      content: z.string().trim().min(10, "Describe the work (at least 10 characters)").max(1000),
    }), fd);
    await repo.insert("profile_facts", { ...d, category: "project", basis: "stated", source: "app" });
    revalidatePath("/skills", "layout");
    return "Saved. Ask your mentor to review it.";
  });
}

export type QuizResult = { ok: true; grade: QuizGrade } | { ok: false; error: string } | null;

export async function submitQuiz(_: QuizResult, fd: FormData): Promise<QuizResult> {
  try {
    const { repo } = await requireContext();
    const skill = skillByKey(String(fd.get("skill_key")));
    if (!skill) return { ok: false, error: "Unknown skill" };
    const answers: Record<string, number | null> = {};
    for (const q of skill.quiz) {
      const v = fd.get(q.id);
      answers[q.id] = v == null || v === "" ? null : Number(v);
    }
    if (Object.values(answers).some((a) => a == null)) return { ok: false, error: "Answer every question before submitting." };
    const grade = gradeQuiz(skill, answers);
    await repo.insert("skill_assessments", {
      skill_key: skill.key, source: "quiz", level: grade.level, score: grade.score, max_score: grade.max,
      strengths: grade.strengths, weaknesses: grade.weaknesses, details: { answers },
    });
    revalidatePath("/skills", "layout");
    return { ok: true, grade };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to grade quiz" };
  }
}

export async function deleteAssessment(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    await repo.remove("skill_assessments", z.string().uuid().parse(fd.get("id")));
    revalidatePath("/skills", "layout");
    return "Deleted";
  });
}
