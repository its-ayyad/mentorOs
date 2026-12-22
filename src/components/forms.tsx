"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionResult } from "@/lib/actions";
import { btn, cx } from "./ui";

type Action = (prev: ActionResult, fd: FormData) => Promise<ActionResult>;

/** A form bound to a server action that shows its success or error message. */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
  confirm,
  showSuccess = true,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  confirm?: string;
  showSuccess?: boolean;
}) {
  const [state, formAction] = useActionState(action, { ok: true } as ActionResult);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && state.ok && state.message) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form
      ref={ref}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      <div aria-live="polite">
        {!state.ok && <p className="mt-2 rounded-md bg-bad/10 px-3 py-2 text-sm text-bad">{state.error}</p>}
        {state.ok && state.message && showSuccess && <p className="mt-2 text-sm text-ok">{state.message}</p>}
      </div>
    </form>
  );
}

export function SubmitButton({ children, variant = "primary", className }: { children: ReactNode; variant?: keyof typeof btn; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={cx(btn[variant], className)}>
      {pending ? "Working…" : children}
    </button>
  );
}

/** One-click server action (with optional confirmation) using hidden fields. */
export function ActionButton({
  action,
  fields,
  children,
  variant = "secondary",
  confirm,
  className,
}: {
  action: Action;
  fields: Record<string, string>;
  children: ReactNode;
  variant?: keyof typeof btn;
  confirm?: string;
  className?: string;
}) {
  return (
    <ActionForm action={action} confirm={confirm} showSuccess={false} className="inline">
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <SubmitButton variant={variant} className={cx("px-2 py-1 text-xs", className)}>
        {children}
      </SubmitButton>
    </ActionForm>
  );
}
