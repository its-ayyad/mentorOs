import "server-only";
import type { Repo } from "./data/repo";
import { loadProfile } from "./auth";
import { summarizeSkills } from "./skills/summary";
import { analyzeAttempts } from "./trainer/problems";
import { activeDays, computeAlignment, formatMinutes, streak } from "./insights";
import { addDays, formatClock, localDate, zonedToUtc } from "./time";
import { ONBOARDING_SECTIONS } from "./onboarding";
import { skillName } from "./skills/catalog";
import { improvementAreas } from "./improve";
import { awaitingReview, FACT_CATEGORIES, FACT_CATEGORY_LABEL } from "./profile";
import { plural } from "@/lib/text";

/** Everything Claude needs to act as a mentor, built only from stored data. */
export async function buildAssistantContext(repo: Repo) {
  const profile = await loadProfile(repo);
  const tz = profile.timezone;
  const today = localDate(new Date(), tz);
  const weekAgo = zonedToUtc(addDays(today, -7), "00:00", tz).toISOString();
  const [goals, resources, assessments, attempts, tasks, blocks, sessions, events, checkins, facts] = await Promise.all([
    repo.list("goals", { order: [{ column: "priority" }, { column: "deadline" }] }),
    repo.list("resources", { order: [{ column: "status" }, { column: "name" }] }),
    repo.list("skill_assessments", { order: [{ column: "assessed_at" }] }),
    repo.list("coding_attempts", { order: [{ column: "attempted_at", ascending: false }], limit: 200 }),
    repo.list("tasks", { order: [{ column: "priority" }, { column: "due_date" }] }),
    repo.list("plan_blocks", { eq: { date: today }, order: [{ column: "start_at" }] }),
    repo.list("learning_sessions", { gte: { started_at: weekAgo }, order: [{ column: "started_at" }] }),
    repo.list("calendar_events", {
      gte: { ends_at: zonedToUtc(today, "00:00", tz).toISOString() },
      lt: { starts_at: zonedToUtc(addDays(today, 7), "00:00", tz).toISOString() },
      order: [{ column: "starts_at" }],
    }),
    repo.list("checkins", { eq: { date: today }, limit: 1 }),
    repo.list("profile_facts", { eq: { status: "active" }, order: [{ column: "created_at" }] }),
  ]);
  const skills = summarizeSkills(assessments);
  const trainer = analyzeAttempts(attempts);
  const allSessions = await repo.list("learning_sessions", { order: [{ column: "started_at", ascending: false }], limit: 500 });
  const st = streak(activeDays(allSessions, attempts, tasks, tz), today);
  const recentDone = tasks.filter((t) => t.status === "done" && t.completed_at && t.completed_at >= weekAgo);
  const alignment = computeAlignment(goals, sessions, recentDone);

  return {
    generated_at: new Date().toISOString(),
    timezone: tz,
    today,
    profile: {
      display_name: profile.display_name,
      onboarding_completed: profile.onboarding_completed,
      answers: profile.answers,
      facts: facts.map((f) => ({
        id: f.id, category: f.category, content: f.content, basis: f.basis, source: f.source, skill_key: f.skill_key,
        evidence: f.evidence, evidence_url: f.evidence_url, recorded_at: f.created_at,
      })),
      evidence_awaiting_review: awaitingReview(facts).map((f) => ({ id: f.id, skill_key: f.skill_key, content: f.content, evidence_url: f.evidence_url })),
    },
    areas_to_improve: improvementAreas(skills, attempts, facts)
      .map((a) => ({ title: a.title, basis: a.basis, evidence: a.evidence, skill_key: a.skillKey })),
    goals: goals.map((g) => ({
      id: g.id, title: g.title, level: g.level, priority: g.priority, status: g.status, progress: g.progress,
      deadline: g.deadline, success_criteria: g.success_criteria, related_skills: g.related_skills,
      metric: g.metric_target != null ? `${g.metric_current ?? 0}/${g.metric_target} ${g.metric_unit ?? ""}`.trim() : null,
    })),
    resources: resources.map((r) => ({
      id: r.id, name: r.name, type: r.type, provider: r.provider, status: r.status, progress: r.progress,
      remaining_hours: r.estimated_remaining_hours, related_skills: r.related_skills, owned: r.owned, url: r.url,
    })),
    skills: skills.map((s) => ({
      key: s.skill.key, name: s.skill.name, status: s.demonstrated == null ? "Not assessed" : "Assessed",
      self_reported: s.selfReported, demonstrated: s.demonstrated,
      demonstrated_source: s.demonstratedSource, strengths: s.strengths, weaknesses: s.weaknesses, next_topics: s.nextTopics,
    })),
    coding: {
      attempts: trainer.totalAttempts, solved: trainer.solved, solved_independently: trainer.independent,
      recurring_weaknesses: trainer.recurring,
      due_resolves: attempts.filter((a) => a.resolve_status === "pending" && a.next_review_date && a.next_review_date <= today)
        .map((a) => ({ id: a.id, title: a.title, url: a.problem_url })),
    },
    today_plan: {
      checkin: checkins[0] ?? null,
      blocks: blocks.map((b) => ({ id: b.id, start: formatClock(b.start_at, tz), end: formatClock(b.end_at, tz), title: b.title, category: b.category, status: b.status })),
    },
    open_tasks: tasks.filter((t) => t.status === "todo" || t.status === "in_progress").slice(0, 50)
      .map((t) => ({ id: t.id, title: t.title, priority: t.priority, due_date: t.due_date, category: t.category, status: t.status, goal_id: t.goal_id })),
    upcoming_events: events.map((e) => ({ title: e.title, starts_at: e.starts_at, ends_at: e.ends_at, kind: e.kind, source: e.source })),
    last_7_days: {
      study_minutes: sessions.filter((s) => s.kind !== "break").reduce((n, s) => n + s.duration_minutes, 0),
      sessions: sessions.length,
      tasks_completed: recentDone.length,
      aligned_pct: alignment.alignedPct,
      neglected_priority_goals: alignment.neglected.map((g) => g.title),
    },
    streak: st,
  };
}

