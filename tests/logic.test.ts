import { describe, expect, it } from "vitest";
import { addDays, localDate, localTime, startOfWeek, zonedToUtc } from "@/lib/time";
import { freeIntervals, generateSchedule, reflow, type WorkItem } from "@/lib/planner/generate";
import { parseIcs } from "@/lib/integrations/ics";
import { parseResourcesCsv, resourcesToCsv } from "@/lib/resources/csv";
import { analyzeAttempts, fetchCodeforcesProblem, needsResolve, parseProblemUrl, resetCodeforcesCache } from "@/lib/trainer/problems";
import { gradeQuiz, QUIZ_LEVEL_CAP, SKILLS, skillByKey } from "@/lib/skills/catalog";
import { summarizeSkills } from "@/lib/skills/summary";
import { buildRoadmap, orderedSkills } from "@/lib/skills/roadmap";
import { dueNotifications } from "@/lib/notifications/schedule";
import { computeAlignment, streak } from "@/lib/insights";
import { sanitizeAnswers, ONBOARDING_SECTIONS } from "@/lib/onboarding";
import { applyQuery } from "@/lib/data/repo";
import type { CodingAttempt, Goal, LearningSession, PlanBlock, Resource, SkillAssessment, Task } from "@/lib/data/types";

const TZ = "Asia/Amman";

