import Link from "next/link";
import { headers } from "next/headers";
import { getProfile, requireContext } from "@/lib/auth";
import { buildAssistantContext, contextToMarkdown } from "@/lib/context";
import { cronSecret, supabaseSecretKey, vapidConfig } from "@/lib/env.server";
import { resolvePrefs } from "@/lib/notifications/schedule";
import { TOKEN_SCOPES } from "@/lib/tokens";
import { formatDateTime } from "@/lib/time";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Badge, btn, Card, Field, inputCls, PageHeader } from "@/components/ui";
import { deleteAccount, deleteAllData, deletePushSubscription, revokeApiToken, saveNotificationPrefs, savePlannerPrefs } from "./actions";
import { PushManager } from "./push-manager";
import { TokenForm } from "./token-form";
import { CopyButton } from "@/components/copy-button";

export const metadata = { title: "Settings & Integrations" };

function Status({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <li className="flex items-start gap-2"><Badge tone={ok ? "ok" : "warn"}>{ok ? "Ready" : "Not configured"}</Badge><span>{children}</span></li>;
}

export default async function SettingsPage() {
  const ctx = await requireContext();
  const profile = await getProfile();
  const tz = profile.timezone;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const [tokens, subs, context] = await Promise.all([
    ctx.repo.list("api_tokens", { order: [{ column: "created_at", ascending: false }] }),
    ctx.repo.list("push_subscriptions", { order: [{ column: "created_at", ascending: false }] }),
    buildAssistantContext(ctx.repo),
  ]);
  const prefs = resolvePrefs(profile.notification_prefs);
  const pp = profile.planner_prefs;
  const vapid = vapidConfig();
  const md = contextToMarkdown(context);
  const mcpUrl = `${origin}/api/mcp`;
  const mcpReady = ctx.mode === "demo" || !!supabaseSecretKey();

  return (
    <>
      <PageHeader title="Settings & Integrations" description="Notifications, the Claude connector, Google Workspace, and your data." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="System status" className="lg:col-span-2">
          <ul className="grid gap-2 text-sm md:grid-cols-2">
            <Status ok={ctx.mode === "supabase"}>{ctx.mode === "supabase" ? "Supabase database & authentication" : "Running in local demo mode (no Supabase)"}</Status>
            <Status ok={!!vapid}>Web Push (VAPID keys)</Status>
            <Status ok={!!cronSecret()}>Scheduled notifications endpoint (CRON_SECRET)</Status>
            <Status ok={mcpReady}>MCP connector endpoint{ctx.mode === "supabase" && !supabaseSecretKey() ? " — needs SUPABASE_SECRET_KEY" : ""}</Status>
          </ul>
        </Card>

        <Card title="Notifications on this device">
          <PushManager vapidPublicKey={vapid?.publicKey ?? null} />
          {subs.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <div className="mb-1 text-xs font-medium text-muted">Subscribed devices</div>
              <ul className="space-y-1 text-xs">
                {subs.map((s) => (
                  <li key={s.id} className="flex items-center gap-2">
                    <span className="flex-1 truncate">{s.user_agent ?? new URL(s.endpoint).host}</span>
                    <span className="text-muted">{s.last_success_at ? `last ok ${formatDateTime(s.last_success_at, tz)}` : "never delivered"}</span>
                    <ActionButton action={deletePushSubscription} fields={{ id: s.id }} variant="ghost" confirm="Remove this device?">✕</ActionButton>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <details className="mt-4 border-t border-line pt-3 text-sm">
            <summary className="text-accent">iPhone requirements</summary>
            <ol className="mt-2 list-inside list-decimal space-y-1 text-muted">
              <li>iOS/iPadOS 16.4 or later, and MentorOS served over HTTPS (your Vercel URL).</li>
              <li>Open the site in Safari → Share → <b>Add to Home Screen</b>. Push only works in the installed app, not in a Safari tab.</li>
              <li>Open MentorOS from the Home Screen icon, come to this page and tap <b>Enable notifications</b> (iOS only asks after a tap).</li>
              <li>Send a test notification. If it doesn&apos;t arrive, check iOS Settings → Notifications → MentorOS and Focus modes.</li>
            </ol>
          </details>
        </Card>

        <Card title="Notification schedule">
          <ActionForm action={saveNotificationPrefs} className="space-y-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={prefs.enabled} /> Notifications enabled</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Field label="Morning"><input name="morning_time" type="time" defaultValue={prefs.morning_time} className={inputCls} /></Field>
              <Field label="Check-in"><input name="checkin_time" type="time" defaultValue={prefs.checkin_time} className={inputCls} /></Field>
              <Field label="Evening review"><input name="evening_time" type="time" defaultValue={prefs.evening_time} className={inputCls} /></Field>
              <Field label="Lead (min)"><input name="upcoming_lead_minutes" type="number" min={5} max={120} defaultValue={prefs.upcoming_lead_minutes} className={inputCls} /></Field>
            </div>
            <div className="flex flex-wrap gap-3 text-sm">
              {([["t_morning", "morning", "Morning reminder"], ["t_upcoming", "upcoming", "Upcoming tasks"], ["t_study", "study", "Study sessions"], ["t_checkin", "checkin", "Progress check-in"], ["t_evening", "evening", "Evening review"]] as const).map(([name, key, label]) => (
                <label key={name} className="flex items-center gap-1.5"><input type="checkbox" name={name} defaultChecked={prefs.types[key]} /> {label}</label>
              ))}
            </div>
            <p className="text-xs text-muted">Times are {tz}. Delivery depends on a scheduler calling <code>/api/cron/notifications</code> — on Vercel Hobby the built-in cron runs once a day, so use Supabase pg_cron or GitHub Actions for the others (README → Notifications).</p>
            <SubmitButton variant="secondary">Save schedule</SubmitButton>
          </ActionForm>
        </Card>

        <Card title="Planner defaults">
          <ActionForm action={savePlannerPrefs} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Field label="Day starts"><input name="day_start" type="time" defaultValue={pp.day_start ?? "09:00"} className={inputCls} /></Field>
            <Field label="Day ends"><input name="day_end" type="time" defaultValue={pp.day_end ?? "21:00"} className={inputCls} /></Field>
            <Field label="Focus block (min)"><input name="session_minutes" type="number" min={15} max={180} defaultValue={pp.session_minutes ?? 50} className={inputCls} /></Field>
            <Field label="Break (min)"><input name="break_minutes" type="number" min={5} max={60} defaultValue={pp.break_minutes ?? 10} className={inputCls} /></Field>
            <div className="col-span-2 sm:col-span-4"><SubmitButton variant="secondary">Save defaults</SubmitButton></div>
          </ActionForm>
        </Card>

        <Card title="Claude connector (MCP)" className="lg:col-span-2">
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-3 text-sm">
              <p>
                MentorOS exposes a remote MCP server that Claude (including Claude Duet, via a custom connector) can call with narrowly scoped tools.
                It cannot delete data, send email or change Google Calendar. Schedule changes arrive as proposals you approve in the planner.
              </p>
              <div>
                <div className="text-xs font-medium text-muted">Server URL</div>
                <div className="mt-1 flex gap-2"><code className="flex-1 overflow-x-auto rounded bg-soft px-2 py-1.5 text-xs">{mcpUrl}</code><CopyButton text={mcpUrl} /></div>
                {mcpUrl.startsWith("http://") && <p className="mt-1 text-xs text-warn">Claude&apos;s cloud connectors need a public HTTPS URL: use your Vercel deployment&apos;s URL.</p>}
              </div>
              <ol className="list-inside list-decimal space-y-1 text-muted">
                <li>Create a token on the right with the scopes you want. For a full conversation with your mentor, tick them all.</li>
                <li>In Claude: Settings → Connectors → Add custom connector. Enter the server URL.</li>
                <li>Under request headers add <code>Authorization</code> = <code>Bearer mos_…</code>.</li>
                <li>Ask Claude: “Use MentorOS get_assistant_context, then plan my day.”</li>
              </ol>
              <p className="text-xs text-muted">Exact steps, Claude Code CLI setup and troubleshooting are in the README. Whether Duet can use a given custom connector depends on your Claude plan — check it there.</p>
            </div>
            <div className="space-y-4">
              <TokenForm scopes={TOKEN_SCOPES} />
              <div>
                <div className="mb-1 text-xs font-medium text-muted">Tokens</div>
                {tokens.length === 0 ? <p className="text-sm text-muted">No tokens yet.</p> : (
                  <ul className="divide-y divide-line text-sm">
                    {tokens.map((t) => {
                      const expired = t.expires_at && t.expires_at < new Date().toISOString();
                      return (
                        <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
                          <span className="font-medium">{t.name}</span>
                          <code className="text-xs text-muted">{t.token_prefix}…</code>
                          {t.revoked_at ? <Badge tone="bad">revoked</Badge> : expired ? <Badge tone="bad">expired</Badge> : <Badge tone="ok">active</Badge>}
                          <span className="w-full text-xs text-muted">
                            {t.scopes.join(", ")} · {t.last_used_at ? `used ${formatDateTime(t.last_used_at, tz)}` : "never used"}{t.expires_at ? ` · expires ${formatDateTime(t.expires_at, tz)}` : ""}
                          </span>
                          {!t.revoked_at && <ActionButton action={revokeApiToken} fields={{ id: t.id }} variant="danger" confirm={`Revoke "${t.name}"? Claude will lose access immediately.`}>Revoke</ActionButton>}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </Card>

        <Card title="Google Workspace (Calendar, Gmail, Drive)">
          <ul className="space-y-2 text-sm">
            <li className="flex gap-2"><Badge tone="accent">Via Claude</Badge><span>Use Claude&apos;s official Google connectors for email and calendar. Claude can read your calendar and mirror events into MentorOS with the <code>import_calendar_events</code> tool (scope <code>calendar:write</code>). MentorOS never writes back to Google.</span></li>
            <li className="flex gap-2"><Badge>Manual</Badge><span>Import an .ics export or add classes in the <Link href="/planner" className="text-accent hover:underline">Daily Planner</Link>.</span></li>
            <li className="flex gap-2"><Badge tone="warn">Direct API</Badge><span>Not connected. It needs your own Google Cloud OAuth client; the adapter interface is in <code>src/lib/integrations/google.ts</code> and the README lists what it would need. No connection is simulated.</span></li>
          </ul>
          <p className="mt-3 text-xs text-muted">Consequential actions (sending email, creating or deleting events) are never automatic. Claude must ask you before it performs them with its own connectors.</p>
        </Card>

        <Card title="Assistant context export">
          <p className="mb-3 text-sm text-muted">A full summary for Claude: profile, goals, owned resources, skills (self vs demonstrated), weaknesses, today&apos;s plan and recent progress. Paste it into a chat when the connector isn&apos;t available.</p>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={md} label="Copy as Markdown" />
            <Link href="/api/export/context.md" className={btn.secondary}>Download .md</Link>
            <Link href="/api/export/context.json" className={btn.secondary}>Download .json</Link>
          </div>
          <details className="mt-3">
            <summary className="text-sm text-accent">Preview</summary>
            <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-soft p-3 text-xs">{md}</pre>
          </details>
        </Card>

        <Card title="Your data" className="lg:col-span-2">
          <div className="grid gap-6 md:grid-cols-3">
            <div>
              <h3 className="text-sm font-medium">Export</h3>
              <p className="mt-1 text-sm text-muted">Everything MentorOS stores about you, as JSON (token hashes excluded).</p>
              <Link href="/api/export/all" className={`${btn.secondary} mt-2`}>Download all data</Link>
            </div>
            <div>
              <h3 className="text-sm font-medium">Delete all data</h3>
              <p className="mt-1 text-sm text-muted">Removes goals, tasks, resources, assessments, logs, plans, tokens and devices. Your login stays.</p>
              <ActionForm action={deleteAllData} confirm="Permanently delete all MentorOS data? This cannot be undone." className="mt-2 space-y-2">
                <input name="confirm" placeholder="Type DELETE" aria-label="Type DELETE to confirm" className={inputCls} />
                <SubmitButton variant="danger">Delete all data</SubmitButton>
              </ActionForm>
            </div>
            {ctx.mode === "supabase" && (
              <div>
                <h3 className="text-sm font-medium">Delete account</h3>
                <p className="mt-1 text-sm text-muted">Deletes your login and, through cascading keys, every row you own.</p>
                <ActionForm action={deleteAccount} confirm="Permanently delete your account and all data? This cannot be undone." className="mt-2 space-y-2">
                  <input name="confirm" placeholder="Type DELETE MY ACCOUNT" aria-label="Type DELETE MY ACCOUNT to confirm" className={inputCls} />
                  <SubmitButton variant="danger">Delete account</SubmitButton>
                </ActionForm>
              </div>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
