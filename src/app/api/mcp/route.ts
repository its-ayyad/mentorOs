import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { bearerFrom, resolveToken } from "@/lib/tokens";
import { createMentorMcpServer } from "@/lib/mcp/server";

// Remote MCP endpoint (Streamable HTTP, stateless JSON responses).
// Every request must carry `Authorization: Bearer mos_…`, a personal access
// token created in Settings. Only a hash of the token is stored.

export const dynamic = "force-dynamic";

function unauthorized() {
  return new Response(JSON.stringify({ error: "invalid_token", error_description: "Missing, invalid, revoked or expired MentorOS token" }), {
    status: 401,
    headers: { "Content-Type": "application/json", "WWW-Authenticate": 'Bearer realm="mentoros"' },
  });
}

async function handle(req: Request): Promise<Response> {
  const identity = await resolveToken(bearerFrom(req));
  if (!identity) return unauthorized();
  const server = createMentorMcpServer(identity.repo, identity.scopes);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    // Stateless: one server per request.
    void transport.close();
    void server.close();
  }
}

export async function POST(req: Request) {
  return handle(req);
}

export async function GET() {
  return new Response(JSON.stringify({ error: "Method not allowed: this server is stateless; use POST" }), {
    status: 405,
    headers: { "Content-Type": "application/json", Allow: "POST" },
  });
}

export const DELETE = GET;