describe("time (Asia/Amman)", () => {
  it("converts local wall time to UTC (+03:00)", () => {
    expect(zonedToUtc("2026-12-21", "08:00", TZ).toISOString()).toBe("2026-12-21T05:00:00.000Z");
    expect(localDate(new Date("2026-12-21T22:30:00Z"), TZ)).toBe("2026-12-22");
    expect(localTime(new Date("2026-12-21T05:00:00Z"), TZ)).toBe("08:00");
  });
  it("handles week starts and month/day arithmetic", () => {
    expect(startOfWeek("2026-12-21")).toBe("2026-12-21"); // Monday
    expect(startOfWeek("2026-12-27")).toBe("2026-12-21"); // Sunday
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

const work = (title: string, minutes: number, extra: Partial<WorkItem> = {}): WorkItem => ({
  title, minutes, category: "study", priority: 2, dueInDays: null, goalPriority: null, deep: true, ...extra,
});

describe("schedule generator", () => {
  it("computes free intervals around commitments", () => {
    expect(freeIntervals(540, 1020, [{ title: "c", start: 600, end: 690, category: "commitment" }])).toEqual([[540, 600], [690, 1020]]);
  });

  it("never overlaps fixed commitments and inserts breaks", () => {
    const blocks = generateSchedule({
      windowStart: "09:00", windowEnd: "13:00", energy: 4,
      fixed: [{ title: "Class", start: 600, end: 690, category: "university" }],
      work: [work("A", 120), work("B", 60, { priority: 1 })],
    });
    const sorted = [...blocks].sort((a, b) => a.start - b.start);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i].start).toBeGreaterThanOrEqual(sorted[i - 1].end);
    expect(blocks.find((b) => b.title === "Class")?.fixed).toBe(true);
    expect(blocks.some((b) => b.category === "break")).toBe(true);
    // P1 item is scheduled first.
    expect(sorted.find((b) => !b.fixed && b.category !== "break")?.title).toBe("B");
    expect(Math.max(...blocks.map((b) => b.end))).toBeLessThanOrEqual(13 * 60);
  });

  it("puts urgent work first and respects session length", () => {
    const blocks = generateSchedule({
      windowStart: "08:00", windowEnd: "12:00", energy: 3, fixed: [], sessionMinutes: 50,
      work: [work("later", 50, { priority: 3 }), work("due today", 30, { priority: 3, dueInDays: 0 })],
    });
    expect(blocks[0].title).toBe("due today");
    for (const b of blocks.filter((x) => x.category !== "break")) expect(b.end - b.start).toBeLessThanOrEqual(50);
  });

  it("terminates with tiny windows and empty work", () => {
    expect(generateSchedule({ windowStart: "08:00", windowEnd: "08:10", energy: 3, fixed: [], work: [work("x", 60)] })).toEqual([]);
    expect(generateSchedule({ windowStart: "08:00", windowEnd: "18:00", energy: 3, fixed: [], work: [] })).toEqual([]);
  });

  it("reflow keeps fixed blocks and durations after a reorder", () => {
    const out = reflow([
      { id: "b", start: 600, end: 660, fixed: false },
      { id: "fixed", start: 570, end: 600, fixed: true },
      { id: "a", start: 540, end: 570, fixed: false },
    ], 540, 720);
    const byId = Object.fromEntries(out.map((o) => [o.id, o]));
    expect(byId.fixed).toMatchObject({ start: 570, end: 600 });
    expect(byId.b.end - byId.b.start).toBe(60);
    expect(byId.a.end - byId.a.start).toBe(30);
    expect(byId.b.start).toBe(600); // 60-min block doesn't fit before the fixed one
    expect(byId.a.start).toBe(660);
  });
});

describe("ICS import", () => {
  const ics = [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT", "UID:one", "SUMMARY:Algorithms lecture", "DTSTART;TZID=Asia/Amman:20261221T100000",
    "DTEND;TZID=Asia/Amman:20261221T113000", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4", "LOCATION:Hall\\, B", "END:VEVENT",
    "BEGIN:VEVENT", "UID:two", "SUMMARY:Dentist", "DTSTART:20261222T090000Z", "DTEND:20261222T093000Z", "END:VEVENT",
    "BEGIN:VEVENT", "UID:three", "SUMMARY:Cancelled", "STATUS:CANCELLED", "DTSTART:20261222T090000Z", "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const events = parseIcs(ics, { timeZone: TZ, windowStart: new Date("2026-12-20T00:00:00Z"), windowEnd: new Date("2027-02-01T00:00:00Z") });

  it("expands weekly recurrences on the right local weekdays", () => {
    const lectures = events.filter((e) => e.title === "Algorithms lecture");
    expect(lectures.map((e) => localDate(e.start, TZ))).toEqual(["2026-12-21", "2026-12-23", "2026-12-28", "2026-12-30"]);
    expect(localTime(lectures[0].start, TZ)).toBe("10:00");
    expect(lectures[0].location).toBe("Hall, B");
  });
  it("parses UTC events and skips cancelled ones", () => {
    expect(events.find((e) => e.title === "Dentist")?.start.toISOString()).toBe("2026-12-22T09:00:00.000Z");
    expect(events.some((e) => e.title === "Cancelled")).toBe(false);
  });
});

describe("resource CSV", () => {
  it("round-trips and validates rows", () => {
    const res: Resource = {
      id: "x", user_id: "u", created_at: "", updated_at: "", name: "CLRS, 4th ed.", url: "https://example.com/clrs",
      provider: "MIT Press", type: "book", category: "Algorithms", related_skills: ["dsa", "competitive"], progress: 40,
      estimated_remaining_hours: 30, status: "in_progress", owned: true, notes: 'Has "quotes"',
    };
    const parsed = parseResourcesCsv(resourcesToCsv([res]));
    expect(parsed.errors).toEqual([]);
    expect(parsed.valid[0]).toMatchObject({ name: "CLRS, 4th ed.", related_skills: ["dsa", "competitive"], progress: 40, owned: true, notes: 'Has "quotes"' });
  });
  it("reports invalid rows with row numbers", () => {
    const { valid, errors } = parseResourcesCsv("name,progress,type\nGood,10,book\n,5,book\nBad,500,book\n");
    expect(valid).toHaveLength(1);
    expect(errors.map((e) => e.row)).toEqual([3, 4]);
  });
});

describe("problem URLs", () => {
  it("recognises supported judges without inventing titles", () => {
    expect(parseProblemUrl("https://codeforces.com/problemset/problem/1915/A")).toMatchObject({ source: "codeforces", ref: "1915A", contestId: 1915, index: "A" });
    expect(parseProblemUrl("https://codeforces.com/contest/1920/problem/C1")).toMatchObject({ ref: "1920C1" });
    expect(parseProblemUrl("https://leetcode.com/problems/two-sum/description/")).toMatchObject({ source: "leetcode", ref: "two-sum" });
    expect(parseProblemUrl("https://atcoder.jp/contests/abc300/tasks/abc300_a")).toMatchObject({ source: "atcoder", ref: "abc300_a" });
    expect(parseProblemUrl("https://cses.fi/problemset/task/1068")).toMatchObject({ source: "cses", ref: "1068" });
    expect(parseProblemUrl("https://example.org/x")).toMatchObject({ source: "other", ref: null });
    expect(parseProblemUrl("not a url")).toBeNull();
    expect(parseProblemUrl("javascript:alert(1)")).toBeNull();
  });
  it("reads problem info from the Codeforces problemset API and caches it", async () => {
    resetCodeforcesCache();
    let calls = 0;
    const fake = (async (url: string) => {
      calls++;
      expect(url).toBe("https://codeforces.com/api/problemset.problems");
      return new Response(JSON.stringify({ status: "OK", result: { problems: [{ contestId: 1, index: "A", name: "Sample", rating: 800, tags: ["math"] }] } }));
    }) as unknown as typeof fetch;
    expect(await fetchCodeforcesProblem(1, "a", fake)).toEqual({ name: "Sample", rating: 800, tags: ["math"] });
    expect(await fetchCodeforcesProblem(1, "B", fake)).toBeNull();
    expect(calls).toBe(1);
    resetCodeforcesCache();
    const failing = (async () => new Response(JSON.stringify({ status: "FAILED", comment: "nope" }), { status: 400 })) as unknown as typeof fetch;
    await expect(fetchCodeforcesProblem(1, "A", failing)).rejects.toThrow();
    resetCodeforcesCache();
  });
  it("schedules re-solves unless solved alone without hints", () => {
    expect(needsResolve({ solved: true, solved_independently: true, hints_used: 0 })).toBe(false);
    expect(needsResolve({ solved: true, solved_independently: true, hints_used: 1 })).toBe(true);
    expect(needsResolve({ solved: false, solved_independently: false, hints_used: 0 })).toBe(true);
  });
  it("finds recurring weaknesses", () => {
    const base = { solved: true, hints_used: 0 } as Partial<CodingAttempt>;
    const r = analyzeAttempts([
      { ...base, topics: ["dp"], solved_independently: false, mistake_categories: ["off-by-one"], time_spent_minutes: 30 },
      { ...base, topics: ["dp"], solved_independently: false, mistake_categories: ["off-by-one"], time_spent_minutes: 50 },
      { ...base, topics: ["greedy"], solved_independently: true, mistake_categories: [], time_spent_minutes: null },
    ] as CodingAttempt[]);
    expect(r.recurring).toContain("Mistake: off-by-one (2×)");
    expect(r.recurring.some((x) => x.startsWith("Topic: dp"))).toBe(true);
    expect(r.avgMinutes).toBe(40);
  });
});

describe("skills", () => {
  it("every quiz question has a valid answer index and unique id", () => {
    const ids = new Set<string>();
    for (const s of SKILLS) {
      expect(s.quiz.length).toBeGreaterThanOrEqual(5);
      for (const q of s.quiz) {
        expect(q.answer).toBeGreaterThanOrEqual(0);
        expect(q.answer).toBeLessThan(q.options.length);
        expect(ids.has(q.id)).toBe(false);
        ids.add(q.id);
      }
      for (const p of s.prerequisites) expect(skillByKey(p)).toBeDefined();
    }
    expect(SKILLS).toHaveLength(14);
  });
  it("grades quizzes and caps the demonstrated level", () => {
    const skill = skillByKey("dsa")!;
    const perfect = gradeQuiz(skill, Object.fromEntries(skill.quiz.map((q) => [q.id, q.answer])));
    expect(perfect.level).toBe(QUIZ_LEVEL_CAP);
    const none = gradeQuiz(skill, Object.fromEntries(skill.quiz.map((q) => [q.id, (q.answer + 1) % q.options.length])));
    expect(none.level).toBe(0);
    expect(none.weaknesses.length).toBeGreaterThan(0);
  });
  it("does not make correct answers guessable from their position", () => {
    const counts = [0, 0, 0, 0];
    let total = 0;
    for (const s of SKILLS) for (const q of s.quiz) { counts[q.answer]++; total++; }
    for (const c of counts) expect(c / total).toBeLessThan(0.4);
    // Always picking the same position must not reach the quiz cap on any skill.
    for (const s of SKILLS) for (let pos = 0; pos < 4; pos++) {
      expect(gradeQuiz(s, Object.fromEntries(s.quiz.map((q) => [q.id, pos]))).score).toBeLessThan(s.quiz.length);
    }
    // Shuffling keeps each answer pointing at the right text.
    const d1 = skillByKey("dsa")!.quiz.find((q) => q.id === "d1")!;
    expect(d1.options[d1.answer]).toBe("O(log n)");
  });
  it("keeps self-reported and demonstrated levels apart", () => {
    const a = (source: SkillAssessment["source"], level: number, at: string): SkillAssessment =>
      ({ id: at, user_id: "u", created_at: at, skill_key: "cpp", source, level, score: null, max_score: null, strengths: [], weaknesses: ["RAII"], evidence_url: null, notes: null, details: {}, assessed_at: at });
    const s = summarizeSkills([a("self_report", 4, "2026-01-01"), a("quiz", 1.8, "2026-01-02"), a("practical", 3, "2026-01-03")]).find((x) => x.skill.key === "cpp")!;
    expect(s.selfReported).toBe(4);
    expect(s.demonstrated).toBe(3);
    expect(s.gap).toBe(1);
  });
  it("orders the roadmap by prerequisites and prefers owned resources", () => {
    const order = orderedSkills().map((s) => s.key);
    for (const s of SKILLS) for (const p of s.prerequisites) expect(order.indexOf(p)).toBeLessThan(order.indexOf(s.key));
    const goal = { id: "g", status: "active", priority: 1, related_skills: ["dsa"] } as Goal;
    const res = { id: "r", owned: true, related_skills: ["dsa"], status: "in_progress", progress: 10 } as Resource;
    const items = buildRoadmap(summarizeSkills([]), [goal], [res]);
    const dsa = items.find((i) => i.summary.skill.key === "dsa")!;
    expect(dsa.goalPriority).toBe(1);
    expect(dsa.ownedResources[0].id).toBe("r");
  });
});

describe("notifications", () => {
  const block = (id: string, startIso: string, category: PlanBlock["category"] = "study"): PlanBlock =>
    ({ id, start_at: startIso, end_at: startIso, category, status: "planned", title: `Block ${id}` }) as PlanBlock;
  const base = { timeZone: TZ, prefs: {}, tasks: [], hasCheckin: false, hasDailyReview: false, alreadySent: new Set<string>(), windowMinutes: 30 };

  it("sends the morning reminder inside its window only once", () => {
    const now = new Date("2026-12-21T05:10:00Z"); // 08:10 Amman
    const due = dueNotifications({ ...base, now, blocks: [] });
    expect(due.map((d) => d.kind)).toEqual(["morning"]);
    expect(dueNotifications({ ...base, now, blocks: [], alreadySent: new Set([due[0].dedupeKey]) })).toEqual([]);
    expect(dueNotifications({ ...base, now: new Date("2026-12-21T06:00:00Z"), blocks: [] })).toEqual([]); // 09:00, window closed
  });
  it("announces study blocks within the lead time", () => {
    const now = new Date("2026-12-21T07:00:00Z");
    const due = dueNotifications({ ...base, now, blocks: [block("a", "2026-12-21T07:10:00Z"), block("b", "2026-12-21T08:00:00Z"), block("c", "2026-12-21T07:05:00Z", "commitment")] });
    expect(due.map((d) => d.kind).sort()).toEqual(["study", "upcoming"]);
  });
  it("respects disabled preferences and existing reviews", () => {
    const now = new Date("2026-12-21T18:40:00Z"); // 21:40
    expect(dueNotifications({ ...base, now, blocks: [] }).map((d) => d.kind)).toEqual(["evening"]);
    expect(dueNotifications({ ...base, now, blocks: [], hasDailyReview: true })).toEqual([]);
    expect(dueNotifications({ ...base, now, blocks: [], prefs: { enabled: false } })).toEqual([]);
  });
});

describe("insights", () => {
  it("computes streaks", () => {
    const days = new Set(["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-15"]);
    expect(streak(days, "2026-12-21")).toEqual({ current: 3, best: 3, activeToday: false });
    expect(streak(days, "2026-12-23").current).toBe(0);
  });
  it("measures alignment with priority goals", () => {
    const goals = [{ id: "g1", priority: 1, status: "active", related_skills: ["dsa"] }, { id: "g2", priority: 3, status: "active", related_skills: [] }, { id: "g3", priority: 2, status: "active", related_skills: [] }] as Goal[];
    const s = (m: number, goal_id: string | null, skill_key: string | null) => ({ kind: "study", duration_minutes: m, goal_id, skill_key }) as LearningSession;
    const a = computeAlignment(goals, [s(60, null, "dsa"), s(30, "g2", null), s(10, null, null)], []);
    expect(a).toMatchObject({ totalMinutes: 100, alignedMinutes: 60, otherGoalMinutes: 30, unlinkedMinutes: 10, alignedPct: 60 });
    expect(a.neglected.map((g) => g.id)).toEqual(["g3"]);
  });
  it("does not count a done task twice when a session was logged for it", () => {
    const goals = [{ id: "g1", priority: 1, status: "active", related_skills: [] as string[] }] as Goal[];
    const session = { kind: "study", duration_minutes: 50, goal_id: "g1", skill_key: null, task_id: "t1" } as LearningSession;
    const tasks = [
      { id: "t1", status: "done", estimated_minutes: 60, goal_id: "g1" },
      { id: "t2", status: "done", estimated_minutes: 20, goal_id: "g1" },
    ] as Task[];
    expect(computeAlignment(goals, [session], tasks).totalMinutes).toBe(70);
  });
});

describe("misc", () => {
  it("validates onboarding answers", () => {
    const time = ONBOARDING_SECTIONS.find((s) => s.key === "time")!;
    expect(sanitizeAnswers(time.fields, { weekday_hours: "4", day_start: "08:30" })).toMatchObject({ weekday_hours: 4, day_start: "08:30" });
    expect(() => sanitizeAnswers(time.fields, { weekday_hours: "40" })).toThrow();
    const learning = ONBOARDING_SECTIONS.find((s) => s.key === "learning")!;
    expect(sanitizeAnswers(learning.fields, { learning_methods: ["Books", "hacked"] }).learning_methods).toEqual(["Books"]);
  });
  it("applies queries like the database", () => {
    const rows = [{ a: 1, b: "x" }, { a: 3, b: null }, { a: 2, b: "y" }];
    expect(applyQuery(rows, { gte: { a: 2 }, order: [{ column: "a", ascending: false }] }).map((r) => r.a)).toEqual([3, 2]);
    expect(applyQuery(rows, { eq: { b: null } })).toHaveLength(1);
    expect(applyQuery(rows, { in: { b: ["x", "y"] }, limit: 1 })).toHaveLength(1);
  });
});
