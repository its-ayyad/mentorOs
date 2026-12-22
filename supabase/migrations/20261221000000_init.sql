-- MentorOS initial schema
-- Every user-owned table carries user_id and is protected by Row Level Security:
-- a signed-in user can only see and change their own rows.


-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profile (one row per user)
-- ---------------------------------------------------------------------------
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  timezone text not null default 'Asia/Amman',
  onboarding_completed boolean not null default false,
  answers jsonb not null default '{}'::jsonb,
  planner_prefs jsonb not null default '{}'::jsonb,
  notification_prefs jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Create the profile row automatically when a user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Goals
-- ---------------------------------------------------------------------------
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text,
  level text not null check (level in ('long_term','annual','quarterly','monthly','weekly')),
  parent_id uuid,
  priority smallint not null default 2 check (priority between 1 and 4),
  deadline date,
  success_criteria text,
  metric_target numeric,
  metric_current numeric,
  metric_unit text,
  status text not null default 'active'
    check (status in ('not_started','active','on_track','at_risk','blocked','completed','abandoned')),
  progress smallint not null default 0 check (progress between 0 and 100),
  related_skills text[] not null default '{}',
  related_projects text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (parent_id, user_id) references public.goals (id, user_id) on delete set null (parent_id)
);
create index goals_user_idx on public.goals (user_id, level);

create table public.goal_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid not null,
  progress smallint not null check (progress between 0 and 100),
  metric_value numeric,
  status text,
  note text,
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete cascade
);
create index goal_progress_goal_idx on public.goal_progress (goal_id, recorded_at);

-- ---------------------------------------------------------------------------
-- Resources
-- ---------------------------------------------------------------------------
create table public.resources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 300),
  url text,
  provider text,
  type text not null default 'other'
    check (type in ('udemy','book','youtube','documentation','pdf','github','project','online','other')),
  category text,
  related_skills text[] not null default '{}',
  progress smallint not null default 0 check (progress between 0 and 100),
  estimated_remaining_hours numeric check (estimated_remaining_hours is null or estimated_remaining_hours >= 0),
  status text not null default 'not_started'
    check (status in ('not_started','in_progress','completed','paused','dropped')),
  owned boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index resources_user_idx on public.resources (user_id, status);

-- ---------------------------------------------------------------------------
-- Tasks
-- ---------------------------------------------------------------------------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  notes text,
  goal_id uuid,
  priority smallint not null default 2 check (priority between 1 and 4),
  due_date date,
  estimated_minutes integer check (estimated_minutes is null or estimated_minutes between 5 and 720),
  category text not null default 'study'
    check (category in ('study','practice','career','university','personal','other')),
  status text not null default 'todo' check (status in ('todo','in_progress','done','cancelled')),
  completed_at timestamptz,
  source text not null default 'app' check (source in ('app','claude')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete set null (goal_id)
);
create index tasks_user_idx on public.tasks (user_id, status, due_date);

-- ---------------------------------------------------------------------------
-- Skill assessments
-- source distinguishes self-reported knowledge from demonstrated knowledge.
-- ---------------------------------------------------------------------------
create table public.skill_assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  skill_key text not null,
  source text not null check (source in ('self_report','quiz','practical','claude_mentor')),
  level numeric(3,1) not null check (level between 0 and 5),
  score integer,
  max_score integer,
  strengths text[] not null default '{}',
  weaknesses text[] not null default '{}',
  evidence_url text,
  notes text,
  details jsonb not null default '{}'::jsonb,
  assessed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index skill_assessments_user_idx on public.skill_assessments (user_id, skill_key, assessed_at);

-- ---------------------------------------------------------------------------
-- Coding trainer
-- ---------------------------------------------------------------------------
create table public.coding_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  problem_url text,
  source text not null default 'other'
    check (source in ('codeforces','leetcode','atcoder','cses','hackerrank','kattis','spoj','custom','other')),
  problem_ref text,
  title text not null check (char_length(title) between 1 and 300),
  verified boolean not null default false,
  difficulty text,
  rating integer,
  topics text[] not null default '{}',
  time_spent_minutes integer check (time_spent_minutes is null or time_spent_minutes >= 0),
  solved boolean not null default false,
  solved_independently boolean not null default false,
  hints_used integer not null default 0 check (hints_used >= 0),
  language text,
  solution text,
  time_complexity text,
  space_complexity text,
  mistakes text,
  mistake_categories text[] not null default '{}',
  learned text,
  attempted_at timestamptz not null default now(),
  resolve_status text not null default 'not_needed'
    check (resolve_status in ('not_needed','pending','success','failed')),
  next_review_date date,
  review_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index coding_attempts_user_idx on public.coding_attempts (user_id, attempted_at);

