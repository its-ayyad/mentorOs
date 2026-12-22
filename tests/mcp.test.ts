// Exercises the MentorOS MCP server end-to-end with the official MCP client
// over an in-memory transport, backed by a throwaway demo-mode JSON store.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

const dir = mkdtempSync(join(tmpdir(), "mentoros-test-"));
process.env.MENTOROS_DEMO_FILE = join(dir, "store.json");

const { localRepo } = await import("@/lib/data/local");
const { createMentorMcpServer } = await import("@/lib/mcp/server");
const { generateToken, hashToken } = await import("@/lib/tokens");
import type { Scope } from "@/lib/tokens";

const repo = localRepo("00000000-0000-4000-8000-0000000000aa");
const other = localRepo("00000000-0000-4000-8000-0000000000bb");

async function connect(scopes: Scope[]) {
  const server = createMentorMcpServer(repo, scopes);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(b);
  return client;
}

type ToolResult = { isError?: boolean; content: { type: string; text: string }[] };
const text = (r: unknown) => (r as ToolResult).content[0].text;

beforeAll(async () => {
  await repo.insert("goals", { title: "Become a backend engineer", level: "annual", priority: 1, related_skills: ["backend"] });
  await other.insert("goals", { title: "Someone else's secret goal", level: "annual" });
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("local repository", () => {
  it("scopes every query to its user", async () => {
    expect((await repo.list("goals")).map((g) => g.title)).toEqual(["Become a backend engineer"]);
    const theirs = (await other.list("goals"))[0];
    expect(await repo.get("goals", theirs.id)).toBeNull();
    await expect(repo.update("goals", theirs.id, { title: "x" })).rejects.toThrow();
    await repo.remove("goals", theirs.id); // no-op for a foreign row
    expect(await other.get("goals", theirs.id)).not.toBeNull();
  });
  it("applies schema defaults and unique constraints", async () => {
    const t = await repo.insert("tasks", { title: "default check" });
    expect(t).toMatchObject({ status: "todo", priority: 2, category: "study", source: "app" });
    await repo.insert("checkins", { date: "2026-12-21", energy: 3, available_start: "09:00", available_end: "17:00" });
    await expect(repo.insert("checkins", { date: "2026-12-21", energy: 4, available_start: "09:00", available_end: "17:00" })).rejects.toThrow(/duplicate/);
  });
});

describe("tokens", () => {
  it("generates high-entropy tokens and stores only a hash", () => {
    const a = generateToken();
    const b = generateToken();
    expect(a.token).toMatch(/^mos_[A-Za-z0-9_-]{43}$/);
    expect(a.token).not.toBe(b.token);
    expect(a.hash).toBe(hashToken(a.token));
    expect(a.hash).not.toContain(a.token);
  });
});

describe("MCP server", () => {
  it("lists the narrowly scoped tools", async () => {
    const c = await connect(["read"]);
    const names = (await c.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "add_goal", "add_resources", "add_task", "get_areas_to_improve", "get_assistant_context", "get_daily_plan", "get_profile", "get_roadmap",
      "get_skill_assessments", "import_calendar_events", "list_goals", "list_resources", "list_tasks", "log_coding_attempt", "propose_schedule_change",
      "record_checkin", "record_learning_session", "record_mentor_assessment", "record_profile_facts", "record_review",
      "update_goal", "update_profile", "update_profile_fact", "update_resource", "update_task",
    ]);
    expect(names.some((n) => /delete|email|send/.test(n))).toBe(false);
  });

  it("reads only the token owner's data", async () => {
    const c = await connect(["read"]);
    const goals = JSON.parse(text(await c.callTool({ name: "list_goals", arguments: {} })));
    expect(goals.map((g: { title: string }) => g.title)).toEqual(["Become a backend engineer"]);
    const ctx = text(await c.callTool({ name: "get_assistant_context", arguments: {} }));
    expect(ctx).toContain("Become a backend engineer");
    expect(ctx).not.toContain("secret");
  });

  it("refuses writes without the matching scope", async () => {
    const c = await connect(["read"]);
    const r = (await c.callTool({ name: "add_task", arguments: { title: "nope" } })) as ToolResult;
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toContain("tasks:write");
  });

  it("adds and updates tasks with tasks:write", async () => {
    const c = await connect(["read", "tasks:write"]);
    const created = JSON.parse(text(await c.callTool({ name: "add_task", arguments: { title: "Read chapter 3", priority: 1, category: "study" } }))).created;
    expect(created.source).toBe("claude");
    const updated = JSON.parse(text(await c.callTool({ name: "update_task", arguments: { id: created.id, status: "done" } }))).updated;
    expect(updated.status).toBe("done");
    expect(updated.completed_at).toBeTruthy();
  });

  it("records sessions, proposals and calendar mirrors", async () => {
    const c = await connect(["read", "sessions:write", "proposals:write", "calendar:write"]);
    const s = JSON.parse(text(await c.callTool({ name: "record_learning_session", arguments: { duration_minutes: 45, skill_key: "dsa", title: "Heaps" } }))).recorded;
    expect(s).toMatchObject({ duration_minutes: 45, source: "claude" });
    const p = JSON.parse(text(await c.callTool({
      name: "propose_schedule_change",
      arguments: { date: "2026-12-22", summary: "Shift study earlier", blocks: [{ title: "DSA", start: "09:00", end: "10:00", category: "study" }] },
    })));
    expect(p.status).toBe("pending");
    expect((await repo.list("plan_blocks", { eq: { date: "2026-12-22" } })).length).toBe(0); // nothing applied
    const ev = { external_id: "g-1", title: "Lecture", starts_at: "2026-12-22T07:00:00Z", ends_at: "2026-12-22T08:30:00Z", kind: "class" };
    await c.callTool({ name: "import_calendar_events", arguments: { events: [ev] } });
    await c.callTool({ name: "import_calendar_events", arguments: { events: [{ ...ev, title: "Lecture (moved)" }] } });
    const events = await repo.list("calendar_events", { eq: { source: "claude_connector" } });
    expect(events.map((e) => e.title)).toEqual(["Lecture (moved)"]); // upserted, not duplicated
  });

  it("validates tool input", async () => {
    const c = await connect(["read", "proposals:write"]);
    const r = (await c.callTool({
      name: "propose_schedule_change",
      arguments: { date: "2026-12-22", summary: "bad", blocks: [{ title: "x", start: "10:00", end: "09:00", category: "study" }] },
    })) as ToolResult;
    expect(r.isError).toBe(true);
  });
});

describe("conversation tools", () => {
  const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => (await c.callTool({ name, arguments: args })) as ToolResult;
  const data = (r: ToolResult) => JSON.parse(r.content[0].text);

  it("tells Claude how to behave as the mentor", async () => {
    const c = await connect(["read"]);
    expect(c.getInstructions()).toContain("Never ask the user to rate their skills");
  });

  it("needs its own scope for every kind of write", async () => {
    const c = await connect(["read", "tasks:write", "sessions:write", "assessments:write"]);
    const calls: [string, Record<string, unknown>, string][] = [
      ["record_profile_facts", { facts: [{ category: "background", content: "x" }] }, "profile:write"],
      ["update_profile", { display_name: "x" }, "profile:write"],
      ["add_goal", { title: "x", level: "annual" }, "goals:write"],
      ["add_resources", { resources: [{ name: "x" }] }, "resources:write"],
      ["log_coding_attempt", { title: "x", solved: true, solved_independently: true }, "practice:write"],
      ["record_checkin", { energy: 3, available_start: "09:00", available_end: "12:00" }, "checkins:write"],
    ];
    for (const [name, args, scope] of calls) {
      const r = await call(c, name, args);
      expect(r.isError, name).toBe(true);
      expect(r.content[0].text).toContain(scope);
    }
    expect(await repo.list("profile_facts")).toEqual([]);
  });

  it("builds the profile from stated and observed facts without inventing levels", async () => {
    const c = await connect(["read", "profile:write"]);
    const unproven = await call(c, "record_profile_facts", { facts: [{ category: "strength", content: "Good at graphs", basis: "observed" }] });
    expect(unproven.isError).toBe(true);
    const said = { category: "skill", content: "Has used C++ for two years", skill_key: "cpp" };
    expect(data(await call(c, "record_profile_facts", { facts: [said, said] })).recorded).toHaveLength(1);
    expect(data(await call(c, "record_profile_facts", { facts: [said] }))).toMatchObject({ recorded: [], already_known: 1 });

    const cpp = data(await call(c, "get_skill_assessments", { skill: "cpp" }))[0];
    expect(cpp).toMatchObject({ status: "Not assessed", demonstrated: null, self_reported: null });
    const ctx = text(await call(c, "get_assistant_context"));
    expect(ctx).toContain("[stated] Has used C++ for two years");
    expect(ctx).toContain("| C++ | – | Not assessed |");

    const fact = (await repo.list("profile_facts"))[0];
    expect(data(await call(c, "update_profile_fact", { id: fact.id, status: "archived" })).updated.status).toBe("archived");
    expect(text(await call(c, "get_assistant_context"))).not.toContain("Has used C++ for two years");
  });

  it("updates planning details and rejects unknown or self-rating answers", async () => {
    const c = await connect(["read", "profile:write"]);
    const ok = data(await call(c, "update_profile", { display_name: "Test User", answers: { weekday_hours: 3, day_start: "08:00", day_end: "20:00" } }));
    expect(ok.updated).toMatchObject({ display_name: "Test User", answers: { weekday_hours: 3 } });
    await call(c, "update_profile", { answers: { main_goal: "Backend job" } });
    const p = (await repo.list("profiles"))[0];
    expect(p.answers).toMatchObject({ weekday_hours: 3, main_goal: "Backend job" }); // merged, not replaced
    expect(p.planner_prefs.day_start).toBe("08:00");
    expect(p.display_name).toBe("Test User");
    expect((await call(c, "update_profile", { answers: { weaknesses: "graphs" } })).isError).toBe(true);
    expect((await call(c, "update_profile", { answers: { weekday_hours: 40 } })).isError).toBe(true);
    expect((await call(c, "update_profile", { answers: { learning_methods: ["Osmosis"] } })).isError).toBe(true);
  });

  it("records an assessment only with a basis, and closes the evidence it reviewed", async () => {
    const c = await connect(["read", "assessments:write"]);
    expect((await call(c, "record_mentor_assessment", { skill_key: "testing", level: 3 })).isError).toBe(true);
    const proof = await repo.insert("profile_facts", { category: "project", content: "Test suite for a parser", skill_key: "testing", evidence_url: "https://example.com/repo", source: "app" });
    expect(data(await call(c, "get_areas_to_improve")).evidence_awaiting_review.map((e: { id: string }) => e.id)).toEqual([proof.id]);
    const r = data(await call(c, "record_mentor_assessment", {
      skill_key: "testing", level: 2.5, weaknesses: ["Mocking"], notes: "Reviewed the suite together.", method: "project_review", evidence_id: proof.id,
    })).recorded;
    expect(r).toMatchObject({ source: "claude_mentor", level: 2.5, evidence_url: "https://example.com/repo", details: { method: "project_review" } });
    const after = data(await call(c, "get_areas_to_improve"));
    expect(after.evidence_awaiting_review).toEqual([]);
    expect(after.areas[0]).toMatchObject({ title: "Mocking", basis: "observed", skillKey: "testing" });
  });

  it("adds goals and keeps their progress history", async () => {
    const c = await connect(["read", "goals:write"]);
    const g = data(await call(c, "add_goal", { title: "Ship a REST API", level: "quarterly", priority: 1, related_skills: ["apis"] })).created;
    expect((await call(c, "add_goal", { title: "ship a rest api", level: "quarterly" })).isError).toBe(true);
    const done = data(await call(c, "update_goal", { id: g.id, progress: 100, note: "Deployed" })).updated;
    expect(done.status).toBe("completed");
    const history = await repo.list("goal_progress", { eq: { goal_id: g.id }, order: [{ column: "recorded_at" }] });
    expect(history.map((h) => h.progress).sort()).toEqual([0, 100]);
    const foreign = (await other.list("goals"))[0];
    expect((await call(c, "update_goal", { id: foreign.id, title: "mine now" })).isError).toBe(true);
  });

  it("fills the library without duplicates", async () => {
    const c = await connect(["read", "resources:write"]);
    const first = data(await call(c, "add_resources", { resources: [
      { name: "Clean Code", type: "book", progress: 40 }, { name: "CS50", type: "online", url: "https://cs50.harvard.edu/x/" }, { name: "clean code" },
    ] }));
    expect(first.added).toMatchObject([{ name: "Clean Code", status: "in_progress" }, { name: "CS50", status: "not_started" }]);
    expect(first.already_in_library).toHaveLength(1);
    const again = data(await call(c, "add_resources", { resources: [{ name: "Harvard CS50x", url: "http://www.cs50.harvard.edu/x" }] }));
    expect(again.already_in_library[0].existing_id).toBe(first.added[1].id);
    const upd = data(await call(c, "update_resource", { id: first.added[0].id, status: "completed" })).updated;
    expect(upd).toMatchObject({ progress: 100, status: "completed", type: "book" });
    expect((await call(c, "add_resources", { resources: [{ name: "bad", url: "javascript:alert(1)" }] })).isError).toBe(true);
  });

  it("logs practice, check-ins and reviews without overwriting the user's words", async () => {
    const c = await connect(["read", "practice:write", "checkins:write"]);
    const a = data(await call(c, "log_coding_attempt", { title: "Two Sum", solved: true, solved_independently: false, mistake_categories: ["off-by-one"] }));
    expect(a.attempt).toMatchObject({ title: "Two Sum", verified: false, resolve_status: "pending" });
    expect((await call(c, "log_coding_attempt", { solved: true, solved_independently: true })).isError).toBe(true); // no title is ever guessed
    const ci = data(await call(c, "record_checkin", { date: "2026-12-23", energy: 4, available_start: "09:00", available_end: "13:30" }));
    expect(ci.saved.available_hours).toBe(4.5);
    await call(c, "record_review", { date: "2026-12-23", wins: "Finished chapter 3" });
    expect((await call(c, "record_review", { date: "2026-12-23", wins: "Something else" })).isError).toBe(true);
    await call(c, "record_review", { date: "2026-12-23", lessons: "Start earlier" });
    expect((await repo.list("reviews", { eq: { period_start: "2026-12-23" } }))[0]).toMatchObject({ wins: "Finished chapter 3", lessons: "Start earlier" });
  });
});
