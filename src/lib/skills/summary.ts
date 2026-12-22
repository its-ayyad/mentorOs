import type { SkillAssessment } from "../data/types";
import { SKILLS, levelBand, type SkillDef } from "./catalog";

export interface SkillSummary {
  skill: SkillDef;
  selfReported: number | null;
  demonstrated: number | null;
  demonstratedSource: string | null;
  lastAssessedAt: string | null;
  strengths: string[];
  weaknesses: string[];
  history: SkillAssessment[];
  nextTopics: string[];
  gap: number | null; // self-reported minus demonstrated (positive = overestimate)
}

const latest = (rows: SkillAssessment[]) =>
  rows.reduce<SkillAssessment | null>((a, b) => (!a || b.assessed_at > a.assessed_at ? b : a), null);

/**
 * Self-reported and demonstrated levels are kept apart. The demonstrated level
 * is the highest of the most recent quiz, practical and mentor assessments.
 */
export function summarizeSkills(assessments: SkillAssessment[]): SkillSummary[] {
  return SKILLS.map((skill) => {
    const rows = assessments.filter((a) => a.skill_key === skill.key).sort((a, b) => a.assessed_at.localeCompare(b.assessed_at));
    const self = latest(rows.filter((r) => r.source === "self_report"));
    const demos = (["quiz", "practical", "claude_mentor"] as const)
      .map((src) => latest(rows.filter((r) => r.source === src)))
      .filter((r): r is SkillAssessment => r !== null);
    const best = demos.reduce<SkillAssessment | null>((a, b) => (!a || Number(b.level) > Number(a.level) ? b : a), null);
    const demonstrated = best ? Number(best.level) : null;
    const selfReported = self ? Number(self.level) : null;
    const basis = demonstrated ?? selfReported ?? 0;
    return {
      skill,
      selfReported,
      demonstrated,
      demonstratedSource: best?.source ?? null,
      lastAssessedAt: rows.length ? rows[rows.length - 1].assessed_at : null,
      strengths: [...new Set(demos.flatMap((d) => d.strengths))],
      weaknesses: [...new Set(demos.flatMap((d) => d.weaknesses))],
      history: rows,
      nextTopics: skill.nextTopics[levelBand(basis)],
      gap: selfReported != null && demonstrated != null ? Math.round((selfReported - demonstrated) * 10) / 10 : null,
    };
  });
}
