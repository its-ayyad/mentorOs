import { getOptionalContext } from "@/lib/auth";
import { buildAssistantContext, contextToMarkdown } from "@/lib/context";
import { resourcesToCsv } from "@/lib/resources/csv";
import { TABLE_NAMES } from "@/lib/data/types";

// Authenticated downloads: full JSON export, assistant context (markdown or
// JSON) and the resource library as CSV.
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: RouteContext<"/api/export/[kind]">) {
  const app = await getOptionalContext();
  if (!app) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { kind } = await ctx.params;
  const stamp = new Date().toISOString().slice(0, 10);
  const download = (body: string, type: string, name: string) =>
    new Response(body, {
      headers: {
        "Content-Type": type,
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });

  switch (kind) {
    case "all": {
      const data: Record<string, unknown> = {};
      for (const t of TABLE_NAMES) {
        const rows = await app.repo.list(t);
        // Never export secrets, even hashed ones.
        data[t] = t === "api_tokens" ? rows.map((r) => ({ ...r, token_hash: undefined })) : rows;
      }
      return download(JSON.stringify({ exported_at: new Date().toISOString(), format: "mentoros-export-v1", data }, null, 2),
        "application/json", `mentoros-export-${stamp}.json`);
    }
    case "context.md":
      return download(contextToMarkdown(await buildAssistantContext(app.repo)), "text/markdown; charset=utf-8", `mentoros-context-${stamp}.md`);
    case "context.json":
      return download(JSON.stringify(await buildAssistantContext(app.repo), null, 2), "application/json", `mentoros-context-${stamp}.json`);
    case "resources.csv":
      return download(resourcesToCsv(await app.repo.list("resources", { order: [{ column: "name" }] })), "text/csv; charset=utf-8", `mentoros-resources-${stamp}.csv`);
    default:
      return Response.json({ error: "unknown export" }, { status: 404 });
  }
}
