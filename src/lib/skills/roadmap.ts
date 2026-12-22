import type { Goal, Resource } from "../data/types";
import { SKILLS, type SkillDef } from "./catalog";
import type { SkillSummary } from "./summary";

/** Skills in prerequisite order (stable topological sort of the catalog). */
export function orderedSkills(): SkillDef[] {
  const done = new Set<string>();
  const out: SkillDef[] = [];
  const visit = (s: SkillDef, stack: Set<string>) => {
    if (done.has(s.key) || stack.has(s.key)) return;
    stack.add(s.key);
    for (const p of s.prerequisites) {
      const dep = SKILLS.find((x) => x.key === p);
      if (dep) visit(dep, stack);
    }
    done.add(s.key);
    out.push(s);
  };
  for (const s of SKILLS) visit(s, new Set());
  return out;
}

const UNASSESSED_RANK = 2;

export interface RoadmapItem {
  summary: SkillSummary;
  level: number | null; // demonstrated if known, otherwise self-reported, otherwise null (not assessed)
  levelBasis: "demonstrated" | "self-reported" | "none";
  goalPriority: number | null; // best priority of active goals needing this skill
  prerequisitesMet: boolean; // false only when an assessed prerequisite is below level 2
  unassessedPrerequisites: string[];
  ownedResources: Resource[];
  focusScore: number;
}

/**
 * Ranks skills to focus on: those needed by high-priority goals, with low
 * current level, whose prerequisites are not known to be missing. An unassessed
 * skill has no level: it is neither assumed to be zero nor assumed to be fine,
 * it just ranks between a weak and a strong result. Owned resources
 * are attached first so the mentor never jumps to buying something new.
 */
export function buildRoadmap(summaries: SkillSummary[], goals: Goal[], resources: Resource[]): RoadmapItem[] {
  const active = goals.filter((g) => !["completed", "abandoned"].includes(g.status));
  const levelOf = (key: string) => {
    const s = summaries.find((x) => x.skill.key === key);
    return s?.demonstrated ?? s?.selfReported ?? null;
  };
  return orderedSkills().map((skill) => {
    const summary = summaries.find((s) => s.skill.key === skill.key)!;
    const level = levelOf(skill.key);
    const prios = active.filter((g) => g.related_skills.includes(skill.key)).map((g) => g.priority);
    const goalPriority = prios.length ? Math.min(...prios) : null;
    const prerequisitesMet = skill.prerequisites.every((p) => (levelOf(p) ?? 2) >= 2);
    const unassessedPrerequisites = skill.prerequisites.filter((p) => levelOf(p) == null);
    const ownedResources = resources
      .filter((r) => r.owned && r.related_skills.includes(skill.key) && !["completed", "dropped"].includes(r.status))
      .sort((a, b) => Number(b.status === "in_progress") - Number(a.status === "in_progress") || b.progress - a.progress);
    let focusScore = (5 - (level ?? UNASSESSED_RANK)) * 2 - unassessedPrerequisites.length;
    if (goalPriority != null) focusScore += (5 - goalPriority) * 4;
    if (!prerequisitesMet) focusScore -= 8;
    if (ownedResources.length) focusScore += 1;
    return {
      summary, level,
      levelBasis: summary.demonstrated != null ? "demonstrated" : summary.selfReported != null ? "self-reported" : "none",
      goalPriority, prerequisitesMet, unassessedPrerequisites, ownedResources, focusScore,
    };
  });
}

/** The top skills to work on next. */
export function focusItems(items: RoadmapItem[], count = 3): RoadmapItem[] {
  return items.filter((i) => i.prerequisitesMet && (i.level ?? 0) < 5).sort((a, b) => b.focusScore - a.focusScore).slice(0, count);
}
