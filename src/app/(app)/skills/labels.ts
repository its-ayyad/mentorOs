import type { AssessmentSource } from "@/lib/data/types";

export const RESULT_LABEL: Record<AssessmentSource, string> = {
  self_report: "Self-reported", quiz: "Quiz", practical: "Practical evidence", claude_mentor: "Mentor assessment",
};
