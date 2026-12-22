// Problem URL recognition. MentorOS never invents problem titles or
// statements: it only parses identifiers out of a URL you submit and, for
// Codeforces, can confirm the name/rating/tags through the official public API.

import type { CodingAttempt, ProblemSource } from "../data/types";

export interface ParsedProblem {
  source: ProblemSource;
  ref: string | null; // e.g. "1915A", "two-sum", "abc300_a"
  url: string;
  contestId?: number;
  index?: string;
}

export function parseProblemUrl(raw: string): ParsedProblem | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.replace(/^www\./, "").replace(/^m\./, "");
  const path = u.pathname.replace(/\/+$/, "");
  const url = u.toString();
  let m: RegExpMatchArray | null;

  if (host === "codeforces.com" || host === "codeforces.ml") {
    if ((m = path.match(/^\/(?:problemset\/problem|contest)\/(\d+)(?:\/problem)?\/([A-Za-z]\d?)$/))) {
      const contestId = Number(m[1]);
      const index = m[2].toUpperCase();
      return { source: "codeforces", ref: `${contestId}${index}`, url, contestId, index };
    }
    if ((m = path.match(/^\/gym\/(\d+)\/problem\/([A-Za-z]\d?)$/))) {
      return { source: "codeforces", ref: `gym${m[1]}${m[2].toUpperCase()}`, url };
    }
    return { source: "codeforces", ref: null, url };
  }
  if (host === "leetcode.com" || host === "leetcode.cn") {
    m = path.match(/^\/problems\/([a-z0-9-]+)/);
    return { source: "leetcode", ref: m?.[1] ?? null, url };
  }
  if (host === "atcoder.jp") {
    m = path.match(/^\/contests\/[^/]+\/tasks\/([a-z0-9_]+)$/i);
    return { source: "atcoder", ref: m?.[1] ?? null, url };
  }
  if (host === "cses.fi") {
    m = path.match(/^\/problemset\/task\/(\d+)$/);
    return { source: "cses", ref: m?.[1] ?? null, url };
  }
  if (host === "hackerrank.com") {
    m = path.match(/^\/challenges\/([a-z0-9-]+)/);
    return { source: "hackerrank", ref: m?.[1] ?? null, url };
  }
  if (host.endsWith("kattis.com")) {
    m = path.match(/^\/problems\/([a-z0-9]+)$/i);
    return { source: "kattis", ref: m?.[1] ?? null, url };
  }
  if (host === "spoj.com") {
    m = path.match(/^\/problems\/([A-Z0-9_]+)$/i);
    return { source: "spoj", ref: m?.[1]?.toUpperCase() ?? null, url };
  }
  return { source: "other", ref: null, url };
}

export interface CodeforcesProblemInfo {
  name: string;
  rating: number | null;
  tags: string[];
}

type CodeforcesProblem = { contestId?: number; index: string; name: string; rating?: number; tags?: string[] };

// problemset.problems returns the whole public problemset (~2–3 MB), so the list
// is cached in memory per server instance. contest.standings is not used: since
// 2026 Codeforces rejects it for non-gym contests when any extra parameter is sent.
const PROBLEMSET_TTL_MS = 6 * 60 * 60 * 1000;
let problemsetCache: { at: number; problems: Map<string, CodeforcesProblem> } | null = null;
let problemsetInFlight: Promise<Map<string, CodeforcesProblem> | null> | null = null;

const cfKey = (contestId: number, index: string) => `${contestId}/${index.toUpperCase()}`;

