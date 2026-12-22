"use client";

import { useActionState, useState } from "react";
import { btn, Field, inputCls } from "@/components/ui";
import { createApiToken, type TokenResult } from "./actions";

/** With allScopes, every permission starts ticked; the user can still untick any before creating. */
export function TokenForm({ scopes, allScopes = false }: { scopes: Record<string, string>; allScopes?: boolean }) {
  const [state, action, pending] = useActionState(createApiToken, { ok: true } as TokenResult);
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <form action={action} className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Token name"><input name="name" required maxLength={100} placeholder="Claude Duet" className={inputCls} /></Field>
          <Field label="Expires after">
            <select name="expires_days" defaultValue="90" className={inputCls}>
              <option value="30">30 days</option><option value="90">90 days</option><option value="365">1 year</option><option value="0">Never</option>
            </select>
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1 text-xs font-medium text-muted">Scopes (grant only what you need)</legend>
          <div className="space-y-1">
            {Object.entries(scopes).map(([k, v]) => (
              <label key={k} className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="scopes" value={k} defaultChecked={allScopes || k === "read"} disabled={k === "read"} className="mt-1" />
                <span><code className="text-xs">{k}</code> — <span className="text-muted">{v}</span></span>
              </label>
            ))}
            <input type="hidden" name="scopes" value="read" />
          </div>
        </fieldset>
        <button type="submit" disabled={pending} className={btn.primary}>{pending ? "Creating…" : "Create token"}</button>
      </form>
      {!state.ok && <p className="mt-2 text-sm text-bad">{state.error}</p>}
      {state.ok && state.token && (
        <div className="mt-3 rounded-lg border border-warn/40 bg-warn/10 p-3">
          <p className="text-sm font-medium">{state.message}</p>
          <div className="mt-2 flex gap-2">
            <code className="flex-1 overflow-x-auto whitespace-nowrap rounded bg-card px-2 py-1.5 text-xs">{state.token}</code>
            <button type="button" className={btn.secondary} onClick={() => navigator.clipboard.writeText(state.token!).then(() => setCopied(true))}>
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">Paste it in Claude as a request header: <code>Authorization: Bearer &lt;token&gt;</code>. Never commit it to Git.</p>
        </div>
      )}
    </div>
  );
}
