import "server-only";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { applyQuery, NotFoundError, type NewRow, type Query, type Repo, type Row, type Scalar } from "./repo";
import { TABLE_NAMES, type TableName } from "./types";
import { DEFAULT_TIMEZONE } from "../env";

/**
 * Demo-mode store: one JSON file on the developer's machine, used only when
 * Supabase is not configured (see isDemoMode). It mirrors the column defaults
 * of the SQL schema so the app behaves the same in both modes.
 */

export const DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";

type Store = Record<TableName, Record<string, unknown>[]>;

const DEFAULTS: Partial<Record<TableName, Record<string, unknown>>> = {
  profiles: {
    display_name: null, timezone: DEFAULT_TIMEZONE, onboarding_completed: false,
    answers: {}, planner_prefs: {}, notification_prefs: {},
  },
  goals: {
    description: null, parent_id: null, priority: 2, deadline: null, success_criteria: null,
    metric_target: null, metric_current: null, metric_unit: null, status: "active", progress: 0,
    related_skills: [], related_projects: [],
  },
  goal_progress: { metric_value: null, status: null, note: null },
  resources: {
    url: null, provider: null, type: "other", category: null, related_skills: [], progress: 0,
    estimated_remaining_hours: null, status: "not_started", owned: true, notes: null,
  },
  tasks: {
    notes: null, goal_id: null, priority: 2, due_date: null, estimated_minutes: null, category: "study",
    status: "todo", completed_at: null, source: "app",
  },
  skill_assessments: {
    score: null, max_score: null, strengths: [], weaknesses: [], evidence_url: null, notes: null, details: {},
  },
  profile_facts: {
    basis: "stated", source: "conversation", skill_key: null, evidence: null, evidence_url: null, status: "active", reviewed_at: null,
  },
  coding_attempts: {
    problem_url: null, source: "other", problem_ref: null, verified: false, difficulty: null, rating: null,
    topics: [], time_spent_minutes: null, solved: false, solved_independently: false, hints_used: 0,
    language: null, solution: null, time_complexity: null, space_complexity: null, mistakes: null,
    mistake_categories: [], learned: null, resolve_status: "not_needed", next_review_date: null, review_count: 0,
  },
  calendar_events: { location: null, kind: "event", source: "manual", external_id: null, notes: null },
  checkins: { available_hours: null, priorities: null, new_commitments: null, notes: null },
  plan_blocks: {
    task_id: null, goal_id: null, resource_id: null, fixed: false, status: "planned", position: 0,
    source: "generator", notes: null,
  },
  schedule_proposals: { blocks: [], status: "pending", source: "claude", decided_at: null },
  learning_sessions: {
    kind: "study", title: null, skill_key: null, resource_id: null, goal_id: null, task_id: null,
    plan_block_id: null, productivity: null, notes: null, source: "app",
  },
  reviews: { rating: null, wins: null, challenges: null, lessons: null, next_focus: null, stats: {} },
  push_subscriptions: { user_agent: null, last_success_at: null, failure_count: 0 },
  notification_log: { title: null, body: null, delivered: 0 },
  api_tokens: { scopes: ["read"], last_used_at: null, expires_at: null, revoked_at: null },
};

const TIMESTAMP_DEFAULTS: Partial<Record<TableName, string[]>> = {
  goal_progress: ["recorded_at"],
  skill_assessments: ["assessed_at"],
  coding_attempts: ["attempted_at"],
  learning_sessions: ["started_at"],
  notification_log: ["sent_at"],
};

function storePath(): string {
  return process.env.MENTOROS_DEMO_FILE ?? join(process.cwd(), ".data", "mentoros-demo.json");
}

function emptyStore(): Store {
  return Object.fromEntries(TABLE_NAMES.map((t) => [t, []])) as unknown as Store;
}

function load(): Store {
  const file = storePath();
  if (!existsSync(/*turbopackIgnore: true*/ file)) return emptyStore();
  const parsed = JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as Partial<Store>;
  return { ...emptyStore(), ...parsed };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Write to a temp file and rename it over the store so a crash never leaves a
// half-written file. On Windows the rename fails with EPERM/EBUSY while another
// process (OneDrive, antivirus, an editor) briefly holds the file, so retry, and
// as a last resort write the file in place.
async function save(store: Store) {
  const file = storePath();
  mkdirSync(/*turbopackIgnore: true*/ dirname(file), { recursive: true });
  const json = JSON.stringify(store, null, 1);
  const tmp = `${file}.tmp`;
  writeFileSync(/*turbopackIgnore: true*/ tmp, json);
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(/*turbopackIgnore: true*/ tmp, file);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (!["EPERM", "EBUSY", "EACCES"].includes(code ?? "")) throw err;
      if (attempt >= 8) {
        writeFileSync(/*turbopackIgnore: true*/ file, json);
        try { unlinkSync(/*turbopackIgnore: true*/ tmp); } catch { /* leftover temp file is harmless */ }
        return;
      }
      await sleep(25 * (attempt + 1));
    }
  }
}

// All writes go through one queue so concurrent server actions cannot
// interleave read-modify-write cycles.
const g = globalThis as unknown as { __mentorosLocalQueue?: Promise<unknown> };
function withStore<R>(fn: (s: Store) => R, write: boolean): Promise<R> {
  const run = async () => {
    const s = load();
    const result = fn(s);
    if (write) await save(s);
    return result;
  };
  const next = (g.__mentorosLocalQueue ?? Promise.resolve()).then(run, run);
  g.__mentorosLocalQueue = next.catch(() => undefined);
  return next;
}

function hasUpdatedAt(table: TableName) {
  return !["goal_progress", "skill_assessments", "schedule_proposals", "learning_sessions", "activity_logs",
    "notification_log", "api_tokens"].includes(table);
}

