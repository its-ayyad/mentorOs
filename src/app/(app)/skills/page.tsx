import Link from "next/link";
import { getProfile, requireContext } from "@/lib/auth";
import { summarizeSkills } from "@/lib/skills/summary";
import { LEVELS } from "@/lib/skills/catalog";
import { formatDateTime } from "@/lib/time";
import { Badge, Card, PageHeader } from "@/components/ui";

export const metadata = { title: "Skill Assessment" };

function LevelDots({ value, tone }: { value: number | null; tone: "self" | "demo" }) {
  if (value == null) return <span className="text-xs text-muted">—</span>;
  return (
    <span className="inline-flex items-center gap-1" title={`${value} / 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`h-2 w-2 rounded-full ${value >= i - 0.5 ? (tone === "demo" ? "bg-ok" : "bg-accent") : "bg-soft"}`} />
      ))}
      <span className="ml-1 text-xs tabular-nums text-muted">{value}</span>
    </span>
  );
}

export default async function SkillsPage() {
  const { repo } = await requireContext();
  const profile = await getProfile();
  const summary = summarizeSkills(await repo.list("skill_assessments", { order: [{ column: "assessed_at" }] }));
  const groups = [...new Set(summary.map((s) => s.skill.group))];
  return (
    <>
      <PageHeader
        title="Skill Assessment"
        description={<>Self-reported levels (<span className="text-accent">blue</span>) are kept separate from demonstrated levels (<span className="text-ok">green</span>) earned through quizzes, practical evidence or a mentor assessment by Claude. Quizzes can demonstrate up to level 3; levels 4–5 need practical evidence.</>}
      />
      <Card className="mb-4" title="Level scale">
        <ul className="grid gap-2 text-xs sm:grid-cols-3">
          {LEVELS.map((l) => <li key={l.value}><span className="font-semibold">{l.value} · {l.label}</span> <span className="text-muted">— {l.description}</span></li>)}
        </ul>
      </Card>
      {groups.map((g) => (
        <Card key={g} title={g} className="mb-4">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr><th className="py-2 font-medium">Skill</th><th className="font-medium">Self-reported</th><th className="font-medium">Demonstrated</th><th className="font-medium">Gap</th><th className="font-medium">Last assessed</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {summary.filter((s) => s.skill.group === g).map((s) => (
                  <tr key={s.skill.key}>
                    <td className="py-2.5"><Link href={`/skills/${s.skill.key}`} className="font-medium hover:text-accent">{s.skill.name}</Link></td>
                    <td><LevelDots value={s.selfReported} tone="self" /></td>
                    <td><LevelDots value={s.demonstrated} tone="demo" /></td>
                    <td>{s.gap == null ? <span className="text-xs text-muted">—</span> : <Badge tone={Math.abs(s.gap) < 1 ? "ok" : "warn"}>{s.gap > 0 ? `+${s.gap} over` : s.gap < 0 ? `${s.gap} under` : "match"}</Badge>}</td>
                    <td className="text-xs text-muted">{s.lastAssessedAt ? formatDateTime(s.lastAssessedAt, profile.timezone) : "Never"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ))}
    </>
  );
}
