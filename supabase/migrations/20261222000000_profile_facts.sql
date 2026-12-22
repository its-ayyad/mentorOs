-- Conversation-first profile.
-- Each row is one thing MentorOS knows about the user, with its provenance:
--   basis = 'stated'    the user said it (self-reported, never treated as proof)
--   basis = 'observed'  shown by an assessment, project or practice; needs evidence
-- Skill levels are deliberately not stored here: levels only come from
-- skill_assessments, so an unassessed skill stays "Not assessed".
create table public.profile_facts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category text not null check (category in ('background','experience','skill','project','ambition','priority',
                                             'commitment','interest','preference','constraint','strength','challenge','other')),
  content text not null check (char_length(content) between 1 and 1000),
  basis text not null default 'stated' check (basis in ('stated','observed')),
  source text not null default 'conversation'
    check (source in ('conversation','assessment','project','practice','app')),
  skill_key text,
  evidence text,
  evidence_url text,
  status text not null default 'active' check (status in ('active','archived')),
  -- Set when a mentor assessment has reviewed this piece of evidence.
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profile_facts_observed_needs_evidence
    check (basis = 'stated' or evidence is not null or evidence_url is not null)
);
create index profile_facts_user_idx on public.profile_facts (user_id, status, category);

create trigger profile_facts_updated_at before update on public.profile_facts
  for each row execute function public.set_updated_at();

alter table public.profile_facts enable row level security;
create policy profile_facts_select_own on public.profile_facts
  for select to authenticated using ((select auth.uid()) = user_id);
create policy profile_facts_insert_own on public.profile_facts
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy profile_facts_update_own on public.profile_facts
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy profile_facts_delete_own on public.profile_facts
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.profile_facts from anon;
grant select, insert, update, delete on public.profile_facts to authenticated;
grant all on public.profile_facts to service_role;
