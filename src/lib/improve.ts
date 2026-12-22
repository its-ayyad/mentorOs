import type { CodingAttempt, ProfileFact, SkillAssessment } from "./data/types";
import type { SkillSummary } from "./skills/summary";
import { analyzeAttempts } from "./trainer/problems";
import { skillLabel } from "./skills/names";
import { plural } from "./text";

export interface ImprovementArea {
  title: string;
  /** Where this comes from, in words the user can check. */
  evidence: string;
  /** "observed" is backed by a result; "stated" is only something the user said. */
  basis: "observed" | "stated";
  skillKey: string | null;
  href: string;
}

const SOURCE_LABEL: Record<SkillAssessment["source"], string> = {
  self_report: "self-report", quiz: "quiz", practical: "practical evidence", claude_mentor: "mentor assessment",
};
const norm = (s: string) => s.trim().toLowerCase();

/**
 * Areas needing improvement, built only from recorded results: weaknesses in
 * the latest assessments, recurring coding mistakes and observations with
 * evidence. Things the user merely mentioned come last and are marked as such.
 * Unassessed skills are never listed: unknown is not the same as weak.
 */
export function improvementAreas(summaries: SkillSummary[], attempts: CodingAttempt[], facts: ProfileFact[]): ImprovementArea[] {
  const out: ImprovementArea[] = [];
  const seen = new Set<string>();
  const add = (a: ImprovementArea) => {
    const key = `${a.skillKey ?? ""}|${norm(a.title)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(a);
  };

  const tested = summaries.flatMap((s) => {
    const results = s.history.filter((h) => h.source !== "self_report");
    // Newest first; keep the latest result per source, as the summary does.
    const latest = [...results].reverse().filter((h, i, arr) => arr.findIndex((x) => x.source === h.source) === i);
    return latest.flatMap((h, i) => h.weaknesses
      // A later result that lists the topic as a strength settles it.
      .filter((w) => !latest.slice(0, i).some((newer) => newer.strengths.some((x) => norm(x) === norm(w))))
      .map((w) => ({ w, h, s })));
  });
  tested.sort((a, b) => b.h.assessed_at.localeCompare(a.h.assessed_at));
  for (const { w, h, s } of tested) {
    add({
      title: w,
      evidence: `${s.skill.name} ${SOURCE_LABEL[h.source]}, ${h.assessed_at.slice(0, 10)}${h.score != null && h.max_score ? ` (${h.score}/${h.max_score})` : ""}`,
      basis: "observed", skillKey: s.skill.key, href: `/skills/${s.skill.key}`,
    });
  }

  const report = analyzeAttempts(attempts);
  for (const m of report.mistakeCounts.filter((x) => x.count >= 2)) {
    add({ title: `Coding: ${m.category}`, evidence: `Seen in ${plural(m.count, "attempt")}`, basis: "observed", skillKey: "dsa", href: "/trainer" });
  }
  for (const t of report.topicStats.filter((x) => x.weak)) {
    add({ title: `Coding: ${t.topic}`, evidence: `${t.independent} of ${plural(t.attempts, "problem")} solved without help`, basis: "observed", skillKey: "dsa", href: "/trainer" });
  }

  const challenges = facts.filter((f) => f.status === "active" && f.category === "challenge");
  for (const f of [...challenges].sort((a, b) => Number(b.basis === "observed") - Number(a.basis === "observed"))) {
    add({
      title: f.content,
      evidence: f.basis === "observed" ? f.evidence ?? f.evidence_url ?? "" : `You mentioned this${f.skill_key ? ` about ${skillLabel(f.skill_key)}` : ""}`,
      basis: f.basis, skillKey: f.skill_key, href: f.skill_key ? `/skills/${f.skill_key}` : "/profile",
    });
  }
  return out;
}
