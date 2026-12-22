import type { ResourceStatus, ResourceType } from "../data/types";
import { skillsMentioned } from "../skills/names";
import { resourceSchema } from "../validation";
import type { ResourceInput } from "./csv";

// Turns a plain list (pasted text, or text taken from a document) into
// resource drafts. It only reorganises what is written: nothing is looked up
// or made up, and the user reviews every row before it is saved.

const URL_RE = /https?:\/\/[^\s<>()[\]"']+/i;
const MD_LINK_RE = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/i;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}
const isHost = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

function detectType(url: string | null, text: string): { type: ResourceType; provider: string | null } {
  const host = url ? hostOf(url) : "";
  if (isHost(host, "udemy.com")) return { type: "udemy", provider: "Udemy" };
  if (isHost(host, "youtube.com") || host === "youtu.be") return { type: "youtube", provider: "YouTube" };
  if (isHost(host, "github.com")) return { type: "github", provider: "GitHub" };
  if (url && /\.pdf($|[?#])/i.test(url)) return { type: "pdf", provider: null };
  if (/^(docs|developer|devdocs)\./.test(host)) return { type: "documentation", provider: null };
  const word = (re: RegExp) => re.test(text);
  if (word(/\budemy\b/i)) return { type: "udemy", provider: "Udemy" };
  if (word(/\byoutube\b/i)) return { type: "youtube", provider: "YouTube" };
  if (word(/\b(book|textbook|ebook|\d+(st|nd|rd|th) (ed\.?|edition))\b/i)) return { type: "book", provider: null };
  if (word(/\b(documentation|docs)\b/i)) return { type: "documentation", provider: null };
  if (word(/\.pdf\b/i)) return { type: "pdf", provider: null };
  if (url || word(/\b(course|specialization|tutorial)\b/i)) return { type: "online", provider: null };
  return { type: "other", provider: null };
}

const STATUS_WORDS: [RegExp, ResourceStatus][] = [
  [/^(done|completed?|finished|read)$/i, "completed"],
  [/^(in[ -]progress|started|reading|watching|ongoing|current)$/i, "in_progress"],
  [/^(not started|to ?do|unread|planned)$/i, "not_started"],
  [/^(paused|on hold)$/i, "paused"],
];

function parseLine(raw: string): ResourceInput | null {
  let line = raw.trim();
  let status: ResourceStatus | null = null;
  let progress: number | null = null;

  const box = line.match(/^(?:[-*+•]\s*)?\[([ xX])\]\s+/);
  if (box) {
    if (box[1].toLowerCase() === "x") status = "completed";
    line = line.slice(box[0].length);
  }
  line = line.replace(/^(?:[-*+•▪◦‣–—]\s+|\(?\d{1,3}[.)]\s+)/, "").replace(/(\*\*|__|`)/g, "").trim();

  let url: string | null = null;
  const md = line.match(MD_LINK_RE);
  if (md) {
    url = md[2];
    line = line.replace(md[0], md[1]);
  } else {
    const m = line.match(URL_RE);
    if (m) {
      url = m[0].replace(/[.,;:!?]+$/, "");
      line = line.replace(url, " ");
    }
  }

  const pct = line.match(/[([]?\s*\b(\d{1,3})\s*%(?:\s*(?:done|complete|completed|finished|read|watched))?\s*[)\]]?/i);
  if (pct && Number(pct[1]) <= 100) {
    progress = Number(pct[1]);
    line = line.replace(pct[0], " ");
  }
  // A status only counts when it stands alone, in brackets or after the last separator.
  const tail = line.match(/(?:\(([^()]+)\)|\[([^[\]]+)\]|(?:\s[-–—|:,]\s*|,\s*)([^-–—|:,()[\]]+))\s*[-–—|:,]*\s*$/);
  const tailWord = (tail?.[1] ?? tail?.[2] ?? tail?.[3] ?? "").trim();
  const known = STATUS_WORDS.find(([re]) => re.test(tailWord));
  if (tail && known) {
    status = known[1];
    line = line.slice(0, tail.index);
  }

  line = line.replace(/\(\s*\)|\[\s*\]|<\s*>/g, " ").replace(/\s+/g, " ").replace(/^[\s\-–—|:,]+|[\s\-–—|:,]+$/g, "");
  let provider: string | null = null;
  const by = line.match(/^(.{2,}?)\s+by\s+([\p{Lu}][^,;|]{1,80})$/u);
  const name = (by ? by[1] : line).replace(/[\s,;|–—-]+$/, "") || (url ? url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "") : "");
  if (by) provider = by[2].trim();
  if (!/[\p{L}\p{N}]/u.test(name)) return null;

  const detected = detectType(url, raw);
  const finalProgress = status === "completed" ? 100 : progress ?? 0;
  const res = resourceSchema.safeParse({
    name: name.slice(0, 300), url, provider: provider ?? detected.provider, type: detected.type, category: null,
    related_skills: skillsMentioned(name), progress: finalProgress, estimated_remaining_hours: null,
    status: status ?? (finalProgress === 100 ? "completed" : finalProgress > 0 ? "in_progress" : "not_started"), owned: true, notes: null,
  });
  return res.success ? res.data : null;
}

export interface Draft {
  resource: ResourceInput;
  /** Preselected in the preview. Prose and headings are offered, but not ticked. */
  likely: boolean;
}

const MAX_DRAFTS = 300;
const LIST_ITEM = /^\s*([-*+•▪◦‣]\s+|\(?\d{1,3}[.)]\s+|[-*+•]?\s*\[[ xX]\]\s+)/;

export function parseResourceList(text: string): Draft[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim() !== "");
  const hasList = lines.some((l) => LIST_ITEM.test(l));
  const out: Draft[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    if (/^\s*#{1,6}\s/.test(line)) continue; // Markdown heading
    const item = LIST_ITEM.test(line);
    const hasUrl = URL_RE.test(line);
    const resource = parseLine(line);
    if (!resource) continue;
    const key = resource.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const prose = !item && !hasUrl && (resource.name.length > 120 || /[.!?]$/.test(line.trim()) || /:$/.test(line.trim()));
    out.push({ resource, likely: !prose && (item || hasUrl || !hasList) });
    if (out.length >= MAX_DRAFTS) break;
  }
  return out;
}

/** A draft for the document itself. MentorOS keeps the entry, not the file. */
export function fileAsResource(fileName: string): ResourceInput {
  const name = fileName.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim() || fileName;
  return resourceSchema.parse({
    name: name.slice(0, 300), url: null, provider: null, type: /\.pdf$/i.test(fileName) ? "pdf" : "other", category: null,
    related_skills: skillsMentioned(name), progress: 0, estimated_remaining_hours: null, status: "not_started", owned: true, notes: null,
  });
}
