// Tests key handling and the SQL in supabase/verify. The SQL must pass on a good
// database and, just as important, notice a broken one. This says nothing about
// a real Supabase project: run the files there.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { supabasePublicConfig } from "@/lib/env";
import { supabaseSecretKey } from "@/lib/env.server";
import { leakedKeyVariables, supabaseKeyKind } from "@/lib/supabase/keys";

const legacy = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.TEST`;

describe("Supabase keys", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("recognises new and legacy keys", () => {
    expect(supabaseKeyKind("sb_publishable_TEST")).toBe("public");
    expect(supabaseKeyKind("sb_secret_TEST")).toBe("elevated");
    expect(supabaseKeyKind(legacy("anon"))).toBe("public");
    expect(supabaseKeyKind(legacy("service_role"))).toBe("elevated");
    expect(supabaseKeyKind("eyJ.not-json.x")).toBe("unknown");
  });

  it("prefers SUPABASE_SECRET_KEY and falls back to the legacy variable, also when left empty", () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_TEST");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", legacy("service_role"));
    expect(supabaseSecretKey()).toBe("sb_secret_TEST");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    expect(supabaseSecretKey()).toBe(legacy("service_role"));
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(supabaseSecretKey()).toBeNull();
  });

  it("ignores a public key pasted into the secret variable", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_publishable_TEST");
    expect(supabaseSecretKey()).toBeNull();
  });

  it("falls back to the legacy anon key when the publishable key is empty", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", legacy("anon"));
    expect(supabasePublicConfig()?.key).toBe(legacy("anon"));
  });

  it("detects an elevated key in any public variable", () => {
    expect(leakedKeyVariables({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_TEST", SUPABASE_SECRET_KEY: "sb_secret_TEST" })).toEqual([]);
    expect(leakedKeyVariables({ NEXT_PUBLIC_OOPS: " sb_secret_TEST", NEXT_PUBLIC_SUPABASE_ANON_KEY: legacy("service_role") })).toEqual([
      "NEXT_PUBLIC_OOPS", "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    ]);
  });
});

const root = join(__dirname, "..", "supabase");
const sql = (path: string) => readFileSync(join(root, path), "utf8");
const migrations = readdirSync(join(root, "migrations")).sort();
type Row = { result: string; table_name?: string; check_name?: string; problems?: string; notes?: string; detail?: string };

/** `autoGrants` copies projects where new objects are open to every role by default. */
async function database(autoGrants: boolean, files = migrations) {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create role supabase_auth_admin nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role, supabase_auth_admin;
    grant insert, select on auth.users to supabase_auth_admin;
    ${autoGrants ? `alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
                    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;` : ""}`);
  for (const f of files) await db.exec(sql(`migrations/${f}`));
  // Signing up happens as Supabase's auth role, which must still fire the profile trigger.
  await db.exec(`
    set role supabase_auth_admin;
    insert into auth.users (id, created_at) values
      ('11111111-1111-4111-8111-111111111111', '2026-01-01'), ('22222222-2222-4222-8222-222222222222', '2026-01-02');
    reset role;
    insert into public.goals (user_id, title, level) select id, 'TEST', 'annual' from auth.users;
    insert into public.tasks (user_id, title) select id, 'TEST' from auth.users;`);
  return db;
}
const run = async (db: PGlite, file: string) => (await db.exec(sql(`verify/${file}`))).at(-1)!.rows as Row[];
const failing = (rows: Row[]) => rows.filter((r) => r.result !== "PASS").map((r) => `${r.table_name ?? r.check_name}: ${r.problems ?? r.notes ?? r.detail}`);
const FILES = ["1_tables.sql", "2_other_objects.sql", "3_behaviour.sql"];

describe.each([["with automatic grants", true], ["without automatic grants", false]])("verification SQL on a project %s", (_, autoGrants) => {
  it("passes after all migrations, changes nothing, and can be repeated", async () => {
    const db = await database(autoGrants);
    await db.exec(sql("migrations/20261223000000_explicit_grants.sql")); // repeatable
    const snapshot = async () => (await db.query("select g.*, g.xmin::text from public.goals g order by id")).rows;
    const before = await snapshot();
    for (let i = 0; i < 2; i++) for (const f of FILES) expect(failing(await run(db, f)), f).toEqual([]);
    expect(await run(db, "1_tables.sql")).toHaveLength(18);
    expect(await run(db, "3_behaviour.sql")).toHaveLength(18);
    expect(await snapshot()).toEqual(before);
    expect((await db.query<{ u: string }>("select current_user as u")).rows[0].u).toBe("postgres");
    // updated_at still works for a signed-in user although the function can't be called directly.
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
      update public.goals set title = 'changed'; reset role;`);
    expect((await db.query<{ n: number }>("select count(*)::int n from public.goals where title = 'changed' and updated_at > created_at")).rows[0].n).toBe(1);
  }, 60_000);
});

describe("verification SQL finds problems", () => {
  it("reports what is left to do when only the first migration was run", async () => {
    const open = await database(true, migrations.slice(0, 1));
    const a = failing(await run(open, "1_tables.sql"));
    expect(a.find((r) => r.startsWith("profile_facts"))).toMatch(/missing/);
    expect(a.find((r) => r.startsWith("goals"))).toBe("goals: authenticated has extra permissions (run 20261223000000_explicit_grants.sql)");
    expect(failing(await run(open, "3_behaviour.sql"))).toEqual([]); // rows are already isolated
    const closed = await database(false, migrations.slice(0, 1));
    expect(failing(await run(closed, "1_tables.sql")).find((r) => r.startsWith("goals"))).toMatch(/^goals: server key lacks access/);
  }, 60_000);

  it("notices RLS off, open policies, anon access and exposed views", async () => {
    const db = await database(false);
    await db.exec(`
      alter table public.goals disable row level security;
      create policy oops on public.tasks for select to authenticated using (true);
      drop policy reviews_delete_own on public.reviews;
      grant select on public.resources to anon;
      create view public.leak as select * from public.goals;`);
    const tables = failing(await run(db, "1_tables.sql")).join("\n");
    expect(tables).toMatch(/goals: RLS IS OFF/);
    expect(tables).toMatch(/tasks: unexpected policy for: SELECT; more than 4 policies/);
    expect(tables).toMatch(/reviews: missing owner-only policies \(3 of 4\)/);
    expect(tables).toMatch(/resources: anon has table permissions/);
    expect(failing(await run(db, "2_other_objects.sql")).join()).toMatch(/views.*leak/);
    const behaviour = failing(await run(db, "3_behaviour.sql")).join("\n");
    expect(behaviour).toMatch(/goals: a stranger can read 2 rows; a stranger can change rows; a stranger can delete rows; a stranger can insert rows for someone else/);
    expect(behaviour).toMatch(/tasks: a stranger can read 2 rows; the first account sees 2 rows but owns 1/);
    expect(behaviour).toMatch(/resources: anon can query the table/);
    expect((await db.query<{ n: number }>("select count(*)::int n from public.goals")).rows[0].n).toBe(2); // attempts were undone
  }, 60_000);
});
