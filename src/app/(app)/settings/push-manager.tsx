"use client";

import { Suspense, use, useState, useTransition } from "react";
import { browser } from "react-dom";
import { btn } from "@/components/ui";
import { removePushSubscription, savePushSubscription, sendTestPush } from "./actions";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

interface Env {
  supported: boolean;
  standalone: boolean;
  ios: boolean;
  permission: NotificationPermission | "unsupported";
  endpoint: string | null;
}

async function detect(): Promise<Env> {
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  if (!supported) return { supported, standalone, ios, permission: "unsupported", endpoint: null };
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  const sub = await reg.pushManager.getSubscription();
  return { supported, standalone, ios, permission: Notification.permission, endpoint: sub?.endpoint ?? null };
}

// Browser-only state: created once on the client, never during server render.
let envPromise: Promise<Env> | null = null;
const browserEnv = () => (envPromise ??= detect());

export function PushManager({ vapidPublicKey }: { vapidPublicKey: string | null }) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Checking this browser…</p>}>
      <PushManagerInner vapidPublicKey={vapidPublicKey} />
    </Suspense>
  );
}

function PushManagerInner({ vapidPublicKey }: { vapidPublicKey: string | null }) {
  use(browser("Push support depends on this browser's service worker and permission state."));
  const initial = use(browserEnv());
  const [env, setEnv] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  if (!vapidPublicKey) return <p className="text-sm text-warn">Push is not configured on the server: set the VAPID environment variables (see README).</p>;
  if (!env.supported) {
    return (
      <p className="text-sm text-warn">
        This browser does not support Web Push{env.ios && !env.standalone ? ". On iPhone, first add MentorOS to the Home Screen (Share → Add to Home Screen) and open it from there." : "."}
      </p>
    );
  }

  const subscribe = () => start(async () => {
    setMsg(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setEnv({ ...env, permission });
        setMsg({ ok: false, text: "Permission was not granted. You can change it in the browser or iOS Settings → Notifications." });
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) });
      const res = await savePushSubscription(JSON.parse(JSON.stringify(sub)));
      setEnv({ ...env, permission, endpoint: sub.endpoint });
      setMsg(res.ok ? { ok: true, text: res.message ?? "Subscribed" } : { ok: false, text: res.error });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Subscription failed" });
    }
  });

  const unsubscribe = () => start(async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await sub.unsubscribe();
      await removePushSubscription(sub.endpoint);
    }
    setEnv({ ...env, endpoint: null });
    setMsg({ ok: true, text: "This device is unsubscribed" });
  });

  const test = () => start(async () => {
    const res = await sendTestPush();
    setMsg(res.ok ? { ok: true, text: res.message ?? "Sent" } : { ok: false, text: res.error });
  });

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
        <div><dt className="text-xs text-muted">Permission</dt><dd>{env.permission}</dd></div>
        <div><dt className="text-xs text-muted">This device</dt><dd>{env.endpoint ? "Subscribed" : "Not subscribed"}</dd></div>
        <div><dt className="text-xs text-muted">Installed app</dt><dd>{env.standalone ? "Yes" : "No (browser tab)"}</dd></div>
      </dl>
      <div className="flex flex-wrap gap-2">
        {env.endpoint ? (
          <>
            <button type="button" onClick={test} disabled={pending} className={btn.primary}>Send test notification</button>
            <button type="button" onClick={unsubscribe} disabled={pending} className={btn.secondary}>Unsubscribe this device</button>
          </>
        ) : (
          <button type="button" onClick={subscribe} disabled={pending || env.permission === "denied"} className={btn.primary}>Enable notifications on this device</button>
        )}
      </div>
      {env.permission === "denied" && <p className="text-sm text-warn">Notifications are blocked for this site. Re-enable them in browser/iOS settings.</p>}
      {msg && <p className={`text-sm ${msg.ok ? "text-ok" : "text-bad"}`}>{msg.text}</p>}
    </div>
  );
}
