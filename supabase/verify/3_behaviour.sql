-- MentorOS security check 3 of 3: try to break in.
-- For every table this acts as (a) a signed-out visitor, (b) a signed-in stranger
-- and (c) your own account, and tries to read, change, delete and insert rows.
-- NOTHING IS KEPT: each attempt that could write is deliberately aborted, so your
-- data stays as it is. The SQL Editor may still warn that the text contains
-- UPDATE and DELETE. Every row should say PASS.
do $check$
declare
  me text := current_user;
  stranger uuid := gen_random_uuid();
  owner_id uuid;
  t text; n bigint; mine bigint; total bigint; problems text; report jsonb := '[]';
begin
  select id into owner_id from auth.users order by created_at limit 1;

  for t in select relname from pg_class
           where relnamespace = 'public'::regnamespace and relkind = 'r'
             and exists (select 1 from pg_attribute a where a.attrelid = pg_class.oid and a.attname = 'user_id' and not a.attisdropped)
           order by relname
  loop
    problems := '';
    execute format('select count(*), count(*) filter (where user_id = $1) from public.%I', t) into total, mine using owner_id;

    -- (a) Signed-out visitor: must be refused before RLS even applies.
    begin
      perform set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.jwt.claim.sub', '', true);
      execute 'set local role anon';
      execute format('select count(*) from public.%I', t) into n;
      problems := problems || 'anon can query the table; ';
    exception when insufficient_privilege then null;
    end;
    execute format('set local role %I', me);

    -- (b) Signed-in stranger.
    perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true),
            set_config('request.jwt.claim.sub', stranger::text, true);
    begin
      execute 'set local role authenticated';
      execute format('select count(*) from public.%I', t) into n;
      if n > 0 then problems := problems || 'a stranger can read ' || n || ' rows; '; end if;
    exception when insufficient_privilege then problems := problems || 'signed-in users cannot query the table; ';
    end;
    execute format('set local role %I', me);

    begin
      execute 'set local role authenticated';
      execute format('update public.%I set user_id = user_id', t);
      get diagnostics n = row_count;
      raise exception using errcode = 'ZZ001', message = n::text; -- always undo
    exception
      when sqlstate 'ZZ001' then if sqlerrm <> '0' then problems := problems || 'a stranger can change rows; '; end if;
      when insufficient_privilege then problems := problems || 'signed-in users cannot update; ';
    end;
    execute format('set local role %I', me);

    begin
      execute 'set local role authenticated';
      execute format('delete from public.%I', t);
      get diagnostics n = row_count;
      raise exception using errcode = 'ZZ001', message = n::text; -- always undo
    exception
      when sqlstate 'ZZ001' then if sqlerrm <> '0' then problems := problems || 'a stranger can delete rows; '; end if;
      when insufficient_privilege then problems := problems || 'signed-in users cannot delete; ';
    end;
    execute format('set local role %I', me);

    -- Inserting a row for someone else must be stopped by the RLS policy itself.
    begin
      execute 'set local role authenticated';
      execute format('insert into public.%I (user_id) values ($1)', t) using gen_random_uuid();
      raise exception using errcode = 'ZZ001';
    exception
      when insufficient_privilege then null;
      when others then problems := problems || 'a stranger can insert rows for someone else; ';
    end;
    execute format('set local role %I', me);

    -- Control: with their OWN id the policy must let them through. The row is still
    -- rejected afterwards (missing columns, or no such account), so nothing is saved.
    begin
      execute 'set local role authenticated';
      execute format('insert into public.%I (user_id) values ($1)', t) using stranger;
      raise exception using errcode = 'ZZ001';
    exception
      when insufficient_privilege then problems := problems || 'signed-in users cannot insert their own rows; ';
      when others then null;
    end;
    execute format('set local role %I', me);

    -- (c) Your account sees exactly its own rows.
    if owner_id is not null then
      perform set_config('request.jwt.claims', json_build_object('sub', owner_id, 'role', 'authenticated')::text, true),
              set_config('request.jwt.claim.sub', owner_id::text, true);
      begin
        execute 'set local role authenticated';
        execute format('select count(*) from public.%I', t) into n;
        if n <> mine then problems := problems || format('the first account sees %s rows but owns %s; ', n, mine); end if;
      exception when insufficient_privilege then null; -- reported above
      end;
      execute format('set local role %I', me);
    end if;

    report := report || jsonb_build_object('table_name', t, 'rows_in_table', total, 'problems', problems);
  end loop;

  perform set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true),
          set_config('mentoros.report', report::text, true);
end
$check$;

select case when r.problems = '' then 'PASS' else 'CHECK' end as result, r.table_name, r.rows_in_table,
       case when r.problems = '' and r.rows_in_table = 0
            then 'table is empty, so reading, changing and deleting had nothing to act on' else r.problems end as notes
from jsonb_to_recordset(current_setting('mentoros.report')::jsonb) as r(table_name text, rows_in_table bigint, problems text)
order by r.problems = '', r.table_name;