async function loadProblemset(fetchImpl: typeof fetch): Promise<Map<string, CodeforcesProblem> | null> {
  const res = await fetchImpl("https://codeforces.com/api/problemset.problems", {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Codeforces API returned HTTP ${res.status}`);
  const body = (await res.json()) as { status: string; comment?: string; result?: { problems: CodeforcesProblem[] } };
  if (body.status !== "OK" || !body.result) throw new Error(body.comment ?? "Codeforces API error");
  return new Map(body.result.problems.filter((p) => p.contestId != null).map((p) => [cfKey(p.contestId!, p.index), p]));
}

/** Clears the in-memory Codeforces problemset cache (used by tests). */
export function resetCodeforcesCache() {
  problemsetCache = null;
  problemsetInFlight = null;
}

/**
 * Looks a problem up in the official Codeforces API (problemset.problems).
 * Returns null if the problem is not in the public problemset (e.g. gym or a
 * contest that has not been added yet). Throws if the API cannot be reached.
 */
export async function fetchCodeforcesProblem(
  contestId: number,
  index: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CodeforcesProblemInfo | null> {
  if (!problemsetCache || Date.now() - problemsetCache.at > PROBLEMSET_TTL_MS) {
    problemsetInFlight ??= loadProblemset(fetchImpl).finally(() => { problemsetInFlight = null; });
    const problems = await problemsetInFlight;
    if (problems) problemsetCache = { at: Date.now(), problems };
  }
  const p = problemsetCache?.problems.get(cfKey(contestId, index));
  return p ? { name: p.name, rating: p.rating ?? null, tags: p.tags ?? [] } : null;
}

export const MISTAKE_CATEGORIES = [
  "misread problem",
  "missed edge case",
  "off-by-one",
  "integer overflow",
  "wrong algorithm",
  "too slow (TLE)",
  "memory limit",
  "implementation bug",
  "wrong data structure",
  "incorrect proof / greedy",
  "uninitialised / reset state",
  "I/O format",
] as const;

export const RESOLVE_DELAY_DAYS = 3;

/** An attempt needs a later re-solve unless it was solved alone without hints. */
export function needsResolve(a: Pick<CodingAttempt, "solved" | "solved_independently" | "hints_used">): boolean {
  return !(a.solved && a.solved_independently && a.hints_used === 0);
}

export interface WeaknessReport {
  totalAttempts: number;
  solved: number;
  independent: number;
  avgMinutes: number | null;
  mistakeCounts: { category: string; count: number }[];
  topicStats: { topic: string; attempts: number; independent: number; rate: number; weak: boolean }[];
  recurring: string[];
}

export function analyzeAttempts(attempts: CodingAttempt[]): WeaknessReport {
  const mistakes = new Map<string, number>();
  const topics = new Map<string, { attempts: number; independent: number }>();
  let minutes = 0;
  let timed = 0;
  for (const a of attempts) {
    for (const c of a.mistake_categories) mistakes.set(c, (mistakes.get(c) ?? 0) + 1);
    for (const t of a.topics) {
      const s = topics.get(t) ?? { attempts: 0, independent: 0 };
      s.attempts++;
      if (a.solved_independently && a.hints_used === 0) s.independent++;
      topics.set(t, s);
    }
    if (a.time_spent_minutes != null) {
      minutes += a.time_spent_minutes;
      timed++;
    }
  }
  const mistakeCounts = [...mistakes.entries()].map(([category, count]) => ({ category, count })).sort((x, y) => y.count - x.count);
  const topicStats = [...topics.entries()]
    .map(([topic, s]) => ({ topic, ...s, rate: s.attempts ? s.independent / s.attempts : 0, weak: s.attempts >= 2 && s.independent / s.attempts < 0.5 }))
    .sort((x, y) => x.rate - y.rate || y.attempts - x.attempts);
  return {
    totalAttempts: attempts.length,
    solved: attempts.filter((a) => a.solved).length,
    independent: attempts.filter((a) => a.solved_independently && a.hints_used === 0).length,
    avgMinutes: timed ? Math.round(minutes / timed) : null,
    mistakeCounts,
    topicStats,
    recurring: [
      ...mistakeCounts.filter((m) => m.count >= 2).map((m) => `Mistake: ${m.category} (${m.count}×)`),
      ...topicStats.filter((t) => t.weak).map((t) => `Topic: ${t.topic} (${t.independent}/${t.attempts} solved independently)`),
    ],
  };
}
