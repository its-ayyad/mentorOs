// Skill names and aliases without quiz content, so client components can use
// them without shipping quiz answers to the browser. A test keeps this list in
// step with the catalog.

const SKILL_ALIASES: { key: string; name: string; aliases: string[] }[] = [
  { key: "fundamentals", name: "Programming Fundamentals", aliases: ["programming", "programming basics"] },
  { key: "cpp", name: "C++", aliases: ["c++", "cplusplus", "c plus plus", "stl"] },
  { key: "java_oop", name: "Java & OOP", aliases: ["java", "oop", "object oriented programming", "object-oriented programming"] },
  { key: "dsa", name: "Data Structures & Algorithms", aliases: ["algorithms", "data structures", "algorithm", "data structures and algorithms"] },
  { key: "competitive", name: "Competitive Programming", aliases: ["competitive programming", "codeforces", "icpc"] },
  { key: "os", name: "Operating Systems", aliases: ["operating system", "operating systems", "linux kernel"] },
  { key: "networks", name: "Computer Networks", aliases: ["networking", "networks", "computer networking", "tcp/ip"] },
  { key: "databases", name: "Databases & SQL", aliases: ["database", "databases", "sql", "postgres", "postgresql", "mysql"] },
  { key: "backend", name: "Backend Engineering", aliases: ["backend", "back-end", "spring boot", "node.js", "nodejs", "django"] },
  { key: "apis", name: "APIs", aliases: ["api", "apis", "rest", "graphql", "grpc"] },
  { key: "architecture", name: "Software Architecture", aliases: ["software architecture", "clean architecture", "design patterns"] },
  { key: "testing", name: "Testing", aliases: ["software testing", "unit testing", "tdd"] },
  { key: "git_devops", name: "Git & DevOps", aliases: ["git", "devops", "docker", "kubernetes", "ci/cd"] },
  { key: "system_design", name: "System Design", aliases: ["system design", "distributed systems"] },
];

export const SKILL_NAMES = SKILL_ALIASES.map(({ key, name }) => ({ key, name }));
export const skillLabel = (key: string) => SKILL_ALIASES.find((s) => s.key === key)?.name ?? key;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Exact key, name or alias → skill key; otherwise null. */
export function resolveSkillKey(input: string): string | null {
  const v = norm(input);
  return SKILL_ALIASES.find((s) => s.key === v || norm(s.name) === v || s.aliases.includes(v))?.key ?? null;
}

/** Skills whose name or alias appears as a whole word in free text. */
export function skillsMentioned(text: string): string[] {
  const t = ` ${norm(text)} `;
  return SKILL_ALIASES.filter((s) =>
    [norm(s.name), ...s.aliases].some((a) => {
      const at = t.indexOf(a);
      if (at < 0) return false;
      return !/[a-z0-9]/.test(t[at - 1]) && !/[a-z0-9+#]/.test(t[at + a.length]);
    }),
  ).map((s) => s.key);
}
