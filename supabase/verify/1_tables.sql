-- MentorOS security check 1 of 3: tables, RLS, policies and permissions.
-- READ-ONLY. Paste into the Supabase SQL Editor and run.
-- Every row should say PASS. `problems` explains any that don't.
with expected(table_name) as (
  select unnest(array['profiles','goals','goal_progress','resources','tasks','skill_assessments',
                      'coding_attempts','calendar_events','checkins','plan_blocks','schedule_proposals',
                      'learning_sessions','activity_logs','reviews','push_subscriptions',
                      'notification_log','api_tokens','profile_facts'])
),
actual as (
  select c.oid, c.relname::text as table_name, c.relrowsecurity as rls
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p')
),
pol as (
  select tablename::text as table_name, cmd, permissive, roles::text[] as roles,
         -- Whitespace and case removed, so only the meaning is compared.
         lower(regexp_replace(coalesce(qual, ''), '\s', '', 'g')) as using_expr,
         lower(regexp_replace(coalesce(with_check, ''), '\s', '', 'g')) as check_expr
  from pg_policies where schemaname = 'public'
),
judged as (
  select *,
    permissive = 'PERMISSIVE' and roles = array['authenticated']
    and using_expr = case when cmd = 'INSERT' then '' else own end
    and check_expr = case when cmd in ('INSERT','UPDATE') then own else '' end as ok
  from pol cross join (select '((selectauth.uid()asuid)=user_id)'::text as own) o
),
summary as (
  select table_name, count(*) as total,
         count(distinct cmd) filter (where ok and cmd in ('SELECT','INSERT','UPDATE','DELETE')) as good,
         string_agg(cmd, ', ' order by cmd) filter (where not ok) as unexpected
  from judged group by table_name
),
report as (
  select coalesce(e.table_name, a.table_name) as table_name,
         a.rls as rls_enabled,
         coalesce(s.good, 0) as owner_only_policies,
         concat_ws('; ',
           case when a.oid is null then 'table is missing: a migration has not been run' end,
           case when e.table_name is null then 'not a MentorOS table: review it yourself' end,
           case when not a.rls then 'RLS IS OFF' end,
           case when e.table_name is not null and a.oid is not null and coalesce(s.good, 0) < 4
                then 'missing owner-only policies (' || coalesce(s.good, 0) || ' of 4)' end,
           case when s.unexpected is not null then 'unexpected policy for: ' || s.unexpected end,
           case when e.table_name is not null and s.total > 4 then 'more than 4 policies' end,
           case when a.oid is not null and has_table_privilege('anon', a.oid,
                       'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
                then 'anon has table permissions' end,
           case when e.table_name is not null and a.oid is not null and not (
                       has_table_privilege('authenticated', a.oid, 'SELECT') and has_table_privilege('authenticated', a.oid, 'INSERT')
                   and has_table_privilege('authenticated', a.oid, 'UPDATE') and has_table_privilege('authenticated', a.oid, 'DELETE'))
                then 'signed-in users lack a permission the app needs' end,
           case when a.oid is not null and has_table_privilege('authenticated', a.oid, 'TRUNCATE, REFERENCES, TRIGGER')
                then 'authenticated has extra permissions (run 20261223000000_explicit_grants.sql)' end,
           case when e.table_name is not null and a.oid is not null and not (
                       has_table_privilege('service_role', a.oid, 'SELECT') and has_table_privilege('service_role', a.oid, 'INSERT')
                   and has_table_privilege('service_role', a.oid, 'UPDATE') and has_table_privilege('service_role', a.oid, 'DELETE'))
                then 'server key lacks access (run 20261223000000_explicit_grants.sql)' end
         ) as problems
  from expected e
  full join actual a using (table_name)
  left join summary s using (table_name)
)
select case when problems = '' then 'PASS' else 'CHECK' end as result,
       table_name, rls_enabled, owner_only_policies, problems
from report
order by problems = '', table_name;
