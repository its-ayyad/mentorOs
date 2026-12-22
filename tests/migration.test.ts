// Runs the real Supabase migration inside PGlite (Postgres compiled to WASM)
// with a minimal stand-in for Supabase's `auth` schema, then checks that
// Row Level Security isolates users from each other.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";

const AUTH_STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
`;

let db: PGlite;

async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${userId}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(AUTH_STUB);
  const dir = join(__dirname, "..", "supabase", "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(dir, file), "utf8"));
  }
  await db.exec(`insert into auth.users (id, email) values ('${ALICE}', 'a@example.test'), ('${BOB}', 'b@example.test');`);
}, 60_000);

describe("database migration", () => {
  it("creates a profile row for each new auth user", async () => {
    const res = await db.query<{ n: number }>("select count(*)::int as n from public.profiles");
    expect(res.rows[0].n).toBe(2);
  });

  it("enables RLS on every public table", async () => {
    const res = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'`,
    );
    expect(res.rows.length).toBeGreaterThanOrEqual(18);
    for (const row of res.rows) expect(row.relrowsecurity, row.relname).toBe(true);
  });

  it("isolates goals between users", async () => {
    await asUser(ALICE, () => db.query(`insert into public.goals (title, level) values ('Alice goal', 'annual')`));
    await asUser(BOB, () => db.query(`insert into public.goals (title, level) values ('Bob goal', 'annual')`));

    const aliceSees = await asUser(ALICE, () => db.query<{ title: string }>("select title from public.goals"));
    expect(aliceSees.rows.map((r) => r.title)).toEqual(["Alice goal"]);

    // Bob cannot update or delete Alice's goal.
    await asUser(BOB, () => db.query(`update public.goals set title = 'hacked' where title = 'Alice goal'`));
    await asUser(BOB, () => db.query(`delete from public.goals where title = 'Alice goal'`));
    const after = await db.query<{ title: string }>("select title from public.goals where user_id = $1", [ALICE]);
    expect(after.rows.map((r) => r.title)).toEqual(["Alice goal"]);
  });

  it("rejects inserting rows owned by someone else", async () => {
    await expect(
      asUser(BOB, () => db.query(`insert into public.resources (user_id, name) values ('${ALICE}', 'sneaky')`)),
    ).rejects.toThrow(/row-level security/);
  });

  it("prevents linking a task to another user's goal", async () => {
    const goal = await db.query<{ id: string }>("select id from public.goals where user_id = $1", [ALICE]);
    await expect(
      asUser(BOB, () => db.query(`insert into public.tasks (title, goal_id) values ('t', '${goal.rows[0].id}')`)),
    ).rejects.toThrow(/foreign key/);
  });

  it("anonymous role cannot read anything", async () => {
    await db.exec("set role anon");
    try {
      await expect(db.query("select * from public.goals")).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
  });

  it("keeps the child row when a parent goal is deleted (parent_id set null)", async () => {
    await asUser(ALICE, async () => {
      const p = await db.query<{ id: string }>(`insert into public.goals (title, level) values ('Parent', 'long_term') returning id`);
      await db.query(`insert into public.goals (title, level, parent_id) values ('Child', 'annual', $1)`, [p.rows[0].id]);
      await db.query(`delete from public.goals where id = $1`, [p.rows[0].id]);
      const child = await db.query<{ parent_id: string | null; user_id: string }>(
        `select parent_id, user_id from public.goals where title = 'Child'`,
      );
      expect(child.rows[0].parent_id).toBeNull();
      expect(child.rows[0].user_id).toBe(ALICE);
    });
  });

  it("isolates profile facts and requires evidence for observed ones", async () => {
    await asUser(ALICE, () => db.query(`insert into public.profile_facts (category, content) values ('background', 'Alice fact')`));
    const bobSees = await asUser(BOB, () => db.query("select * from public.profile_facts"));
    expect(bobSees.rows).toEqual([]);
    await expect(
      asUser(BOB, () => db.query(`insert into public.profile_facts (user_id, category, content) values ('${ALICE}', 'other', 'sneaky')`)),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asUser(ALICE, () => db.query(`insert into public.profile_facts (category, content, basis) values ('strength', 'claim', 'observed')`)),
    ).rejects.toThrow(/observed_needs_evidence/);
  });

  it("deleting an auth user cascades all their data", async () => {
    await db.query(`delete from auth.users where id = $1`, [BOB]);
    const res = await db.query<{ n: number }>("select count(*)::int as n from public.goals where user_id = $1", [BOB]);
    expect(res.rows[0].n).toBe(0);
  });
});
