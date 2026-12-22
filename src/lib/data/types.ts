// Row types mirroring supabase/migrations. Keep the two in sync.

export type GoalLevel = "long_term" | "annual" | "quarterly" | "monthly" | "weekly";
export type GoalStatus = "not_started" | "active" | "on_track" | "at_risk" | "blocked" | "completed" | "abandoned";
export type TaskStatus = "todo" | "in_progress" | "done" | "cancelled";
export type TaskCategory = "study" | "practice" | "career" | "university" | "personal" | "other";
export type BlockCategory = "study" | "practice" | "career" | "university" | "break" | "personal" | "commitment";
export type ResourceType = "udemy" | "book" | "youtube" | "documentation" | "pdf" | "github" | "project" | "online" | "other";
export type ResourceStatus = "not_started" | "in_progress" | "completed" | "paused" | "dropped";
export type AssessmentSource = "self_report" | "quiz" | "practical" | "claude_mentor";
export type FactCategory =
  | "background" | "experience" | "skill" | "project" | "ambition" | "priority" | "commitment" | "interest"
  | "preference" | "constraint" | "strength" | "challenge" | "other";
export type FactSource = "conversation" | "assessment" | "project" | "practice" | "app";
export type ProblemSource =
  | "codeforces" | "leetcode" | "atcoder" | "cses" | "hackerrank" | "kattis" | "spoj" | "custom" | "other";

interface Owned {
  id: string;
  user_id: string;
  created_at: string;
}

export interface Profile {
  user_id: string;
  display_name: string | null;
  timezone: string;
  onboarding_completed: boolean;
  answers: Record<string, unknown>;
  planner_prefs: PlannerPrefs;
  notification_prefs: NotificationPrefs;
  created_at: string;
  updated_at: string;
}

export interface PlannerPrefs {
  day_start?: string;
  day_end?: string;
  session_minutes?: number;
  break_minutes?: number;
}

export interface NotificationPrefs {
  enabled?: boolean;
  morning_time?: string;
  evening_time?: string;
  checkin_time?: string;
  upcoming_lead_minutes?: number;
  types?: Partial<Record<"morning" | "upcoming" | "study" | "checkin" | "evening", boolean>>;
}

export interface Goal extends Owned {
  title: string;
  description: string | null;
  level: GoalLevel;
  parent_id: string | null;
  priority: number;
  deadline: string | null;
  success_criteria: string | null;
  metric_target: number | null;
  metric_current: number | null;
  metric_unit: string | null;
  status: GoalStatus;
  progress: number;
  related_skills: string[];
  related_projects: string[];
  updated_at: string;
}

export interface GoalProgress extends Owned {
  goal_id: string;
  progress: number;
  metric_value: number | null;
  status: string | null;
  note: string | null;
  recorded_at: string;
}

export interface Resource extends Owned {
  name: string;
  url: string | null;
  provider: string | null;
  type: ResourceType;
  category: string | null;
  related_skills: string[];
  progress: number;
  estimated_remaining_hours: number | null;
  status: ResourceStatus;
  owned: boolean;
  notes: string | null;
  updated_at: string;
}

export interface Task extends Owned {
  title: string;
  notes: string | null;
  goal_id: string | null;
  priority: number;
  due_date: string | null;
  estimated_minutes: number | null;
  category: TaskCategory;
  status: TaskStatus;
  completed_at: string | null;
  source: "app" | "claude";
  updated_at: string;
}

export interface SkillAssessment extends Owned {
  skill_key: string;
  source: AssessmentSource;
  level: number;
  score: number | null;
  max_score: number | null;
  strengths: string[];
  weaknesses: string[];
  evidence_url: string | null;
  notes: string | null;
  details: Record<string, unknown>;
  assessed_at: string;
}

/** One thing known about the user. "stated" is self-reported; "observed" carries evidence. */
export interface ProfileFact extends Owned {
  category: FactCategory;
  content: string;
  basis: "stated" | "observed";
  source: FactSource;
  skill_key: string | null;
  evidence: string | null;
  evidence_url: string | null;
  status: "active" | "archived";
  reviewed_at: string | null;
  updated_at: string;
}

