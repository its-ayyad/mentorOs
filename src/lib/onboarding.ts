// Profile fields. Onboarding only asks ESSENTIAL_FIELDS; everything else is
// optional, normally filled in by Claude from conversation, and editable by hand
// on the profile page.

export type FieldType = "text" | "textarea" | "select" | "multiselect" | "number" | "time";

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  help?: string;
  placeholder?: string;
  options?: string[];
  min?: number;
  max?: number;
  /** No longer asked. Shown and exported only where an old answer exists. */
  legacy?: boolean;
}

export interface SectionDef {
  key: string;
  title: string;
  intro: string;
  fields: FieldDef[];
}

export const ONBOARDING_SECTIONS: SectionDef[] = [
  {
    key: "background",
    title: "Background",
    intro: "Where you are today. This grounds every recommendation.",
    fields: [
      { key: "display_name", label: "What should MentorOS call you?", type: "text", placeholder: "Your name" },
      { key: "current_status", label: "Current situation", type: "select", options: ["University student", "Recent graduate", "Working as a developer", "Working in another field", "Self-taught / career switcher", "Other"] },
      { key: "education", label: "Education", type: "textarea", placeholder: "Degree, university, year of study, relevant courses" },
      { key: "experience", label: "Programming experience so far", type: "textarea", placeholder: "Languages used, projects built, internships, contests…" },
    ],
  },
  {
    key: "ambitions",
    title: "Ambitions",
    intro: "Where you want to go. Be honest and specific.",
    fields: [
      { key: "career_ambitions", label: "Career ambitions", type: "textarea", placeholder: "e.g. backend engineer at a product company, strong competitive programmer…" },
      { key: "target_roles", label: "Target roles or fields", type: "text", placeholder: "Backend engineer, systems engineer…" },
      { key: "vision", label: "What do you want your life and career to look like in 5 years?", type: "textarea" },
    ],
  },
  {
    key: "goals",
    title: "Goals",
    intro: "Rough answers are fine. Your mentor turns them into measurable goals.",
    fields: [
      { key: "main_goal", label: "What are you working towards right now?", type: "textarea", placeholder: "In your own words. One sentence is enough." },
      { key: "short_term_goals", label: "Short-term goals (next 3 months)", type: "textarea" },
      { key: "long_term_goals", label: "Long-term goals (1–5 years)", type: "textarea" },
    ],
  },
  {
    key: "priorities",
    title: "Priorities & commitments",
    intro: "What competes for your time.",
    fields: [
      { key: "top_priorities", label: "Top priorities right now, most important first", type: "textarea", placeholder: "One per line" },
      { key: "commitments", label: "Current commitments", type: "textarea", placeholder: "University courses, job, family responsibilities, exams…" },
    ],
  },
  {
    key: "time",
    title: "Available time",
    intro: "Used as defaults by the daily planner. You can override them every morning.",
    fields: [
      { key: "weekday_hours", label: "Study/work hours available on a weekday", type: "number", min: 0, max: 18 },
      { key: "weekend_hours", label: "Study/work hours available on a weekend day", type: "number", min: 0, max: 18 },
      { key: "day_start", label: "Usual start of your productive day", type: "time" },
      { key: "day_end", label: "Usual end of your productive day", type: "time" },
      { key: "best_focus_time", label: "When do you focus best?", type: "select", options: ["Early morning", "Morning", "Afternoon", "Evening", "Late night"] },
    ],
  },
  {
    key: "self",
    title: "Interests",
    intro: "Topics you enjoy.",
    fields: [
      { key: "strengths", label: "Strengths (self-reported)", type: "textarea", legacy: true },
      { key: "weaknesses", label: "Weaknesses (self-reported)", type: "textarea", legacy: true },
      { key: "interests", label: "Technical interests", type: "textarea", placeholder: "Distributed systems, compilers, game dev…" },
    ],
  },
  {
    key: "learning",
    title: "How you learn",
    intro: "So suggestions match how you actually learn.",
    fields: [
      { key: "learning_methods", label: "Preferred learning methods", type: "multiselect", options: ["Video courses", "Books", "Official documentation", "Building projects", "Solving problems", "Teaching / writing", "Mentorship / pairing", "Flashcards / spaced repetition"] },
      { key: "session_length", label: "Preferred focus session length (minutes)", type: "number", min: 15, max: 180 },
    ],
  },
  {
    key: "constraints",
    title: "Constraints",
    intro: "Limits that recommendations must respect.",
    fields: [
      { key: "financial_constraints", label: "Financial constraints", type: "textarea", placeholder: "Monthly budget for courses/books, or 'free resources only'" },
      { key: "technical_constraints", label: "Technical constraints", type: "textarea", placeholder: "Hardware, operating system, internet reliability…" },
      { key: "other_constraints", label: "Anything else MentorOS should know?", type: "textarea" },
    ],
  },
];

export const ALL_FIELDS = ONBOARDING_SECTIONS.flatMap((s) => s.fields);

const field = (key: string) => ALL_FIELDS.find((f) => f.key === key)!;

/** The only questions onboarding asks, all optional. */
export const ESSENTIAL_FIELDS: FieldDef[] = ["display_name", "main_goal", "weekday_hours", "day_start", "day_end"].map(field);

const hasAnswer = (v: unknown) => v != null && String(v).trim() !== "";

/** Fields to show for a section: legacy ones only if they already hold an answer. */
export function visibleFields(section: SectionDef, answers: Record<string, unknown>): FieldDef[] {
  return section.fields.filter((f) => !f.legacy || hasAnswer(answers[f.key]));
}

/** Validates and normalises submitted answers for the given fields. */
export function sanitizeAnswers(fields: FieldDef[], input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const raw = input[f.key];
    if (f.type === "multiselect") {
      const arr = Array.isArray(raw) ? raw : raw == null || raw === "" ? [] : [raw];
      out[f.key] = arr.map(String).filter((v) => f.options?.includes(v));
      continue;
    }
    const v = raw == null ? "" : String(raw).trim().slice(0, 4000);
    if (f.type === "number") {
      if (v === "") out[f.key] = null;
      else {
        const n = Number(v);
        if (!Number.isFinite(n) || (f.min != null && n < f.min) || (f.max != null && n > f.max)) {
          throw new Error(`${f.label}: must be a number between ${f.min} and ${f.max}`);
        }
        out[f.key] = n;
      }
    } else if (f.type === "time") {
      if (v !== "" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new Error(`${f.label}: use HH:MM`);
      out[f.key] = v || null;
    } else if (f.type === "select") {
      if (v !== "" && !f.options?.includes(v)) throw new Error(`${f.label}: invalid option`);
      out[f.key] = v || null;
    } else out[f.key] = v || null;
  }
  return out;
}
