import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NotFoundError, type NewRow, type Query, type Repo, type Row } from "./repo";
import type { TableName } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

function applyFilters(builder: any, userId: string, q: Query = {}) {
  let b = builder.eq("user_id", userId);
  for (const [k, v] of Object.entries(q.eq ?? {})) b = v === null ? b.is(k, null) : b.eq(k, v);
  for (const [k, v] of Object.entries(q.neq ?? {})) b = v === null ? b.not(k, "is", null) : b.neq(k, v);
  for (const [k, v] of Object.entries(q.in ?? {})) b = b.in(k, v);
  for (const [k, v] of Object.entries(q.gte ?? {})) b = b.gte(k, v);
  for (const [k, v] of Object.entries(q.lte ?? {})) b = b.lte(k, v);
  for (const [k, v] of Object.entries(q.lt ?? {})) b = b.lt(k, v);
  for (const o of q.order ?? []) b = b.order(o.column, { ascending: o.ascending ?? true, nullsFirst: false });
  if (q.limit != null) b = b.limit(q.limit);
  return b;
}

function check<T>(res: { data: T; error: { message: string } | null }, table: string): T {
  if (res.error) throw new Error(`Database error on ${table}: ${res.error.message}`);
  return res.data;
}

/**
 * Supabase-backed repository. With the user's session client, RLS enforces
 * ownership; the explicit user_id filters are defence in depth and are what
 * keeps the service-role client (used only by the MCP endpoint and cron) scoped
 * to one user.
 */
export function supabaseRepo(client: SupabaseClient, userId: string): Repo {
  const key = (table: TableName) => (table === "profiles" ? "user_id" : "id");
  const repo: Repo = {
    userId,
    kind: "supabase",
    async list(table, q) {
      return check(await applyFilters(client.from(table).select("*"), userId, q), table) as Row<typeof table>[];
    },
    async get(table, id) {
      const res = await client.from(table).select("*").eq("user_id", userId).eq(key(table), id).maybeSingle();
      return check(res, table) as any;
    },
    async insert(table, row) {
      return (await repo.insertMany(table, [row]))[0];
    },
    async insertMany(table, rows) {
      if (!rows.length) return [];
      const payload = rows.map((r) => ({ ...(r as object), user_id: userId }));
      return check(await client.from(table).insert(payload).select("*"), table) as any;
    },
    async update(table, id, patch) {
      const clean = { ...(patch as Record<string, unknown>) };
      delete clean.user_id;
      delete clean.id;
      const res = await client.from(table).update(clean).eq("user_id", userId).eq(key(table), id).select("*").maybeSingle();
      const data = check(res, table);
      if (!data) throw new NotFoundError(table);
      return data as any;
    },
    async upsert(table, row: NewRow<TableName>, onConflict) {
      const res = await client
        .from(table)
        .upsert({ ...(row as object), user_id: userId }, { onConflict: onConflict.join(",") })
        .select("*")
        .single();
      return check(res, table) as any;
    },
    async remove(table, id) {
      check(await client.from(table).delete().eq("user_id", userId).eq(key(table), id), table);
    },
    async removeWhere(table, eq) {
      let b: any = client.from(table).delete().eq("user_id", userId);
      for (const [k, v] of Object.entries(eq)) b = v === null ? b.is(k, null) : b.eq(k, v);
      check(await b, table);
    },
  };
  return repo;
}
