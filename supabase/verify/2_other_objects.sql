-- MentorOS security check 2 of 3: other ways data could be exposed.
-- READ-ONLY. Every row should say PASS.
select case when ok then 'PASS' else 'CHECK' end as result, check_name, detail
from (
  select 'no views in public (views can bypass RLS)' as check_name,
         count(*) = 0 as ok, coalesce(string_agg(relname, ', '), '') as detail
  from pg_class where relnamespace = 'public'::regnamespace and relkind in ('v','m')
  union all
  select 'no elevated functions callable by anon or signed-in users',
         count(*) = 0, coalesce(string_agg(p.oid::regprocedure::text, ', '), '')
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prosecdef
    and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'))
  union all
  select 'anon and authenticated cannot bypass RLS',
         count(*) = 0, coalesce(string_agg(rolname, ', '), '')
  from pg_roles where rolname in ('anon','authenticated') and (rolbypassrls or rolsuper)
  union all
  select 'every user_id column is required and linked to auth.users',
         count(*) = 0, coalesce(string_agg(c.relname, ', '), '')
  from pg_class c
  join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id' and not a.attisdropped
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    and not (a.attnotnull and exists (
      select 1 from pg_constraint k
      where k.conrelid = c.oid and k.contype = 'f' and k.confrelid = 'auth.users'::regclass and k.conkey = array[a.attnum]))
  union all
  select 'new accounts get a profile (trigger is installed and enabled)',
         count(*) = 1, count(*) || ' trigger(s)'
  from pg_trigger where tgrelid = 'auth.users'::regclass and tgname = 'on_auth_user_created' and tgenabled <> 'D'
  union all
  select 'every account has a profile',
         count(*) = 0, count(*) || ' account(s) without one (the app creates it at first sign-in)'
  from auth.users u where not exists (select 1 from public.profiles p where p.user_id = u.id)
) checks
order by ok, check_name;