function checkUnique(table: TableName, rows: Record<string, unknown>[], row: Record<string, unknown>) {
  const uniques: Partial<Record<TableName, string[][]>> = {
    profiles: [["user_id"]],
    checkins: [["user_id", "date"]],
    reviews: [["user_id", "period", "period_start"]],
    push_subscriptions: [["endpoint"]],
    notification_log: [["user_id", "dedupe_key"]],
    api_tokens: [["token_hash"]],
    calendar_events: [["user_id", "source", "external_id"]],
  };
  for (const cols of uniques[table] ?? []) {
    if (cols.some((c) => row[c] == null)) continue;
    if (rows.some((r) => r !== row && cols.every((c) => r[c] === row[c]))) {
      throw new Error(`duplicate key value violates unique constraint on ${table}(${cols.join(", ")})`);
    }
  }
}

export function localRepo(userId: string = DEMO_USER_ID): Repo {
  const build = (table: TableName, row: Record<string, unknown>) => {
    const now = new Date().toISOString();
    const out: Record<string, unknown> = {
      ...(table === "profiles" ? {} : { id: randomUUID() }),
      user_id: userId,
      created_at: now,
      ...(hasUpdatedAt(table) ? { updated_at: now } : {}),
      ...Object.fromEntries((TIMESTAMP_DEFAULTS[table] ?? []).map((c) => [c, now])),
      ...structuredClone(DEFAULTS[table] ?? {}),
    };
    for (const [k, v] of Object.entries(row)) if (v !== undefined) out[k] = v;
    out.user_id = userId;
    return out;
  };

  const repo: Repo = {
    userId,
    kind: "local",
    list: (table, q?: Query) =>
      withStore((s) => applyQuery(s[table], { ...q, eq: { ...q?.eq, user_id: userId } }), false) as never,
    get: (table, id) =>
      withStore((s) => s[table].find((r) => r.id === id && r.user_id === userId) ?? null, false) as never,
    insert: async (table, row) => (await repo.insertMany(table, [row]))[0],
    insertMany: (table, rows) =>
      withStore((s) => {
        const built = rows.map((r) => build(table, r as Record<string, unknown>));
        for (const b of built) {
          s[table].push(b);
          checkUnique(table, s[table], b);
        }
        return built;
      }, true) as never,
    update: (table, id, patch) =>
      withStore((s) => {
        const row = s[table].find((r) => r.id === id && r.user_id === userId);
        if (!row) throw new NotFoundError(table);
        for (const [k, v] of Object.entries(patch as Record<string, unknown>)) if (v !== undefined && k !== "user_id" && k !== "id") row[k] = v;
        if (hasUpdatedAt(table)) row.updated_at = new Date().toISOString();
        checkUnique(table, s[table], row);
        return row;
      }, true) as never,
    upsert: (table, row, onConflict) =>
      withStore((s) => {
        const candidate: Record<string, unknown> = { ...(row as Record<string, unknown>), user_id: userId };
        const existing = s[table].find((r) => onConflict.every((c) => r[c] === candidate[c]));
        if (existing) {
          for (const [k, v] of Object.entries(candidate)) if (v !== undefined && k !== "id") existing[k] = v;
          if (hasUpdatedAt(table)) existing.updated_at = new Date().toISOString();
          return existing;
        }
        const built = build(table, candidate);
        s[table].push(built);
        checkUnique(table, s[table], built);
        return built;
      }, true) as never,
    remove: (table, id) =>
      withStore((s) => {
        s[table] = s[table].filter((r) => !(r.id === id && r.user_id === userId));
        cascade(s, table, [id]);
      }, true),
    removeWhere: (table, eq: Record<string, Scalar>) =>
      withStore((s) => {
        const match = (r: Record<string, unknown>) =>
          r.user_id === userId && Object.entries(eq).every(([k, v]) => (r[k] ?? null) === v);
        const ids = s[table].filter(match).map((r) => r.id as string);
        s[table] = s[table].filter((r) => !match(r));
        cascade(s, table, ids);
      }, true),
  };
  return repo;
}

/** Mirrors the ON DELETE behaviour of the foreign keys in the SQL schema. */
function cascade(s: Store, table: TableName, ids: string[]) {
  if (!ids.length) return;
  const set = new Set(ids);
  const nullify = (t: TableName, col: string) => {
    for (const r of s[t]) if (set.has(r[col] as string)) r[col] = null;
  };
  if (table === "goals") {
    s.goal_progress = s.goal_progress.filter((r) => !set.has(r.goal_id as string));
    nullify("goals", "parent_id");
    nullify("tasks", "goal_id");
    nullify("plan_blocks", "goal_id");
    nullify("learning_sessions", "goal_id");
  }
  if (table === "tasks") {
    nullify("plan_blocks", "task_id");
    nullify("learning_sessions", "task_id");
  }
  if (table === "resources") {
    nullify("plan_blocks", "resource_id");
    nullify("learning_sessions", "resource_id");
  }
  if (table === "plan_blocks") nullify("learning_sessions", "plan_block_id");
}

/** Removes every row belonging to the demo user (used by "Delete my data"). */
export function wipeLocalUser(userId: string = DEMO_USER_ID): Promise<void> {
  return withStore((s) => {
    for (const t of TABLE_NAMES) s[t] = s[t].filter((r) => r.user_id !== userId);
  }, true);
}

/** Token lookup across users (demo mode equivalent of the service-role query). */
export function findLocalTokenByHash(hash: string): Promise<Row<"api_tokens"> | null> {
  return withStore((s) => (s.api_tokens.find((t) => t.token_hash === hash) ?? null) as Row<"api_tokens"> | null, false);
}

export type { NewRow };
