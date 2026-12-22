import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { isDemoMode } from "./env";
import { findLocalTokenByHash, localRepo } from "./data/local";
import { supabaseRepo } from "./data/supabase";
import { createServiceClient } from "./supabase/server";
import type { Repo } from "./data/repo";

export const TOKEN_SCOPES = {
  read: "Read profile, goals, resources, skills, plan and tasks",
  "tasks:write": "Add and update tasks",
  "sessions:write": "Record completed learning sessions",
  "proposals:write": "Propose schedule changes (you approve them in MentorOS)",
  "calendar:write": "Mirror calendar events into MentorOS (never writes to Google)",
  "assessments:write": "Record mentor assessments (stored as source = claude_mentor)",
  "profile:write": "Remember what you tell your mentor and update your profile",
  "goals:write": "Add goals and record progress on them",
  "resources:write": "Add resources to your library and update their progress",
  "practice:write": "Log coding problems you worked on",
  "checkins:write": "Save your daily check-in and reviews",
} as const;
export type Scope = keyof typeof TOKEN_SCOPES;
export const SCOPE_KEYS = Object.keys(TOKEN_SCOPES) as Scope[];

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateToken(): { token: string; hash: string; prefix: string } {
  const token = `mos_${randomBytes(32).toString("base64url")}`;
  return { token, hash: hashToken(token), prefix: token.slice(0, 12) };
}

export interface TokenIdentity {
  tokenId: string;
  userId: string;
  scopes: Scope[];
  repo: Repo;
}

/** Resolves a bearer token to its owner. Returns null for unknown, revoked or expired tokens. */
export async function resolveToken(token: string | null): Promise<TokenIdentity | null> {
  if (!token || !/^mos_[A-Za-z0-9_-]{40,}$/.test(token)) return null;
  const hash = hashToken(token);
  const now = new Date().toISOString();

  if (isDemoMode()) {
    const row = await findLocalTokenByHash(hash);
    if (!row || !safeEqual(row.token_hash, hash) || row.revoked_at || (row.expires_at && row.expires_at < now)) return null;
    const repo = localRepo(row.user_id);
    await repo.update("api_tokens", row.id, { last_used_at: now });
    return { tokenId: row.id, userId: row.user_id, scopes: row.scopes as Scope[], repo };
  }

  const service = createServiceClient();
  if (!service) return null; // MCP needs SUPABASE_SERVICE_ROLE_KEY on the server
  const { data: row } = await service.from("api_tokens").select("*").eq("token_hash", hash).maybeSingle();
  if (!row || !safeEqual(row.token_hash, hash) || row.revoked_at || (row.expires_at && row.expires_at < now)) return null;
  await service.from("api_tokens").update({ last_used_at: now }).eq("id", row.id);
  return { tokenId: row.id, userId: row.user_id, scopes: row.scopes as Scope[], repo: supabaseRepo(service, row.user_id) };
}

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function bearerFrom(req: Request): string | null {
  const h = req.headers.get("authorization");
  const m = h?.match(/^Bearer\s+(\S+)$/i);
  return m?.[1] ?? null;
}
