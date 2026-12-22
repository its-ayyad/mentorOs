// Deterministic daily schedule generator. No AI involved: it places fixed
// commitments first, then fills free time with real tasks and suggestions
// derived from the user's own data, inserting breaks between focus blocks.

import type { BlockCategory } from "../data/types";
import { timeToMinutes } from "../time";

export interface FixedItem {
  title: string;
  start: number; // minutes since local midnight
  end: number;
  category: BlockCategory;
}

export interface WorkItem {
  title: string;
  minutes: number;
  category: Exclude<BlockCategory, "break" | "commitment">;
  priority: number; // 1 = highest
  dueInDays: number | null;
  goalPriority: number | null;
  deep: boolean; // needs high focus
  taskId?: string | null;
  goalId?: string | null;
  resourceId?: string | null;
}

export interface GeneratorInput {
  windowStart: string; // HH:MM
  windowEnd: string;
  energy: number; // 1..5
  fixed: FixedItem[];
  work: WorkItem[];
  sessionMinutes?: number;
  breakMinutes?: number;
}

export interface GeneratedBlock {
  title: string;
  start: number;
  end: number;
  category: BlockCategory;
  fixed: boolean;
  taskId?: string | null;
  goalId?: string | null;
  resourceId?: string | null;
}

export const MIN_BLOCK = 15;

/** Higher score = schedule earlier. */
export function scoreWork(w: WorkItem): number {
  let s = (5 - w.priority) * 10;
  if (w.goalPriority != null) s += (5 - w.goalPriority) * 4;
  if (w.dueInDays != null) {
    if (w.dueInDays <= 0) s += 30;
    else if (w.dueInDays <= 2) s += 18;
    else if (w.dueInDays <= 7) s += 8;
  }
  return s;
}

export function freeIntervals(windowStart: number, windowEnd: number, fixed: FixedItem[]): [number, number][] {
  const sorted = fixed
    .map((f) => [Math.max(windowStart, f.start), Math.min(windowEnd, f.end)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let cursor = windowStart;
  for (const [a, b] of sorted) {
    if (a > cursor) out.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (windowEnd > cursor) out.push([cursor, windowEnd]);
  return out;
}

export function generateSchedule(input: GeneratorInput): GeneratedBlock[] {
  const ws = timeToMinutes(input.windowStart);
  const we = timeToMinutes(input.windowEnd);
  const lowEnergy = input.energy <= 2;
  const session = Math.max(MIN_BLOCK, input.sessionMinutes ?? (lowEnergy ? 30 : 50));
  const brk = Math.max(5, input.breakMinutes ?? (lowEnergy ? 10 : 10));

  const blocks: GeneratedBlock[] = input.fixed
    .filter((f) => f.end > ws && f.start < we)
    .map((f) => ({ title: f.title, start: f.start, end: f.end, category: f.category, fixed: true }));

  // Order: by score; with high energy put deep work first, with low energy
  // start with lighter work to build momentum.
  const queue = [...input.work]
    .sort((a, b) => scoreWork(b) - scoreWork(a))
    .sort((a, b) => {
      if (a.deep === b.deep) return 0;
      if (input.energy >= 4) return a.deep ? -1 : 1;
      if (lowEnergy) return a.deep ? 1 : -1;
      return 0;
    })
    .map((w) => ({ ...w, remaining: w.minutes }));

  for (const [a, b] of freeIntervals(ws, we, input.fixed)) {
    let t = a;
    let focusSinceBreak = 0; // a commitment counts as a reset
    while (queue.length && b - t >= MIN_BLOCK) {
      if (focusSinceBreak >= session) {
        if (b - t < brk + MIN_BLOCK) break; // no room for a break plus useful work
        blocks.push({ title: "Break", start: t, end: t + brk, category: "break", fixed: false });
        t += brk;
        focusSinceBreak = 0;
        continue;
      }
      const item = queue[0];
      const room = Math.min(session - focusSinceBreak, b - t);
      if (room < MIN_BLOCK) {
        focusSinceBreak = session; // take a break (or leave this gap) next
        continue;
      }
      const len = Math.max(Math.min(item.remaining, room), MIN_BLOCK);
      blocks.push({
        title: item.title, start: t, end: t + len, category: item.category, fixed: false,
        taskId: item.taskId ?? null, goalId: item.goalId ?? null, resourceId: item.resourceId ?? null,
      });
      t += len;
      focusSinceBreak += len;
      item.remaining -= len;
      if (item.remaining < MIN_BLOCK) queue.shift();
    }
  }
  return blocks.sort((x, y) => x.start - y.start);
}

export interface ReflowBlock {
  id: string;
  start: number;
  end: number;
  fixed: boolean;
}

/**
 * Re-times movable blocks after a drag-and-drop reorder. Fixed blocks keep
 * their times; movable blocks keep their durations and are packed, in the new
 * order, into the gaps around fixed blocks starting at windowStart. Blocks
 * that no longer fit are placed after the last block.
 */
export function reflow(order: ReflowBlock[], windowStart: number, windowEnd: number): ReflowBlock[] {
  const fixed = order.filter((b) => b.fixed);
  const movable = order.filter((b) => !b.fixed);
  const fixedItems: FixedItem[] = fixed.map((f) => ({ title: "", start: f.start, end: f.end, category: "commitment" }));
  const firstStart = Math.min(windowStart, ...movable.map((m) => m.start));
  const gaps = freeIntervals(firstStart, Math.max(windowEnd, ...order.map((b) => b.end)), fixedItems);
  const placed: ReflowBlock[] = [];
  let gi = 0;
  let t = gaps[0]?.[0] ?? firstStart;
  for (const m of movable) {
    const len = m.end - m.start;
    while (gi < gaps.length && Math.max(t, gaps[gi][0]) + len > gaps[gi][1]) {
      gi++;
      t = gaps[gi]?.[0] ?? t;
    }
    if (gi >= gaps.length) {
      const lastEnd = Math.max(t, ...placed.map((p) => p.end), ...fixed.map((f) => f.end));
      placed.push({ ...m, start: lastEnd, end: lastEnd + len });
      t = lastEnd + len;
      continue;
    }
    const s = Math.max(t, gaps[gi][0]);
    placed.push({ ...m, start: s, end: s + len });
    t = s + len;
  }
  return [...fixed, ...placed].sort((a, b) => a.start - b.start);
}
