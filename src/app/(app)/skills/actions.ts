"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { parseForm, run, type ActionResult } from "@/lib/actions";
import { gradeQuiz, skillByKey, type QuizGrade } from "@/lib/skills/catalog";
import { list, optText, optUrl } from "@/lib/validation";

const skillKey = z.string().refine((k) => !!skillByKey(k), "Unknown skill");

export async function selfReport(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const d = parseForm(z.object({ skill_key: skillKey, level: z.coerce.number().min(0).max(5), notes: optText(2000) }), fd);
    await repo.insert("skill_assessments", { skill_key: d.skill_key, source: "self_report", level: d.level, notes: d.notes });
    revalidatePath("/skills", "layout");
    return "Self-assessment saved";
  });
}

export async function recordPractical(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { repo } = await requireContext();
    const d = parseForm(z.object({
      skill_key: skillKey,
      level: z.coerce.number().min(0).max(5),
      evidence_url: optUrl,
      notes: z.string().trim().min(10, "Describe the evidence (at least 10 characters)").max(5000),
      strengths: list,
      weaknesses: list,
    }), fd);
    await repo.insert("skill_assessments", { ...d, source: "practical" });
    revalidatePath("/skills", "layout");
    return "Practical evidence recorded";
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
