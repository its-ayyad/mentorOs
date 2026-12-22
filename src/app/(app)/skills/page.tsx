import Link from "next/link";
import { getProfile, requireContext } from "@/lib/auth";
import { mentorPrompt } from "@/lib/mentor";
import { awaitingReview } from "@/lib/profile";
import { LEVELS, levelLabel, skillName } from "@/lib/skills/catalog";
import { summarizeSkills } from "@/lib/skills/summary";
import { formatDate, localDate } from "@/lib/time";
import { CopyButton } from "@/components/copy-button";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { RESULT_LABEL } from "./labels";

export const metadata = { title: "Skill Assessments" };

export default async function SkillsPage() {
  const { repo } = await requireContext();
  const { timezone } = await getProfile();
  const [assessments, facts] = await Promise.all([
    repo.list("skill_assessments", { order: [{ column: "assessed_at" }] }),
    repo.list("profile_facts", { eq: { status: "active" } }),
  ]);
  const summary = summarizeSkills(assessments);
  const results = assessments.filter((a) => a.source !== "self_report").reverse();
  const waiting = awaitingReview(facts);
  const day = (iso: string) => formatDate(localDate(new Date(iso), timezone));
  const assessed = summary.filter((s) => s.demonstrated != null).length;

  return (
    <>
      <PageHeader title="Skill Assessments" description="A record of tests you've taken and work that was reviewed. What you say about yourself is never counted as a result." />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Results">
            {results.length === 0 ? (
              <Empty>No results yet. Ask your mentor to test you, or pick a skill below and take its quiz.</Empty>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {results.slice(0, 30).map((r) => (
                  <li key={r.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/skills/${r.skill_key}`} className="font-medium hover:text-accent">{skillName(r.skill_key)}</Link>
                      <Badge>{RESULT_LABEL[r.source]}</Badge>
                      <span>{levelLabel(Number(r.level))}</span>
                      {r.score != null && <span className="tabular-nums text-muted">{r.score}/{r.max_score}</span>}
                      <span className="ml-auto text-xs text-muted">{day(r.assessed_at)}</span>
                    </div>
                    {r.weaknesses.length > 0 && <div className="mt-1 text-xs text-muted">To improve: {r.weaknesses.join(", ")}</div>}
                    {r.notes && <div className="mt-1 line-clamp-2 text-xs text-muted">{r.notes}</div>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="All skills" actions={<span className="text-xs text-muted">{assessed} of {summary.length} assessed</span>}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[440px] text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr><th className="py-2 font-medium">Skill</th><th className="font-medium">Demonstrated</th><th className="font-medium">Last result</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {summary.map((s) => {
                    const last = s.history.filter((h) => h.source !== "self_report").at(-1);
                    return (
                      <tr key={s.skill.key}>
                        <td className="py-2.5"><Link href={`/skills/${s.skill.key}`} className="font-medium hover:text-accent">{s.skill.name}</Link></td>
                        <td className={s.demonstrated == null ? "text-muted" : "font-medium"}>{levelLabel(s.demonstrated)}</td>
                        <td className="text-xs text-muted">{last ? `${RESULT_LABEL[last.source]}, ${day(last.assessed_at)}` : ""}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Get assessed">
            <p className="mb-3 text-sm text-muted">Claude Duet can test you in conversation and record the result here.</p>
            <CopyButton text={mentorPrompt("assess").text} label="Copy a message to start" />
          </Card>
          {waiting.length > 0 && (
            <Card title="Waiting for a mentor review">
              <ul className="space-y-2 text-sm">
                {waiting.map((f) => <li key={f.id}><Link href={`/skills/${f.skill_key}`} className="font-medium hover:text-accent">{skillName(f.skill_key!)}</Link><div className="text-muted">{f.content}</div></li>)}
              </ul>
            </Card>
          )}
          <Card title="What the levels mean">
            <ul className="space-y-2 text-sm">
              {LEVELS.map((l) => <li key={l.value}><span className="font-medium">{l.value} · {l.label}</span> <span className="text-muted">{l.description}</span></li>)}
            </ul>
            <p className="mt-3 text-xs text-muted">Quizzes reach level 3 at most. Higher levels need reviewed work.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
