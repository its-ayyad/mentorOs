import { renderIcon } from "@/lib/icon";

const SIZES = new Set([96, 192, 512]);

export async function GET(req: Request, ctx: RouteContext<"/icons/[size]">) {
  const size = Number((await ctx.params).size);
  if (!SIZES.has(size)) return new Response("Not found", { status: 404 });
  const maskable = new URL(req.url).searchParams.get("maskable") === "1";
  const res = renderIcon(size, maskable);
  res.headers.set("Cache-Control", "public, max-age=604800, immutable");
  return res;
}