export interface CodingAttempt extends Owned {
  problem_url: string | null;
  source: ProblemSource;
  problem_ref: string | null;
  title: string;
  verified: boolean;
  difficulty: string | null;
  rating: number | null;
  topics: string[];
  time_spent_minutes: number | null;
  solved: boolean;
  solved_independently: boolean;
  hints_used: number;
  language: string | null;
  solution: string | null;
  time_complexity: string | null;
  space_complexity: string | null;
  mistakes: string | null;
  mistake_categories: string[];
  learned: string | null;
  attempted_at: string;
  resolve_status: "not_needed" | "pending" | "success" | "failed";
  next_review_date: string | null;
  review_count: number;
  updated_at: string;
}

export interface CalendarEvent extends Owned {
  title: string;
  starts_at: string;
  ends_at: string;
  location: string | null;
  kind: "class" | "appointment" | "event" | "commitment";
  source: "manual" | "ics" | "claude_connector" | "google_api";
  external_id: string | null;
  notes: string | null;
  updated_at: string;
}

export interface Checkin extends Owned {
  date: string;
  energy: number;
  available_start: string;
  available_end: string;
  available_hours: number | null;
  priorities: string | null;
  new_commitments: string | null;
  notes: string | null;
  updated_at: string;
}

export interface PlanBlock extends Owned {
  date: string;
  start_at: string;
  end_at: string;
  title: string;
  category: BlockCategory;
  task_id: string | null;
  goal_id: string | null;
  resource_id: string | null;
  fixed: boolean;
  status: "planned" | "done" | "skipped";
  position: number;
  source: "generator" | "manual" | "claude_proposal";
  notes: string | null;
  updated_at: string;
}

export interface ProposedBlock {
  title: string;
  start: string; // HH:MM local
  end: string; // HH:MM local
  category: BlockCategory;
  notes?: string;
}

export interface ScheduleProposal extends Owned {
  date: string;
  summary: string;
  blocks: ProposedBlock[];
  status: "pending" | "approved" | "rejected";
  source: string;
  decided_at: string | null;
}

export interface LearningSession extends Owned {
  started_at: string;
  duration_minutes: number;
  kind: "study" | "practice" | "focus" | "break" | "other";
  title: string | null;
  skill_key: string | null;
  resource_id: string | null;
  goal_id: string | null;
  task_id: string | null;
  plan_block_id: string | null;
  productivity: number | null;
  notes: string | null;
  source: "app" | "claude";
}

export interface ActivityLog extends Owned {
  date: string;
  kind: "productivity_note" | "missed_commitment" | "win" | "distraction";
  content: string;
}

export interface Review extends Owned {
  period: "daily" | "weekly" | "monthly";
  period_start: string;
  rating: number | null;
  wins: string | null;
  challenges: string | null;
  lessons: string | null;
  next_focus: string | null;
  stats: Record<string, unknown>;
  updated_at: string;
}

export interface PushSubscriptionRow extends Owned {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  last_success_at: string | null;
  failure_count: number;
  updated_at: string;
}

export interface NotificationLog extends Owned {
  kind: string;
  dedupe_key: string;
  title: string | null;
  body: string | null;
  delivered: number;
  sent_at: string;
}

export interface ApiToken extends Owned {
  name: string;
  token_hash: string;
  token_prefix: string;
  scopes: string[];
  last_used_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
}

export interface Tables {
  profiles: Profile;
  goals: Goal;
  goal_progress: GoalProgress;
  resources: Resource;
  tasks: Task;
  skill_assessments: SkillAssessment;
  profile_facts: ProfileFact;
  coding_attempts: CodingAttempt;
  calendar_events: CalendarEvent;
  checkins: Checkin;
  plan_blocks: PlanBlock;
  schedule_proposals: ScheduleProposal;
  learning_sessions: LearningSession;
  activity_logs: ActivityLog;
  reviews: Review;
  push_subscriptions: PushSubscriptionRow;
  notification_log: NotificationLog;
  api_tokens: ApiToken;
}

export type TableName = keyof Tables;
export const TABLE_NAMES: TableName[] = [
  "profiles", "goals", "goal_progress", "resources", "tasks", "skill_assessments", "profile_facts", "coding_attempts",
  "calendar_events", "checkins", "plan_blocks", "schedule_proposals", "learning_sessions", "activity_logs",
  "reviews", "push_subscriptions", "notification_log", "api_tokens",
];