export type AssistantContext = Awaited<ReturnType<typeof buildAssistantContext>>;

const list = (items: string[]) => (items.length ? items.map((i) => `- ${i}`).join("\n") : "- (none recorded)");

/** Markdown rendering, for pasting into Claude or saving as a file. */
export function contextToMarkdown(c: AssistantContext): string {
  const answers = c.profile.answers as Record<string, unknown>;
  const profileLines = ONBOARDING_SECTIONS.flatMap((sec) =>
    sec.fields
      .filter((f) => answers[f.key] != null && String(answers[f.key]).trim() !== "" && !(Array.isArray(answers[f.key]) && !(answers[f.key] as unknown[]).length))
      .map((f) => `- **${f.label}:** ${Array.isArray(answers[f.key]) ? (answers[f.key] as string[]).join(", ") : String(answers[f.key]).replace(/\n+/g, " ")}`),
  );
  const factLines = FACT_CATEGORIES.map((cat) => {
    const rows = c.profile.facts.filter((f) => f.category === cat);
    if (!rows.length) return null;
    return `### ${FACT_CATEGORY_LABEL[cat]}\n${rows.map((f) => `- [${f.basis}] ${f.content.replace(/\n+/g, " ")}${f.evidence ? ` (evidence: ${f.evidence.replace(/\n+/g, " ")})` : ""}${f.evidence_url ? ` ${f.evidence_url}` : ""} · id ${f.id}`).join("\n")}`;
  }).filter(Boolean);
  const g = (lvl: string) => c.goals.filter((x) => x.level === lvl);
  return `# MentorOS context — ${c.today} (${c.timezone})

> Generated ${c.generated_at} from MentorOS data. Self-reported skill levels and demonstrated (assessed) levels are listed separately, and a skill without a result is "Not assessed", which does not mean weak. Prefer resources the user already owns before suggesting new ones.

## Profile
${profileLines.length ? profileLines.join("\n") : "- Nothing entered yet."}

## What the mentor has learned
[stated] = the user said it. [observed] = shown by evidence.
${factLines.length ? factLines.join("\n\n") : "- Nothing recorded yet."}

## Areas to improve
${list(c.areas_to_improve.map((a) => `[${a.basis}] ${a.title} — ${a.evidence}`))}

## Evidence waiting for a mentor review
${list(c.profile.evidence_awaiting_review.map((e) => `${skillName(e.skill_key!)}: ${e.content} ${e.evidence_url} · id ${e.id}`))}

## Goals
${["long_term", "annual", "quarterly", "monthly", "weekly"].map((lvl) => `### ${lvl.replace("_", "-")}\n${list(g(lvl).map((x) => `[P${x.priority}] ${x.title} — ${x.status}, ${x.progress}%${x.deadline ? `, due ${x.deadline}` : ""}${x.success_criteria ? ` · success: ${x.success_criteria}` : ""}`))}`).join("\n\n")}

## Skills (self-reported vs demonstrated, 0–5)
| Skill | Self | Demonstrated | Weaknesses | Next topics |
|---|---|---|---|---|
${c.skills.map((s) => `| ${s.name} | ${s.self_reported ?? "–"} | ${s.demonstrated ?? "Not assessed"}${s.demonstrated_source ? ` (${s.demonstrated_source})` : ""} | ${s.weaknesses.join(", ") || "–"} | ${s.next_topics.join(", ")} |`).join("\n")}

## Resources I already own
${list(c.resources.filter((r) => r.owned && r.status !== "dropped").map((r) => `${r.name} (${r.type}${r.provider ? `, ${r.provider}` : ""}) — ${r.status}, ${r.progress}%${r.remaining_hours != null ? `, ~${r.remaining_hours}h left` : ""}${r.related_skills.length ? ` · skills: ${r.related_skills.map(skillName).join(", ")}` : ""}`))}

## Coding practice
- Attempts: ${c.coding.attempts}, solved: ${c.coding.solved}, solved independently without hints: ${c.coding.solved_independently}
${list(c.coding.recurring_weaknesses)}
- Re-solves due: ${c.coding.due_resolves.map((d) => d.title).join(", ") || "none"}

## Today
${c.today_plan.checkin ? `- Check-in: energy ${c.today_plan.checkin.energy}/5, available ${c.today_plan.checkin.available_start}–${c.today_plan.checkin.available_end}${c.today_plan.checkin.priorities ? `, priorities: ${c.today_plan.checkin.priorities}` : ""}` : "- No morning check-in yet."}
${list(c.today_plan.blocks.map((b) => `${b.start}–${b.end} ${b.title} (${b.category}, ${b.status})`))}

## Open tasks
${list(c.open_tasks.map((t) => `[P${t.priority}] ${t.title}${t.due_date ? ` (due ${t.due_date})` : ""}`))}

## Last 7 days
- Study time: ${formatMinutes(c.last_7_days.study_minutes)} across ${c.last_7_days.sessions} sessions; ${c.last_7_days.tasks_completed} tasks completed
- Time aligned with P1–P2 goals: ${c.last_7_days.aligned_pct}%
- Priority goals with no activity: ${c.last_7_days.neglected_priority_goals.join(", ") || "none"}
- Streak: ${plural(c.streak.current, "day")} (best ${c.streak.best})
`;
}
