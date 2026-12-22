import "server-only";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { NewRow, Repo } from "../data/repo";
import type { Resource } from "../data/types";
import type { Scope } from "../tokens";
import { loadProfile } from "../auth";
import { improvementAreas } from "../improve";
import { ALL_FIELDS } from "../onboarding";
import { awaitingReview, FACT_CATEGORIES, saveProfileAnswers } from "../profile";
import { findDuplicate } from "../resources/dedupe";
import { periodStats } from "../reviews";
import { SKILL_KEYS } from "../skills/catalog";
import { buildRoadmap, focusItems } from "../skills/roadmap";
import { summarizeSkills } from "../skills/summary";
import { isValidTimeZone, localDate, startOfMonth, startOfWeek, timeToMinutes } from "../time";
import { attemptSchema, saveAttempt } from "../trainer/log";
import { MISTAKE_CATEGORIES } from "../trainer/problems";
import { GOAL_LEVELS, GOAL_STATUSES, optUrl, PROBLEM_SOURCES, RESOURCE_STATUSES, RESOURCE_TYPES } from "../validation";

type Result = { isError?: boolean; content: { type: "text"; text: string }[] };
export interface ToolKit {
  guard: <A>(scope: Scope, fn: (args: A) => Promise<Result>) => (args: A) => Promise<Result>;
  json: (data: unknown) => Result;
  fail: (message: string) => Result;
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const skill = z.enum(SKILL_KEYS as [string, ...string[]]);
const url = z.string().url().max(2000).refine((u) => optUrl.safeParse(u).success, "Must be an http(s) URL");
const pct = z.number().int().min(0).max(100);

// strengths/weaknesses are not profile answers any more: they are facts with a basis.
const ANSWER_FIELDS = ALL_FIELDS.filter((f) => !f.legacy && f.key !== "display_name");

/**
 * Tools that let a conversation keep MentorOS up to date: profile, goals,
 * resources, coding practice, check-ins and reviews. None of them deletes.
 */
export function registerConversationTools(server: McpServer, repo: Repo, { guard, json, fail }: ToolKit) {
  // ---- Reading -------------------------------------------------------------
  server.registerTool("get_areas_to_improve", {
    description: "Areas needing improvement. basis=observed comes from test results, coding mistakes or evidence; basis=stated is only what the user said. Also lists project evidence waiting for your review. Unassessed skills are not weaknesses and are not listed.",
    inputSchema: {},
  }, guard("read", async () => {
    const [assessments, attempts, facts] = await Promise.all([
      repo.list("skill_assessments", { order: [{ column: "assessed_at" }] }),
      repo.list("coding_attempts"),
      repo.list("profile_facts", { eq: { status: "active" } }),
    ]);
    return json({
      areas: improvementAreas(summarizeSkills(assessments), attempts, facts),
      evidence_awaiting_review: awaitingReview(facts).map((f) => ({ id: f.id, skill_key: f.skill_key, content: f.content, evidence_url: f.evidence_url })),
    });
  }));

  server.registerTool("get_roadmap", {
    description: "The engineering roadmap in prerequisite order: level (null = Not assessed), next topics, owned resources and which skills to focus on next.",
    inputSchema: {},
  }, guard("read", async () => {
    const [assessments, goals, resources] = await Promise.all([
      repo.list("skill_assessments", { order: [{ column: "assessed_at" }] }), repo.list("goals"), repo.list("resources"),
    ]);
    const items = buildRoadmap(summarizeSkills(assessments), goals, resources);
    return json({
      focus_next: focusItems(items).map((i) => i.summary.skill.key),
      skills: items.map((i) => ({
        key: i.summary.skill.key, name: i.summary.skill.name, demonstrated: i.summary.demonstrated, self_reported: i.summary.selfReported,
        status: i.summary.demonstrated == null ? "Not assessed" : "Assessed", goal_priority: i.goalPriority,
        prerequisites_met: i.prerequisitesMet, unassessed_prerequisites: i.unassessedPrerequisites, next_topics: i.summary.nextTopics,
        owned_resources: i.ownedResources.map((r) => ({ id: r.id, name: r.name, progress: r.progress })),
      })),
    });
  }));

  // ---- Profile -------------------------------------------------------------
  const factFields = {
    category: z.enum(FACT_CATEGORIES),
    content: z.string().trim().min(1).max(1000).describe("One fact, in plain words"),
    basis: z.enum(["stated", "observed"]).default("stated").describe("stated = the user said it; observed = shown by a test, project or practice"),
    source: z.enum(["conversation", "assessment", "project", "practice"]).default("conversation"),
    skill_key: skill.optional(),
    evidence: z.string().trim().min(1).max(1000).optional().describe("Required for basis=observed: what showed this"),
    evidence_url: url.optional(),
  };
  type Fact = { category: (typeof FACT_CATEGORIES)[number]; content: string; basis: "stated" | "observed"; source: "conversation" | "assessment" | "project" | "practice"; skill_key?: string; evidence?: string; evidence_url?: string };

  server.registerTool("record_profile_facts", {
    description: "Remember lasting things about the user as they come up in conversation. Never record a skill level here, and mark anything the user only told you as basis=stated. basis=observed needs evidence.",
    inputSchema: { facts: z.array(z.object(factFields)).min(1).max(20) },
  }, guard("profile:write", async ({ facts }: { facts: Fact[] }) => {
    const missing = facts.find((f) => f.basis === "observed" && !f.evidence && !f.evidence_url);
    if (missing) return fail(`"${missing.content}" is marked observed but has no evidence. Add evidence, or record it as stated.`);
    const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
    const known = await repo.list("profile_facts", { eq: { status: "active" } });
    const fresh = facts.filter((f, i) =>
      !known.some((k) => k.category === f.category && k.basis === f.basis && same(k.content, f.content)) &&
      facts.findIndex((o) => o.category === f.category && o.basis === f.basis && same(o.content, f.content)) === i);
    const rows = fresh.length ? await repo.insertMany("profile_facts", fresh.map((f) => ({
      category: f.category, content: f.content, basis: f.basis, source: f.source, skill_key: f.skill_key ?? null,
      evidence: f.evidence ?? null, evidence_url: f.evidence_url ?? null,
    }))) : [];
    return json({ recorded: rows, already_known: facts.length - fresh.length });
  }));

  server.registerTool("update_profile_fact", {
    description: "Correct a stated fact, or archive one that is no longer true. Archived facts are kept but no longer used. Observed facts can only be archived.",
    inputSchema: { id: z.string().uuid(), content: z.string().trim().min(1).max(1000).optional(), status: z.enum(["active", "archived"]).optional() },
  }, guard("profile:write", async ({ id, ...patch }: { id: string; content?: string; status?: "active" | "archived" }) => {
    const fact = await repo.get("profile_facts", id);
    if (!fact) return fail("Profile fact not found");
    if (patch.content && fact.basis === "observed") return fail("An observed fact is tied to its evidence. Archive it and record a new one.");
    return json({ updated: await repo.update("profile_facts", id, patch) });
  }));

  server.registerTool("update_profile", {
    description: `Update the user's name, timezone or planning details they told you. Only include what they actually said. answers accepts: ${ANSWER_FIELDS.map((f) =>
      `${f.key}${f.type === "select" ? ` (one of: ${f.options!.join(" | ")})` : f.type === "multiselect" ? ` (any of: ${f.options!.join(" | ")})` : f.type === "time" ? " (HH:MM)" : f.type === "number" ? ` (${f.min}-${f.max})` : ""}`).join(", ")}.`,
    inputSchema: {
      display_name: z.string().trim().min(1).max(100).optional(),
      timezone: z.string().refine(isValidTimeZone, "Use an IANA timezone like Asia/Amman").optional(),
      answers: z.record(z.string(), z.union([z.string(), z.number(), z.array(z.string())])).default({}),
      onboarding_completed: z.literal(true).optional().describe("Set once you know the essentials"),
    },
  }, guard("profile:write", async (a: { display_name?: string; timezone?: string; answers: Record<string, unknown>; onboarding_completed?: true }) => {
    const unknown = Object.keys(a.answers).filter((k) => !ANSWER_FIELDS.some((f) => f.key === k));
    if (unknown.length) return fail(`Unknown answers: ${unknown.join(", ")}. Use record_profile_facts for anything else.`);
    const input = { ...a.answers, ...(a.display_name ? { display_name: a.display_name } : {}) };
    const fields = ALL_FIELDS.filter((f) => f.key in input);
    for (const f of fields.filter((x) => x.type === "multiselect")) {
      const bad = [input[f.key as keyof typeof input]].flat().filter((v) => !f.options!.includes(String(v)));
      if (bad.length) return fail(`${f.key}: unknown option ${bad.join(", ")}. Options: ${f.options!.join(" | ")}`);
    }
    const p = await saveProfileAnswers(repo, fields, input, { timezone: a.timezone, onboarding_completed: a.onboarding_completed });
    return json({ updated: { display_name: p.display_name, timezone: p.timezone, onboarding_completed: p.onboarding_completed, answers: p.answers } });
  }));

  // ---- Goals ---------------------------------------------------------------
  const goalFields = {
    description: z.string().max(5000).optional(), priority: z.number().int().min(1).max(4).optional().describe("1 = highest"),
    deadline: date.nullable().optional(), success_criteria: z.string().max(2000).optional(),
    metric_target: z.number().optional(), metric_current: z.number().optional(), metric_unit: z.string().max(50).optional(),
    related_skills: z.array(skill).max(14).optional(), parent_id: z.string().uuid().optional(),
  };
  type GoalPatch = NewRow<"goals">;

  server.registerTool("add_goal", {
    description: "Add a goal the user has agreed to in conversation. Check list_goals first to avoid duplicates.",
    inputSchema: { title: z.string().trim().min(1).max(200), level: z.enum(GOAL_LEVELS), ...goalFields },
  }, guard("goals:write", async (a: GoalPatch & { title: string }) => {
    if (a.parent_id && !(await repo.get("goals", a.parent_id))) return fail("parent_id not found");
    const open = await repo.list("goals", { eq: { level: a.level! } });
    const dup = open.find((g) => !["completed", "abandoned"].includes(g.status) && g.title.trim().toLowerCase() === a.title.toLowerCase());
    if (dup) return fail(`This goal already exists (id ${dup.id}). Use update_goal.`);
    const goal = await repo.insert("goals", a);
    await repo.insert("goal_progress", { goal_id: goal.id, progress: goal.progress, metric_value: goal.metric_current, status: goal.status, note: "Goal created in conversation" });
    return json({ created: goal });
  }));

  server.registerTool("update_goal", {
    description: "Change a goal or record progress on it. Progress changes are kept in the goal's history. Cannot delete goals.",
    inputSchema: {
      id: z.string().uuid(), title: z.string().trim().min(1).max(200).optional(), level: z.enum(GOAL_LEVELS).optional(), ...goalFields,
      progress: pct.optional(), status: z.enum(GOAL_STATUSES).optional(), note: z.string().max(2000).optional().describe("What changed, for the history"),
    },
  }, guard("goals:write", async ({ id, note, ...patch }: GoalPatch & { id: string; note?: string }) => {
    const before = await repo.get("goals", id);
    if (!before) return fail("Goal not found");
    if (patch.parent_id === id) return fail("A goal cannot be its own parent");
    if (patch.parent_id && !(await repo.get("goals", patch.parent_id))) return fail("parent_id not found");
    if (patch.progress === 100 && !patch.status && before.status !== "abandoned") patch.status = "completed";
    const after = await repo.update("goals", id, patch);
    if (note || before.progress !== after.progress || before.status !== after.status || before.metric_current !== after.metric_current) {
      await repo.insert("goal_progress", { goal_id: id, progress: after.progress, metric_value: after.metric_current, status: after.status, note: note ?? "Updated in conversation" });
    }
    return json({ updated: after });
  }));

  // ---- Resources -----------------------------------------------------------
  const resourceFields = {
    url: url.optional().describe("Only if the user gave it or you verified it. Never guess."),
    provider: z.string().max(100).optional(), category: z.string().max(100).optional(),
    related_skills: z.array(skill).max(14).optional(), progress: pct.optional(),
    estimated_remaining_hours: z.number().min(0).max(10000).optional(), status: z.enum(RESOURCE_STATUSES).optional(),
    owned: z.boolean().optional().describe("false = only recommended or wished for"), notes: z.string().max(5000).optional(),
  };
  /** Keeps progress and status consistent when only one of them was given. */
  const settle = (r: NewRow<"resources">): NewRow<"resources"> => {
    if (r.status === "completed") return { ...r, progress: 100 };
    if (r.status) return r;
    if (r.progress === 100) return { ...r, status: "completed" };
    return r.progress ? { ...r, status: "in_progress" } : r;
  };

  server.registerTool("add_resources", {
    description: "Add learning resources the user told you they have. Ones already in the library (same name or URL) are skipped and returned with their id.",
    inputSchema: { resources: z.array(z.object({ name: z.string().trim().min(1).max(300), type: z.enum(RESOURCE_TYPES).default("other"), ...resourceFields })).min(1).max(100) },
  }, guard("resources:write", async ({ resources }: { resources: (NewRow<"resources"> & { name: string })[] }) => {
    const known: Pick<Resource, "id" | "name" | "url">[] = await repo.list("resources");
    const fresh: NewRow<"resources">[] = [];
    const skipped: { name: string; existing_id: string | null }[] = [];
    for (const r of resources) {
      const dup = findDuplicate(known, r);
      if (dup) skipped.push({ name: r.name, existing_id: dup.id || null });
      else {
        fresh.push(settle(r));
        known.push({ id: "", name: r.name, url: r.url ?? null });
      }
    }
    const added = fresh.length ? await repo.insertMany("resources", fresh) : [];
    return json({ added: added.map((r) => ({ id: r.id, name: r.name, status: r.status, progress: r.progress })), already_in_library: skipped });
  }));

  server.registerTool("update_resource", {
    description: "Update progress, status, notes or details of a resource. Cannot delete resources.",
    inputSchema: { id: z.string().uuid(), name: z.string().trim().min(1).max(300).optional(), type: z.enum(RESOURCE_TYPES).optional(), ...resourceFields },
  }, guard("resources:write", async ({ id, ...patch }: NewRow<"resources"> & { id: string }) => {
    if (!(await repo.get("resources", id))) return fail("Resource not found");
    return json({ updated: await repo.update("resources", id, settle(patch)) });
  }));

  // ---- Practice ------------------------------------------------------------
  server.registerTool("log_coding_attempt", {
    description: "Log a coding problem the user worked on, from what they told you. Give the real title, or a Codeforces URL to have it verified. Never invent titles or URLs.",
    inputSchema: {
      title: z.string().trim().min(1).max(300).optional(), problem_url: url.optional(), source: z.enum(PROBLEM_SOURCES).optional(),
      solved: z.boolean(), solved_independently: z.boolean().describe("Solved without help or an editorial"), hints_used: z.number().int().min(0).max(100).default(0),
      difficulty: z.string().max(50).optional(), topics: z.array(z.string().max(100)).max(20).default([]),
      time_spent_minutes: z.number().int().min(0).max(1440).optional(), language: z.string().max(50).optional(),
      mistakes: z.string().max(5000).optional(), mistake_categories: z.array(z.enum(MISTAKE_CATEGORIES)).default([]), learned: z.string().max(5000).optional(),
    },
  }, guard("practice:write", async (a: Record<string, unknown>) => {
    const { attempt, message } = await saveAttempt(repo, (await loadProfile(repo)).timezone, attemptSchema.parse({ ...a, verify: true }));
    return json({ message, attempt: { id: attempt.id, title: attempt.title, verified: attempt.verified, resolve_status: attempt.resolve_status, next_review_date: attempt.next_review_date } });
  }));

  // ---- Check-ins and reviews ----------------------------------------------
  server.registerTool("record_checkin", {
    description: "Save the user's check-in for a day (default today): energy and the hours they have. The planner schedules around it.",
    inputSchema: {
      date: date.optional(), energy: z.number().int().min(1).max(5), available_start: hm, available_end: hm,
      priorities: z.string().max(5000).optional(), new_commitments: z.string().max(5000).optional(), notes: z.string().max(5000).optional(),
    },
  }, guard("checkins:write", async (a: { date?: string; energy: number; available_start: string; available_end: string; priorities?: string; new_commitments?: string; notes?: string }) => {
    if (a.available_end <= a.available_start) return fail("available_end must be after available_start");
    const day = a.date ?? localDate(new Date(), (await loadProfile(repo)).timezone);
    const hours = Math.round(((timeToMinutes(a.available_end) - timeToMinutes(a.available_start)) / 60) * 10) / 10;
    return json({ saved: await repo.upsert("checkins", { ...a, date: day, available_hours: hours }, ["user_id", "date"]) });
  }));

  server.registerTool("record_review", {
    description: "Save a daily, weekly or monthly review in the user's own words. Text they already wrote is only changed with replace=true, which needs their agreement.",
    inputSchema: {
      period: z.enum(["daily", "weekly", "monthly"]).default("daily"), date: date.optional().describe("Any day in the period; default today"),
      rating: z.number().int().min(1).max(5).optional().describe("Only if the user gave one"), wins: z.string().max(5000).optional(),
      challenges: z.string().max(5000).optional(), lessons: z.string().max(5000).optional(), next_focus: z.string().max(5000).optional(),
      replace: z.boolean().default(false),
    },
  }, guard("checkins:write", async ({ period, date: d, replace, ...fields }: { period: "daily" | "weekly" | "monthly"; date?: string; replace: boolean; rating?: number; wins?: string; challenges?: string; lessons?: string; next_focus?: string }) => {
    const day = d ?? localDate(new Date(), (await loadProfile(repo)).timezone);
    const start = period === "daily" ? day : period === "weekly" ? startOfWeek(day) : startOfMonth(day);
    const [existing] = await repo.list("reviews", { eq: { period, period_start: start }, limit: 1 });
    const clash = existing && !replace && (Object.keys(fields) as (keyof typeof fields)[]).filter((k) => fields[k] != null && existing[k] != null && existing[k] !== fields[k]);
    if (clash && clash.length) return fail(`A review for ${start} already has: ${clash.map((k) => `${k} = "${existing[k]}"`).join("; ")}. Ask the user, then send the full text with replace=true.`);
    const stats = await periodStats(repo, period, start);
    return json({ saved: await repo.upsert("reviews", { ...fields, period, period_start: start, stats: stats as unknown as Record<string, unknown> }, ["user_id", "period", "period_start"]) });
  }));

}
