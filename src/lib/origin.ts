import "server-only";
import { headers } from "next/headers";

/** Public address of the MCP endpoint, and whether Claude's cloud could reach it. */
export async function mcpEndpoint(): Promise<{ url: string; reachable: boolean }> {
  const h = await headers();
  const host = h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? "http";
  const local = /^(localhost|127\.|\[::1\]|192\.168\.|10\.)/.test(host);
  return { url: `${proto}://${host}/api/mcp`, reachable: proto === "https" && !local };
}
