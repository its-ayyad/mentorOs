import Link from "next/link";
import { requireContext } from "@/lib/auth";
import { summarizeSkills } from "@/lib/skills/summary";
import { buildRoadmap, focusItems, type RoadmapItem } from "@/lib/skills/roadmap";
import { levelLabel, skillName } from "@/lib/skills/catalog";
import { Badge, Card, PageHeader, ProgressBar } from "@/components/ui";

export const metadata = { title: "Engineering Roadmap" };

const levelText = (i: RoadmapItem) =>
  i.levelBasis === "none" ? "Not assessed" : i.levelBasis === "self-reported" ? `Not assessed; you said ${levelLabel(i.level)}` : `Level ${levelLabel(i.level)}`;

export default async function RoadmapPage() {
  const { repo } = await requireContext();
  const [assessments, goals, resources] = await Promise.all([
    repo.list("skill_assessments", { order: [{ column: "assessed_at" }] }),
    repo.list("goals"),
    repo.list("resources"),
  ]);
  const items = buildRoadmap(summarizeSkills(assessments), goals, resources);
  const focus = focusItems(items);
  const assessedCount = items.filter((i) => i.levelBasis === "demonstrated").length;

  return (
    <>
      <PageHeader
        title="Engineering Roadmap"
        description="Skills in prerequisite order, with your current level, what to learn next, the resources you already own, and projects that prove the skill."
      />
      {assessedCount === 0 && (
        <Card className="mb-4 border-warn/40">
          <p className="text-sm">Nothing is assessed yet, so the order below follows your goals and the usual prerequisites. <Link href="/skills" className="text-accent hover:underline">Get a skill tested</Link> to make it yours.</p>
        </Card>
      )}
      <Card title="Focus next" className="mb-4">
        <div className="grid gap-3 md:grid-cols-3">
          {focus.map((i) => (
            <Link key={i.summary.skill.key} href={`/skills/${i.summary.skill.key}`} className="rounded-lg border border-line p-3 hover:border-accent">
              <div className="font-medium">{i.summary.skill.name}</div>
              <div className="mt-1 text-xs text-muted">
                {levelText(i)}{i.goalPriority != null && ` · needed by a P${i.goalPriority} goal`}
              </div>
              <div className="mt-2 text-sm">Next: {i.summary.nextTopics.slice(0, 2).join(", ")}</div>
              <div className="mt-2 text-xs">
                {i.ownedResources[0] ? <>Use: <span className="font-medium">{i.ownedResources[0].name}</span></> : <span className="text-warn">No owned resource for this skill yet</span>}
              </div>
            </Link>
          ))}
        </div>
      </Card>
      <ol className="space-y-3">
        {items.map((i, idx) => (
          <li key={i.summary.skill.key}>
            <Card>
              <div className="flex flex-wrap items-center gap-2">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-soft text-xs tabular-nums">{idx + 1}</span>
                <Link href={`/skills/${i.summary.skill.key}`} className="font-semibold hover:text-accent">{i.summary.skill.name}</Link>
                <Badge tone={i.levelBasis === "demonstrated" ? "ok" : "neutral"}>
                  {levelText(i)}
                </Badge>
                {i.goalPriority != null && <Badge tone="warn">P{i.goalPriority} goal</Badge>}
                {!i.prerequisitesMet && <Badge tone="bad">Prerequisites first: {i.summary.skill.prerequisites.map(skillName).join(", ")}</Badge>}
              </div>
              {i.summary.demonstrated != null && <div className="mt-2"><ProgressBar value={(i.summary.demonstrated / 5) * 100} label={`${i.summary.skill.name} level`} /></div>}
              <div className="mt-3 grid gap-3 text-sm md:grid-cols-3">
                <div><div className="text-xs font-medium text-muted">Next topics</div><ul className="list-inside list-disc">{i.summary.nextTopics.map((t) => <li key={t}>{t}</li>)}</ul></div>
                <div>
                  <div className="text-xs font-medium text-muted">Owned resources</div>
                  {i.ownedResources.length ? <ul className="list-inside list-disc">{i.ownedResources.slice(0, 4).map((r) => <li key={r.id}>{r.name} <span className="text-xs text-muted">{r.progress}%</span></li>)}</ul>
                    : <p className="text-muted">None tagged. <Link href="/resources" className="text-accent hover:underline">Tag one</Link>.</p>}
                </div>
                <div><div className="text-xs font-medium text-muted">Projects</div><ul className="list-inside list-disc">{i.summary.skill.projects.map((p) => <li key={p}>{p}</li>)}</ul></div>
              </div>
            </Card>
          </li>
        ))}
      </ol>
    </>
  );
}