-- ---------------------------------------------------------------------------
-- Calendar mirror (MentorOS never writes to Google; this is a local copy)
-- ---------------------------------------------------------------------------
create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location text,
  kind text not null default 'event' check (kind in ('class','appointment','event','commitment')),
  source text not null default 'manual' check (source in ('manual','ics','claude_connector','google_api')),
  external_id text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (user_id, source, external_id)
);
create index calendar_events_user_idx on public.calendar_events (user_id, starts_at);

-- ---------------------------------------------------------------------------
-- Daily planning
-- ---------------------------------------------------------------------------
create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  energy smallint not null check (energy between 1 and 5),
  available_start text not null,
  available_end text not null,
  available_hours numeric,
  priorities text,
  new_commitments text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date)
);

create table public.plan_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  title text not null,
  category text not null
    check (category in ('study','practice','career','university','break','personal','commitment')),
  task_id uuid,
  goal_id uuid,
  resource_id uuid,
  fixed boolean not null default false,
  status text not null default 'planned' check (status in ('planned','done','skipped')),
  position integer not null default 0,
  source text not null default 'generator' check (source in ('generator','manual','claude_proposal')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at),
  unique (id, user_id),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete set null (task_id),
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete set null (goal_id),
  foreign key (resource_id, user_id) references public.resources (id, user_id) on delete set null (resource_id)
);
create index plan_blocks_user_idx on public.plan_blocks (user_id, date, position);

-- Changes proposed by Claude through MCP. They never apply themselves:
-- the user approves or rejects each one in the app.
create table public.schedule_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  summary text not null,
  blocks jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  source text not null default 'claude',
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Activity log (voluntary self-reporting only)
-- ---------------------------------------------------------------------------
create table public.learning_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  started_at timestamptz not null default now(),
  duration_minutes integer not null check (duration_minutes between 1 and 1440),
  kind text not null default 'study' check (kind in ('study','practice','focus','break','other')),
  title text,
  skill_key text,
  resource_id uuid,
  goal_id uuid,
  task_id uuid,
  plan_block_id uuid, -- set when the session was logged by completing a planned block
  productivity smallint check (productivity is null or productivity between 1 and 5),
  notes text,
  source text not null default 'app' check (source in ('app','claude')),
  created_at timestamptz not null default now(),
  foreign key (resource_id, user_id) references public.resources (id, user_id) on delete set null (resource_id),
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete set null (goal_id),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete set null (task_id),
  foreign key (plan_block_id, user_id) references public.plan_blocks (id, user_id) on delete set null (plan_block_id)
);
create index learning_sessions_user_idx on public.learning_sessions (user_id, started_at);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('productivity_note','missed_commitment','win','distraction')),
  content text not null,
  created_at timestamptz not null default now()
);
create index activity_logs_user_idx on public.activity_logs (user_id, date);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  period text not null check (period in ('daily','weekly','monthly')),
  period_start date not null,
  rating smallint check (rating is null or rating between 1 and 5),
  wins text,
  challenges text,
  lessons text,
  next_focus text,
  stats jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, period, period_start)
);

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  last_success_at timestamptz,
  failure_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notification_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null,
  dedupe_key text not null,
  title text,
  body text,
  delivered integer not null default 0,
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

-- ---------------------------------------------------------------------------
-- Personal access tokens for the MentorOS MCP connector.
-- Only a SHA-256 hash is stored; the plaintext is shown once at creation.
-- ---------------------------------------------------------------------------
create table public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  token_hash text not null unique,
  token_prefix text not null,
  scopes text[] not null default '{read}',
  last_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['profiles','goals','resources','tasks','coding_attempts','calendar_events',
                           'checkins','plan_blocks','reviews','push_subscriptions']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
                   t || '_updated_at', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security: owner-only access on every table
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['profiles','goals','goal_progress','resources','tasks','skill_assessments',
                           'coding_attempts','calendar_events','checkins','plan_blocks','schedule_proposals',
                           'learning_sessions','activity_logs','reviews','push_subscriptions',
                           'notification_log','api_tokens']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)',
                   t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)',
                   t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
                   t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)',
                   t || '_delete_own', t);
  end loop;
end;
$$;

-- Anonymous visitors get nothing; signed-in users get table access filtered by RLS.
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
