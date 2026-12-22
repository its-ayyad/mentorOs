// Minimal iCalendar (.ics) importer for events exported from Google Calendar
// or a university timetable. Supports VEVENT with DTSTART/DTEND (UTC, TZID or
// floating), all-day events, and simple RRULEs (DAILY/WEEKLY with INTERVAL,
// COUNT, UNTIL, BYDAY) expanded within an import window.

import { addDays, isValidTimeZone, localDate, localTime, zonedToUtc } from "../time";

export interface IcsEvent {
  uid: string;
  title: string;
  start: Date;
  end: Date;
  location: string | null;
  allDay: boolean;
}

interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
}

function unfold(text: string): string[] {
  return text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n").filter(Boolean);
}

function parseLine(line: string): Prop | null {
  const idx = line.indexOf(":");
  if (idx < 0) return null;
  const [name, ...paramParts] = line.slice(0, idx).split(";");
  const params: Record<string, string> = {};
  for (const p of paramParts) {
    const [k, v] = p.split("=");
    if (k && v) params[k.toUpperCase()] = v.replace(/^"|"$/g, "");
  }
  return { name: name.toUpperCase(), params, value: line.slice(idx + 1) };
}

function unescapeText(v: string) {
  return v.replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");
}

function parseDate(p: Prop, fallbackTz: string): { date: Date; allDay: boolean } | null {
  const v = p.value.trim();
  let m = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m || p.params.VALUE === "DATE") {
    m = m ?? v.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m) return null;
    return { date: zonedToUtc(`${m[1]}-${m[2]}-${m[3]}`, "00:00", fallbackTz), allDay: true };
  }
  m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) return null;
  const [, y, mo, d, hh, mi, ss, z] = m;
  if (z) return { date: new Date(Date.UTC(+y, +mo - 1, +d, +hh, +mi, +ss)), allDay: false };
  const tz = p.params.TZID && isValidTimeZone(p.params.TZID) ? p.params.TZID : fallbackTz;
  return { date: zonedToUtc(`${y}-${mo}-${d}`, `${hh}:${mi}`, tz), allDay: false };
}

const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function expand(
  base: IcsEvent,
  rrule: string,
  exdates: Set<number>,
  windowStart: Date,
  windowEnd: Date,
  tz: string,
): IcsEvent[] {
  const rule = Object.fromEntries(rrule.split(";").map((kv) => kv.split("=")).map(([k, v]) => [k.toUpperCase(), v]));
  const freq = rule.FREQ;
  if (freq !== "DAILY" && freq !== "WEEKLY") return [base]; // unsupported → first occurrence only
  const interval = Math.max(1, Number(rule.INTERVAL ?? 1));
  const count = rule.COUNT ? Number(rule.COUNT) : Infinity;
  const until = rule.UNTIL ? parseDate({ name: "UNTIL", params: {}, value: rule.UNTIL }, tz)?.date : undefined;
  const byDay = rule.BYDAY ? rule.BYDAY.split(",").map((d: string) => DAY_CODES.indexOf(d.slice(-2))) : null;
  const duration = base.end.getTime() - base.start.getTime();
  const out: IcsEvent[] = [];
  let produced = 0;
  // Walk local calendar days in the event's own timezone so weekdays and
  // wall-clock times stay right across UTC midnight and DST changes.
  const startDay = localDate(base.start, tz);
  const clock = localTime(base.start, tz);
  const startDow = new Date(`${startDay}T00:00:00Z`).getUTCDay();
  for (let i = 0; i < 3660 && produced < count; i++) {
    const dayISO = addDays(startDay, i);
    const dow = new Date(`${dayISO}T00:00:00Z`).getUTCDay();
    let match: boolean;
    if (freq === "DAILY") match = i % interval === 0;
    else {
      const week = Math.floor((i + ((startDow + 6) % 7)) / 7); // weeks start Monday
      const days = byDay ?? [startDow];
      match = week % interval === 0 && days.includes(dow);
    }
    if (!match) continue;
    const start = zonedToUtc(dayISO, clock, tz);
    if (until && start > until) break;
    produced++;
    if (exdates.has(start.getTime())) continue;
    if (start > windowEnd) break;
    if (start.getTime() + duration < windowStart.getTime()) continue;
    out.push({ ...base, uid: `${base.uid}#${start.toISOString()}`, start, end: new Date(start.getTime() + duration) });
  }
  return out;
}

export function parseIcs(text: string, opts: { timeZone: string; windowStart: Date; windowEnd: Date }): IcsEvent[] {
  const lines = unfold(text);
  const events: IcsEvent[] = [];
  let cur: Prop[] | null = null;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") cur = [];
    else if (line === "END:VEVENT" && cur) {
      const get = (n: string) => cur!.find((p) => p.name === n);
      const s = get("DTSTART") && parseDate(get("DTSTART")!, opts.timeZone);
      if (s) {
        const e = get("DTEND") && parseDate(get("DTEND")!, opts.timeZone);
        const end = e ? e.date : new Date(s.date.getTime() + (s.allDay ? 86400000 : 3600000));
        const base: IcsEvent = {
          uid: get("UID")?.value ?? `${s.date.toISOString()}-${get("SUMMARY")?.value ?? ""}`,
          title: unescapeText(get("SUMMARY")?.value ?? "(untitled)").slice(0, 300),
          start: s.date,
          end: end > s.date ? end : new Date(s.date.getTime() + 3600000),
          location: get("LOCATION") ? unescapeText(get("LOCATION")!.value).slice(0, 200) : null,
          allDay: s.allDay,
        };
        const status = get("STATUS")?.value.toUpperCase();
        if (status !== "CANCELLED") {
          const rrule = get("RRULE")?.value;
          const exdates = new Set(
            cur.filter((p) => p.name === "EXDATE")
              .flatMap((p) => p.value.split(",").map((v) => parseDate({ ...p, value: v }, opts.timeZone)?.date.getTime()))
              .filter((t): t is number => t != null),
          );
          const tzid = get("DTSTART")!.params.TZID;
          const tz = tzid && isValidTimeZone(tzid) ? tzid : opts.timeZone;
          const occurrences = rrule ? expand(base, rrule, exdates, opts.windowStart, opts.windowEnd, tz) : [base];
          for (const o of occurrences) if (o.end >= opts.windowStart && o.start <= opts.windowEnd) events.push(o);
        }
      }
      cur = null;
    } else if (cur) {
      const p = parseLine(line);
      if (p) cur.push(p);
    }
  }
  return events.sort((a, b) => a.start.getTime() - b.start.getTime());
}
