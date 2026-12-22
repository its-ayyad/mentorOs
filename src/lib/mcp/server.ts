import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Repo } from "../data/repo";
import type { Scope } from "../tokens";
import { buildAssistantContext, contextToMarkdown } from "../context";
import { loadProfile } from "../auth";
import { summarizeSkills } from "../skills/summary";
import { LEVELS, SKILL_KEYS, skillByKey } from "../skills/catalog";
import { addDays, formatClock, localDate, zonedToUtc } from "../time";
import { MENTOR_INSTRUCTIONS } from "../mentor";
import { registerConversationTools } from "./conversation-tools";
import { BLOCK_CATEGORIES, GOAL_LEVELS, GOAL_STATUSES, SESSION_KINDS, TASK_CATEGORIES, TASK_STATUSES } from "../validation";

const json = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });
const fail = (message: string) => ({ isError: true, content: [{ type: "text" as const, text: message }] });
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/**
 * MentorOS MCP server, bound to one user's repository and the scopes of the
 * token that authenticated the request. Read tools need "read"; each write
 * tool needs its own scope. Nothing here can delete data, send email or touch
 * Google Calendar.
 */
export function createMentorMcpServer(repo: Repo, scopes: Scope[]): McpServer {
  const server = new McpServer({ name: "mentoros", version: "1.1.0" }, { instructions: MENTOR_INSTRUCTIONS });
  const has = (s: Scope) => scopes.includes(s);
  const guard = <A,>(scope: Scope, fn: (args: A) => Promise<ReturnType<typeof json>>) => async (args: A) => {
    if (!has(scope)) return fail(`This token lacks the "${scope}" scope. Create a token with it in MentorOS → Settings → Claude connector.`);
    try {
      return await fn(args);
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Unexpected error");
    }
  };
  const tz = async () => (await loadProfile(repo)).timezone;

  server.registerTool("get_assistant_context", {
    description: "Full MentorOS context summary: profile and what you learned about the user, goals, owned resources, skills (self-reported vs demonstrated; no result = Not assessed), areas to improve, today's plan, open tasks and last-7-day progress. Call this first.",
    inputSchema: { format: z.enum(["markdown", "json"]).default("markdown") },
  }, guard("read", async ({ format }: { format: "markdown" | "json" }) => {
    const ctx = await buildAssistantContext(repo);
    return format === "json" ? json(ctx) : { content: [{ type: "text" as const, text: contextToMarkdown(ctx) }] };
  }));

  server.registerTool("get_profile", {
    description: "What MentorOS knows about the user: profile answers plus facts recorded over time, each marked stated (self-reported) or observed (with evidence).",
    inputSchema: {},
  }, guard("read", async () => {
    const p = await loadProfile(repo);
    const facts = await repo.list("profile_facts", { eq: { status: "active" }, order: [{ column: "created_at" }] });
    return json({ display_name: p.display_name, timezone: p.timezone, onboarding_completed: p.onboarding_completed, answers: p.answers, facts });
  }));

  server.registerTool("list_goals", {
    description: "List goals with priority (1 = highest), deadline, success criteria, status and progress.",
    inputSchema: { level: z.enum(GOAL_LEVELS).optional(), status: z.enum(GOAL_STATUSES).optional() },
  }, guard("read", async ({ level, status }: { level?: string; status?: string }) => {
    const eq: Record<string, string> = {};
    if (level) eq.level = level;
    if (status) eq.status = status;
    return json(await repo.list("goals", { eq, order: [{ column: "priority" }, { column: "deadline" }] }));
  }));

  server.registerTool("list_resources", {
    description: "The user's learning resource inventory (courses, books, docs, repos). Recommend these before suggesting new resources.",
    inputSchema: { skill: z.enum(SKILL_KEYS as [string, ...string[]]).optional(), status: z.string().optional() },
  }, guard("read", async ({ skill, status }: { skill?: string; status?: string }) => {
    let rows = await repo.list("resources", { eq: status ? { status } : {}, order: [{ column: "name" }] });
    if (skill) rows = rows.filter((r) => r.related_skills.includes(skill));
    return json(rows);
  }));

  server.registerTool("get_skill_assessments", {
    description: "Per-skill summary distinguishing self-reported level from demonstrated level (quiz, practical evidence, mentor), with strengths, weaknesses and next topics.",
    inputSchema: { skill: z.enum(SKILL_KEYS as [string, ...string[]]).optional() },
  }, guard("read", async ({ skill }: { skill?: string }) => {
    const rows = await repo.list("skill_assessments", { order: [{ column: "assessed_at" }] });
    const summary = summarizeSkills(rows).filter((s) => !skill || s.skill.key === skill);
    return json(summary.map((s) => ({
      key: s.skill.key, name: s.skill.name, status: s.demonstrated == null ? "Not assessed" : "Assessed", self_reported: s.selfReported, demonstrated: s.demonstrated,
      demonstrated_source: s.demonstratedSource, strengths: s.strengths, weaknesses: s.weaknesses,
      next_topics: s.nextTopics, history: s.history.map((h) => ({ source: h.source, level: h.level, score: h.score, max_score: h.max_score, assessed_at: h.assessed_at })),
    })));
  }));

  server.registerTool("get_daily_plan", {
    description: "The schedule blocks, morning check-in and calendar events for a date (default: today in the user's timezone).",
    inputSchema: { date: date.optional() },
  }, guard("read", async ({ date: d }: { date?: string }) => {
    const zone = await tz();
    const day = d ?? localDate(new Date(), zone);
    const [blocks, checkin, events, proposals] = await Promise.all([
      repo.list("plan_blocks", { eq: { date: day }, order: [{ column: "start_at" }] }),
      repo.list("checkins", { eq: { date: day }, limit: 1 }),
      repo.list("calendar_events", {
        gte: { ends_at: zonedToUtc(day, "00:00", zone).toISOString() },
        lt: { starts_at: zonedToUtc(addDays(day, 1), "00:00", zone).toISOString() },
        order: [{ column: "starts_at" }],
      }),
      repo.list("schedule_proposals", { eq: { date: day, status: "pending" } }),
    ]);
    return json({
      date: day, timezone: zone, checkin: checkin[0] ?? null,
      blocks: blocks.map((b) => ({ id: b.id, start: formatClock(b.start_at, zone), end: formatClock(b.end_at, zone), title: b.title, category: b.category, status: b.status, fixed: b.fixed })),
      calendar_events: events.map((e) => ({ title: e.title, start: formatClock(e.starts_at, zone), end: formatClock(e.ends_at, zone), kind: e.kind })),
      pending_proposals: proposals.length,
    });
  }));

  server.registerTool("list_tasks", {
    description: "List tasks, optionally filtered by status or due date.",
    inputSchema: { status: z.enum(TASK_STATUSES).optional(), due_on_or_before: date.optional() },
  }, guard("read", async ({ status, due_on_or_before }: { status?: string; due_on_or_before?: string }) =>
    json(await repo.list("tasks", {
      eq: status ? { status } : {}, lte: due_on_or_before ? { due_date: due_on_or_before } : {},
      order: [{ column: "priority" }, { column: "due_date" }], limit: 200,
    }))));

  server.registerTool("add_task", {
    description: "Add a task to MentorOS.",
    inputSchema: {
      title: z.string().min(1).max(300), notes: z.string().max(5000).optional(), priority: z.number().int().min(1).max(4).default(2),
      due_date: date.optional(), estimated_minutes: z.number().int().min(5).max(720).optional(),
      category: z.enum(TASK_CATEGORIES).default("study"), goal_id: z.string().uuid().optional(),
    },
  }, guard("tasks:write", async (a: { title: string; notes?: string; priority: number; due_date?: string; estimated_minutes?: number; category: string; goal_id?: string }) => {
    if (a.goal_id && !(await repo.get("goals", a.goal_id))) return fail("goal_id not found");
    const row = await repo.insert("tasks", {
      title: a.title, notes: a.notes ?? null, priority: a.priority, due_date: a.due_date ?? null,
      estimated_minutes: a.estimated_minutes ?? null, category: a.category as never, goal_id: a.goal_id ?? null, source: "claude",
    });
    return json({ created: row });
  }));

  server.registerTool("update_task", {
    description: "Update a task's status, title, priority, due date or notes. Cannot delete tasks.",
    inputSchema: {
      id: z.string().uuid(), status: z.enum(TASK_STATUSES).optional(), title: z.string().min(1).max(300).optional(),
      priority: z.number().int().min(1).max(4).optional(), due_date: date.nullable().optional(), notes: z.string().max(5000).optional(),
    },
  }, guard("tasks:write", async ({ id, ...patch }: { id: string; status?: string; title?: string; priority?: number; due_date?: string | null; notes?: string }) => {
    const existing = await repo.get("tasks", id);
    if (!existing) return fail("Task not found");
    const completed_at = patch.status === "done" ? existing.completed_at ?? new Date().toISOString() : patch.status ? null : undefined;
    return json({ updated: await repo.update("tasks", id, { ...(patch as object), completed_at }) });
  }));

  server.registerTool("record_learning_session", {
    description: "Record a completed study/practice session in the activity log.",
    inputSchema: {
      duration_minutes: z.number().int().min(1).max(1440), kind: z.enum(SESSION_KINDS).default("study"),
      title: z.string().max(200).optional(), skill_key: z.enum(SKILL_KEYS as [string, ...string[]]).optional(),
      resource_id: z.string().uuid().optional(), goal_id: z.string().uuid().optional(),
      started_at: z.string().datetime({ offset: true }).optional(), productivity: z.number().int().min(1).max(5).optional(),
      notes: z.string().max(5000).optional(),
    },
  }, guard("sessions:write", async (a: { duration_minutes: number; kind: string; title?: string; skill_key?: string; resource_id?: string; goal_id?: string; started_at?: string; productivity?: number; notes?: string }) => {
    if (a.resource_id && !(await repo.get("resources", a.resource_id))) return fail("resource_id not found");
    if (a.goal_id && !(await repo.get("goals", a.goal_id))) return fail("goal_id not found");
    const started = a.started_at ? new Date(a.started_at) : new Date(Date.now() - a.duration_minutes * 60000);
    const row = await repo.insert("learning_sessions", {
      duration_minutes: a.duration_minutes, kind: a.kind as never, title: a.title ?? null, skill_key: a.skill_key ?? null,
      resource_id: a.resource_id ?? null, goal_id: a.goal_id ?? null, started_at: started.toISOString(),
      productivity: a.productivity ?? null, notes: a.notes ?? null, source: "claude",
    });
    return json({ recorded: row });
  }));

  server.registerTool("propose_schedule_change", {
    description: "Propose a new set of time blocks for a day. Nothing changes until the user approves the proposal in MentorOS.",
    inputSchema: {
      date: date, summary: z.string().min(1).max(1000),
      blocks: z.array(z.object({ title: z.string().min(1).max(200), start: hm, end: hm, category: z.enum(BLOCK_CATEGORIES), notes: z.string().max(500).optional() })).min(1).max(40),
    },
  }, guard("proposals:write", async (a: { date: string; summary: string; blocks: { title: string; start: string; end: string; category: string; notes?: string }[] }) => {
    for (const b of a.blocks) if (b.end <= b.start) return fail(`Block "${b.title}" ends before it starts`);
    const row = await repo.insert("schedule_proposals", { date: a.date, summary: a.summary, blocks: a.blocks as never, status: "pending", source: "claude" });
    return json({ proposal_id: row.id, status: "pending", note: "The user must approve this in MentorOS → Daily Planner." });
  }));

  server.registerTool("import_calendar_events", {
    description: "Mirror events (e.g. read from Google Calendar via Claude's connector) into MentorOS so the planner can schedule around them. Upserts by external_id. Never modifies Google Calendar.",
    inputSchema: {
      events: z.array(z.object({
        external_id: z.string().min(1).max(500), title: z.string().min(1).max(300),
        starts_at: z.string().datetime({ offset: true }), ends_at: z.string().datetime({ offset: true }),
        location: z.string().max(200).optional(), kind: z.enum(["class", "appointment", "event", "commitment"]).default("event"),
      })).min(1).max(200),
    },
  }, guard("calendar:write", async ({ events }: { events: { external_id: string; title: string; starts_at: string; ends_at: string; location?: string; kind: string }[] }) => {
    let n = 0;
    for (const e of events) {
      if (new Date(e.ends_at) <= new Date(e.starts_at)) continue;
      await repo.upsert("calendar_events", {
        external_id: e.external_id, source: "claude_connector", title: e.title,
        starts_at: new Date(e.starts_at).toISOString(), ends_at: new Date(e.ends_at).toISOString(),
        location: e.location ?? null, kind: e.kind as never,
      }, ["user_id", "source", "external_id"]);
      n++;
    }
    return json({ imported: n, skipped: events.length - n });
  }));

  server.registerTool("record_mentor_assessment", {
    description: `Record the result of a skill test you actually carried out, or of real work you reviewed. Never use it for what the user says about themselves. notes must say what was tested and how it went. Levels: ${LEVELS.map((l) => `${l.value} ${l.label}: ${l.description}`).join(" ")} Above 3 needs practical work. Stored with source = claude_mentor, separate from self-reports.`,
    inputSchema: {
      skill_key: z.enum(SKILL_KEYS as [string, ...string[]]), level: z.number().min(0).max(5),
      strengths: z.array(z.string().max(200)).max(20).default([]), weaknesses: z.array(z.string().max(200)).max(20).default([]),
      notes: z.string().max(5000).optional().describe("What was tested and how it went"),
      method: z.enum(["interview", "coding_task", "project_review"]).optional(),
      score: z.number().int().min(0).max(1000).optional().describe("Correct answers, if you counted them"),
      max_score: z.number().int().min(1).max(1000).optional(),
      evidence_url: z.string().url().max(2000).refine((u) => /^https?:\/\//i.test(u), "Must be an http(s) URL").optional(),
      evidence_id: z.string().uuid().optional().describe("The project evidence you reviewed (from evidence_awaiting_review)"),
    },
  }, guard("assessments:write", async (a: { skill_key: string; level: number; strengths: string[]; weaknesses: string[]; notes?: string; method?: string; score?: number; max_score?: number; evidence_url?: string; evidence_id?: string }) => {
    if (!skillByKey(a.skill_key)) return fail("Unknown skill");
    if (!a.notes?.trim()) return fail("Add notes saying what you tested and how it went. MentorOS doesn't store levels without a basis.");
    if ((a.score == null) !== (a.max_score == null) || (a.score != null && a.score > a.max_score!)) return fail("score and max_score go together, and score cannot exceed max_score");
    const evidence = a.evidence_id ? await repo.get("profile_facts", a.evidence_id) : null;
    if (a.evidence_id && !evidence) return fail("evidence_id not found");
    if (evidence && evidence.skill_key !== a.skill_key) return fail("That evidence was submitted for a different skill");
    const row = await repo.insert("skill_assessments", {
      skill_key: a.skill_key, source: "claude_mentor", level: Math.round(a.level * 10) / 10,
      strengths: a.strengths, weaknesses: a.weaknesses, notes: a.notes, score: a.score ?? null, max_score: a.max_score ?? null,
      evidence_url: a.evidence_url ?? evidence?.evidence_url ?? null, details: a.method ? { method: a.method } : {},
    });
    if (evidence) await repo.update("profile_facts", evidence.id, { reviewed_at: new Date().toISOString() });
    return json({ recorded: row });
  }));

  registerConversationTools(server, repo, { guard, json, fail });

  return server;
}
