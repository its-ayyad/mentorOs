"use client";

import { useActionState, useState } from "react";
import { btn } from "@/components/ui";
import { submitQuiz, type QuizResult } from "../actions";

interface Q {
  id: string;
  prompt: string;
  options: string[];
  topic: string;
}

export function Quiz({ skillKey, questions }: { skillKey: string; questions: Q[] }) {
  const [attempt, setAttempt] = useState(0);
  return <QuizForm key={attempt} skillKey={skillKey} questions={questions} onRetake={() => setAttempt((a) => a + 1)} />;
}

function QuizForm({ skillKey, questions, onRetake }: { skillKey: string; questions: Q[]; onRetake: () => void }) {
  const [state, action, pending] = useActionState(submitQuiz, null as QuizResult);
  const graded = state?.ok ? state.grade : null;
  const byId = new Map(graded?.results.map((r) => [r.id, r]));

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="skill_key" value={skillKey} />
      {questions.map((q, i) => {
        const r = byId.get(q.id);
        return (
          <fieldset key={q.id} disabled={!!graded} className="rounded-lg border border-line p-4">
            <legend className="px-1 text-xs font-medium text-muted">Question {i + 1} · {q.topic}</legend>
            <p className="mb-3 text-sm font-medium">{q.prompt}</p>
            <div className="space-y-1.5">
              {q.options.map((o, oi) => {
                const correct = r && oi === r.answer;
                const wrongPick = r && !r.correct && oi === r.chosen;
                return (
                  <label
                    key={oi}
                    className={`flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm ${correct ? "bg-ok/10" : wrongPick ? "bg-bad/10" : "hover:bg-soft"}`}
                  >
                    <input type="radio" name={q.id} value={oi} required className="mt-0.5" defaultChecked={r?.chosen === oi} />
                    <span>{o}{correct ? " ✓" : wrongPick ? " ✗" : ""}</span>
                  </label>
                );
              })}
            </div>
            {r && <p className="mt-2 text-xs text-muted">{r.explanation}</p>}
          </fieldset>
        );
      })}
      {state && !state.ok && <p className="rounded-md bg-bad/10 px-3 py-2 text-sm text-bad">{state.error}</p>}
      {graded ? (
        <div className="rounded-lg bg-accent-soft p-4 text-sm">
          <p className="font-semibold">Score {graded.score}/{graded.max} → demonstrated level {graded.level} (quiz cap 3)</p>
          {graded.weaknesses.length > 0 && <p className="mt-1">Review: {graded.weaknesses.join(", ")}</p>}
          <button type="button" className={`${btn.secondary} mt-3`} onClick={onRetake}>Retake quiz</button>
        </div>
      ) : (
        <button type="submit" disabled={pending} className={btn.primary}>{pending ? "Grading…" : "Submit answers"}</button>
      )}
    </form>
  );
}
