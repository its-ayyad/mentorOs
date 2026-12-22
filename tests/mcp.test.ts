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
      "add_task", "get_assistant_context", "get_daily_plan", "get_profile", "get_skill_assessments", "import_calendar_events",
      "list_goals", "list_resources", "list_tasks", "propose_schedule_change", "record_learning_session", "record_mentor_assessment", "update_task",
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
