-- Make table permissions explicit instead of relying on the project's defaults,
-- which differ between Supabase projects:
--   * Some projects grant every privilege on new tables automatically, including
--     TRUNCATE, which Row Level Security does not filter.
--   * Newer projects may grant nothing, which would stop the server
--     (service_role) from reading tokens and sending reminders.
-- Changes permissions only: no policies and no data. Safe to run more than once.
do $$
declare t text;
begin
  foreach t in array array['profiles','goals','goal_progress','resources','tasks','skill_assessments',
                           'coding_attempts','calendar_events','checkins','plan_blocks','schedule_proposals',
                           'learning_sessions','activity_logs','reviews','push_subscriptions',
                           'notification_log','api_tokens','profile_facts']
  loop
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated, service_role', t);
  end loop;
end;
$$;

-- Trigger functions run from their triggers only; nobody needs to call them.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;
alter function public.set_updated_at() set search_path = '';
