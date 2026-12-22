import { z } from "zod";

// Form helpers: HTML forms send strings, so normalise empties and numbers.
export const optText = (max = 5000) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim() : v),
    z.string().max(max).nullable().default(null));
export const reqText = (max = 300) => z.string().trim().min(1, "Required").max(max);
export const optInt = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(min).max(max).nullable().default(null));
export const optNum = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(min).max(max).nullable().default(null));
export const int = (min: number, max: number, def: number) =>
  z.preprocess((v) => (v === "" || v == null ? def : Number(v)), z.number().int().min(min).max(max));
export const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());
export const dateISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
export const optDate = z.preprocess((v) => (v === "" || v == null ? null : v), dateISO.nullable().default(null));
export const timeHM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
export const optUuid = z.preprocess((v) => (v === "" || v == null ? null : v), z.string().uuid().nullable().default(null));
export const optUrl = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim() : v),
  z.string().url().refine((u) => /^https?:\/\//i.test(u), "Must be an http(s) URL").max(2000).nullable().default(null),
);
export const reqUrl = z.string().trim().min(1, "Add a link").url("Enter a full link, starting with https://")
  .refine((u) => /^https?:\/\//i.test(u), "Must be an http(s) URL").max(2000);
/** Comma/newline separated list or repeated form fields → trimmed string array. */
export const list = z.preprocess((v) => {
  const arr = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,\n]/) : [];
  return arr.map((s) => String(s).trim()).filter(Boolean);
}, z.array(z.string().max(200)).max(50));

export const GOAL_LEVELS = ["long_term", "annual", "quarterly", "monthly", "weekly"] as const;
export const GOAL_STATUSES = ["not_started", "active", "on_track", "at_risk", "blocked", "completed", "abandoned"] as const;
export const TASK_CATEGORIES = ["study", "practice", "career", "university", "personal", "other"] as const;
export const TASK_STATUSES = ["todo", "in_progress", "done", "cancelled"] as const;
export const BLOCK_CATEGORIES = ["study", "practice", "career", "university", "break", "personal", "commitment"] as const;
export const RESOURCE_TYPES = ["udemy", "book", "youtube", "documentation", "pdf", "github", "project", "online", "other"] as const;
export const RESOURCE_STATUSES = ["not_started", "in_progress", "completed", "paused", "dropped"] as const;
export const SESSION_KINDS = ["study", "practice", "focus", "break", "other"] as const;
export const PROBLEM_SOURCES = ["codeforces", "leetcode", "atcoder", "cses", "hackerrank", "kattis", "spoj", "custom", "other"] as const;
export const PROBLEM_SOURCE_LABEL: Record<(typeof PROBLEM_SOURCES)[number], string> = {
  codeforces: "Codeforces", leetcode: "LeetCode", atcoder: "AtCoder", cses: "CSES", hackerrank: "HackerRank",
  kattis: "Kattis", spoj: "SPOJ", custom: "Custom", other: "Other",
};

export const goalSchema = z.object({
  title: reqText(200),
  description: optText(),
  level: z.enum(GOAL_LEVELS),
  parent_id: optUuid,
  priority: int(1, 4, 2),
  deadline: optDate,
  success_criteria: optText(2000),
  metric_target: optNum(-1e9, 1e9),
  metric_current: optNum(-1e9, 1e9),
  metric_unit: optText(50),
  status: z.enum(GOAL_STATUSES).default("active"),
  progress: int(0, 100, 0),
  related_skills: list,
  related_projects: list,
});

export const taskSchema = z.object({
  title: reqText(300),
  notes: optText(),
  goal_id: optUuid,
  priority: int(1, 4, 2),
  due_date: optDate,
  estimated_minutes: optInt(5, 720),
  category: z.enum(TASK_CATEGORIES).default("study"),
});

export const resourceSchema = z.object({
  name: reqText(300),
  url: optUrl,
  provider: optText(100),
  type: z.enum(RESOURCE_TYPES).default("other"),
  category: optText(100),
  related_skills: list,
  progress: int(0, 100, 0),
  estimated_remaining_hours: optNum(0, 10000),
  status: z.enum(RESOURCE_STATUSES).default("not_started"),
  owned: checkbox,
  notes: optText(),
});

export const sessionSchema = z.object({
  date: optDate,
  start_time: z.preprocess((v) => (v === "" || v == null ? null : v), timeHM.nullable().default(null)),
  duration_minutes: int(1, 1440, 30),
  kind: z.enum(SESSION_KINDS).default("study"),
  title: optText(200),
  skill_key: optText(50),
  resource_id: optUuid,
  goal_id: optUuid,
  productivity: optInt(1, 5),
  notes: optText(),
});

export const checkinSchema = z.object({
  date: dateISO,
  energy: int(1, 5, 3),
  available_start: timeHM,
  available_end: timeHM,
  priorities: optText(),
  new_commitments: optText(),
  notes: optText(),
}).refine((c) => c.available_end > c.available_start, { message: "End must be after start", path: ["available_end"] });

export const reviewSchema = z.object({
  period: z.enum(["daily", "weekly", "monthly"]),
  period_start: dateISO,
  rating: optInt(1, 5),
  wins: optText(),
  challenges: optText(),
  lessons: optText(),
  next_focus: optText(),
});

export const calendarEventSchema = z.object({
  title: reqText(300),
  date: dateISO,
  start: timeHM,
  end: timeHM,
  kind: z.enum(["class", "appointment", "event", "commitment"]).default("event"),
  location: optText(200),
  notes: optText(),
}).refine((e) => e.end > e.start, { message: "End must be after start", path: ["end"] });
