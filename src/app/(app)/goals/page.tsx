import Link from "next/link";
import { getProfile, requireContext } from "@/lib/auth";
import { computeAlignment } from "@/lib/insights";
import { addDays, daysBetween, formatDate, localDate, zonedToUtc } from "@/lib/time";
import type { Goal } from "@/lib/data/types";
import { GOAL_LEVELS } from "@/lib/validation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { GoalFields, LEVEL_LABEL } from "@/components/goal-form";
import { AlignmentCard } from "@/components/alignment";
import { Badge, Card, Empty, human, PageHeader, priorityTone, ProgressBar, statusTone } from "@/components/ui";
import { createGoal } from "./actions";

export const metadata = { title: "Goals" };

function GoalRow({ g, today, depth }: { g: Goal; today: string; depth: number }) {
  const daysLeft = g.deadline ? daysBetween(today, g.deadline) : null;
  return (
    <Link href={`/goals/${g.id}`} className="block rounded-lg border border-line p-3 transition hover:border-accent" style={{ marginLeft: depth * 16 }}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={priorityTone(g.priority)}>P{g.priority}</Badge>
        <span className="font-medium">{g.title}</span>
        <Badge tone={statusTone(g.status)}>{human(g.status)}</Badge>
        {g.deadline && (
          <span className={`text-xs ${daysLeft != null && daysLeft < 0 && g.status !== "completed" ? "text-bad" : "text-muted"}`}>
            {formatDate(g.deadline)}{daysLeft != null && g.status !== "completed" ? ` · ${daysLeft < 0 ? `${-daysLeft}d overdue` : `${daysLeft}d left`}` : ""}
          </span>
        )}
      </div>
      <div className="mt-2 flex items-center gap-3">
        <ProgressBar value={g.progress} label={`${g.title} progress`} />
        <span className="w-10 text-right text-xs tabular-nums text-muted">{g.progress}%</span>
      </div>
      {g.success_criteria && <p className="mt-1 line-clamp-1 text-xs text-muted">✓ {g.success_criteria}</p>}
    </Link>
  );
}

export default async function GoalsPage() {
  const { repo } = await requireContext();
  const profile = await getProfile();
  const tz = profile.timezone;
  const today = localDate(new Date(), tz);
  const since = zonedToUtc(addDays(today, -7), "00:00", tz).toISOString();
  const [goals, sessions, tasks] = await Promise.all([
    repo.list("goals", { order: [{ column: "priority" }, { column: "deadline" }] }),
    repo.list("learning_sessions", { gte: { started_at: since } }),
    repo.list("tasks", { eq: { status: "done" }, gte: { completed_at: since } }),
  ]);
  const alignment = computeAlignment(goals, sessions, tasks);
  const ids = new Set(goals.map((g) => g.id));
  const children = (id: string) => goals.filter((g) => g.parent_id === id);
  const render = (g: Goal, depth: number): React.ReactNode[] =>
    [<GoalRow key={g.id} g={g} today={today} depth={depth} />, ...children(g.id).filter((c) => c.level === g.level).flatMap((c) => render(c, depth + 1))];

  return (
    <>
      <PageHeader title="Goals & Priorities" description="From long-term ambitions down to weekly objectives. Daily tasks live in the Daily Planner and can link to any goal." />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {goals.length === 0 && <Empty>No goals yet. Create your first long-term goal, then break it down.</Empty>}
          {GOAL_LEVELS.map((level) => {
            const items = goals.filter((g) => g.level === level && (!g.parent_id || !ids.has(g.parent_id) || goals.find((p) => p.id === g.parent_id)?.level !== level));
            if (!items.length) return null;
            return (
              <Card key={level} title={`${LEVEL_LABEL[level]} goals`} actions={<span className="text-xs text-muted">{goals.filter((g) => g.level === level).length}</span>}>
                <div className="space-y-2">{items.flatMap((g) => render(g, 0))}</div>
              </Card>
            );
          })}
        </div>
        <div className="space-y-4">
          <AlignmentCard a={alignment} />
          <Card title="New goal">
            <ActionForm action={createGoal} resetOnSuccess>
              <GoalFields goals={goals} />
              <div className="mt-4"><SubmitButton>Create goal</SubmitButton></div>
            </ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}
