import type { Resource } from "../data/types";

const name = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, " ").trim();

function url(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    // Query strings identify YouTube videos and playlists, but are tracking noise elsewhere.
    const query = /(^|\.)youtube\.com$/.test(u.hostname) ? u.search : "";
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${query}`.toLowerCase();
  } catch {
    return null;
  }
}

/** The resource that already has this name or link, if any. */
export function findDuplicate<T extends Pick<Resource, "name" | "url">>(known: T[], r: { name?: string; url?: string | null }): T | undefined {
  const n = name(r.name ?? "");
  const u = url(r.url);
  return known.find((k) => (n !== "" && name(k.name) === n) || (u !== null && url(k.url) === u));
}
