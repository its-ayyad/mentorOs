import { ZodError, type ZodType } from "zod";

export type ActionResult = { ok: true; message?: string; data?: unknown } | { ok: false; error: string };
export const initialResult: ActionResult = { ok: true };

/** Turns FormData into a plain object; repeated keys become arrays. */
export function formToObject(fd: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of fd.entries()) {
    if (key.startsWith("$ACTION")) continue;
    const v = typeof value === "string" ? value : value.name;
    if (key in out) {
      const prev = out[key];
      out[key] = Array.isArray(prev) ? [...prev, v] : [prev, v];
    } else out[key] = v;
  }
  return out;
}

export function parseForm<T>(schema: ZodType<T>, fd: FormData): T {
  return schema.parse(formToObject(fd));
}

export function errorMessage(e: unknown): string {
  if (e instanceof ZodError) {
    return e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
  }
  if (e instanceof Error) return e.message;
  return "Something went wrong";
}

/** Wraps a server action body so validation and DB errors become messages. */
export async function run(fn: () => Promise<string | void>): Promise<ActionResult> {
  try {
    const message = await fn();
    return { ok: true, message: message ?? "Saved" };
  } catch (e) {
    // Let Next.js redirects / notFound propagate.
    if (e && typeof e === "object" && "digest" in e && typeof (e as { digest: unknown }).digest === "string" &&
      ((e as { digest: string }).digest.startsWith("NEXT_"))) throw e;
    return { ok: false, error: errorMessage(e) };
  }
}
