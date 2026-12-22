import Link from "next/link";
import { requireContext } from "@/lib/auth";
import { buildAssistantContext, contextToMarkdown } from "@/lib/context";
import { supabaseSecretKey } from "@/lib/env.server";
import { MENTOR_PROMPTS } from "@/lib/mentor";
import { mcpEndpoint } from "@/lib/origin";
import { formatDateTime } from "@/lib/time";
import { SCOPE_KEYS, TOKEN_SCOPES } from "@/lib/tokens";
import { CopyButton } from "@/components/copy-button";
import { Badge, btn, Card, PageHeader } from "@/components/ui";
import { TokenForm } from "../settings/token-form";

export const metadata = { title: "Talk to your mentor" };

export default async function MentorPage() {
  const ctx = await requireContext();
  const [tokens, context, endpoint] = await Promise.all([
    ctx.repo.list("api_tokens", { order: [{ column: "created_at", ascending: false }] }),
    buildAssistantContext(ctx.repo),
    mcpEndpoint(),
  ]);
  const now = new Date().toISOString();
  const active = tokens.filter((t) => !t.revoked_at && (!t.expires_at || t.expires_at > now));
  const lastUsed = active.map((t) => t.last_used_at).filter((x): x is string => !!x).sort().at(-1);
  const best = active.reduce<string[]>((a, t) => (t.scopes.length > a.length ? t.scopes : a), []);
  const missing = SCOPE_KEYS.filter((s) => !best.includes(s));
  const endpointReady = ctx.mode === "demo" || !!supabaseSecretKey();

  return (
    <>
      <PageHeader
        title="Talk to your mentor"
        description="Your mentor is Claude Duet. The conversation happens there, and Claude saves what matters here. MentorOS has no chat or AI model of its own."
        actions={<a href="https://claude.ai" target="_blank" rel="noopener noreferrer" className={btn.primary}>Open Claude</a>}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Start a conversation">
            <p className="mb-3 text-sm text-muted">Copy one into Claude Duet, or just say what&apos;s on your mind.</p>
            <ul className="divide-y divide-line">
              {MENTOR_PROMPTS.map((p) => (
                <li key={p.key} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{p.title}</div>
                    <p className="mt-0.5 text-sm text-muted">{p.text}</p>
                  </div>
                  <CopyButton text={p.text} />
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Not connected yet?">
            <p className="mb-3 text-sm text-muted">
              Paste your context into Claude so it knows where you stand. Without the connection Claude can&apos;t save anything back, so changes have to be entered here by hand.
            </p>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={contextToMarkdown(context)} label="Copy my context" />
              <Link href="/api/export/context.md" className={btn.secondary}>Download it</Link>
            </div>
          </Card>
        </div>
        <Card title="Connection">
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={lastUsed ? "ok" : active.length ? "warn" : "neutral"}>{lastUsed ? "Used" : active.length ? "Token created, never used" : "Not connected"}</Badge>
              {lastUsed && <span className="text-xs text-muted">last request {formatDateTime(lastUsed, context.timezone)}</span>}
            </div>
            {!endpoint.reachable && (
              <p className="rounded-lg bg-warn/10 p-3 text-warn">Claude can&apos;t reach this address. Deploy MentorOS to an HTTPS URL first (README, Vercel), then connect from there.</p>
            )}
            {!endpointReady && <p className="rounded-lg bg-warn/10 p-3 text-warn">Set SUPABASE_SECRET_KEY on the server to turn the connector on.</p>}
            {active.length > 0 && missing.length > 0 && (
              <p className="rounded-lg bg-soft p-3">Your token doesn&apos;t allow: {missing.join(", ")}. Create a new one if Claude should do these too, then revoke the old one in <Link href="/settings" className="text-accent hover:underline">Settings</Link>.</p>
            )}
            <details open={active.length === 0 && endpoint.reachable}>
              <summary className="text-accent">{active.length ? "Connect again" : "How to connect"}</summary>
              <ol className="mt-3 list-inside list-decimal space-y-2 text-muted">
                <li>Create a token below. Untick anything you don&apos;t want Claude to do.</li>
                <li>In Claude, open Settings, then Connectors, and add a custom connector with this address:
                  <span className="mt-1 flex gap-2"><code className="min-w-0 flex-1 overflow-x-auto rounded bg-soft px-2 py-1.5 text-xs text-fg">{endpoint.url}</code><CopyButton text={endpoint.url} /></span>
                </li>
                <li>Add a request header named <code>Authorization</code> with the value <code>Bearer</code>, a space, and your token.</li>
                <li>Start a Duet conversation with the first message on this page.</li>
              </ol>
              <p className="mt-2 text-xs text-muted">Whether Duet offers custom connectors with a request header depends on your Claude plan.</p>
              <div className="mt-4 border-t border-line pt-4"><TokenForm scopes={TOKEN_SCOPES} allScopes /></div>
            </details>
            <p className="text-xs text-muted">Claude can&apos;t delete anything, send email or change your calendar. Schedule changes wait for your approval in the planner.</p>
          </div>
        </Card>
      </div>
    </>
  );
}
