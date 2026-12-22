"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cx } from "./ui";

const MAIN = [
  { href: "/", label: "Dashboard", icon: "◧" },
  { href: "/mentor", label: "Talk to your mentor", icon: "◉" },
  { href: "/planner", label: "Daily Planner", icon: "◷" },
];
// Supporting views: records and detail behind the conversation. Nothing here is a required step.
const RECORDS = [
  { href: "/goals", label: "Goals", icon: "◎" },
  { href: "/resources", label: "Resource Library", icon: "▤" },
  { href: "/skills", label: "Skill Assessments", icon: "◈" },
  { href: "/trainer", label: "Coding Trainer", icon: "⌘" },
  { href: "/roadmap", label: "Engineering Roadmap", icon: "⇢" },
  { href: "/log", label: "Activity Log", icon: "✎" },
  { href: "/reviews", label: "Daily Reviews", icon: "☑" },
  { href: "/analytics", label: "Progress Analytics", icon: "▲" },
  { href: "/profile", label: "My Profile", icon: "☺" },
  { href: "/settings", label: "Settings & Integrations", icon: "⚙" },
];
const NAV = [...MAIN, ...RECORDS];

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
}

function Links({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const link = (n: (typeof NAV)[number]) => (
    <Link
      key={n.href}
      href={n.href}
      onClick={onNavigate}
      aria-current={isActive(path, n.href) ? "page" : undefined}
      className={cx(
        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition",
        isActive(path, n.href) ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-soft hover:text-fg",
      )}
    >
      <span aria-hidden className="w-4 text-center">{n.icon}</span>
      {n.label}
    </Link>
  );
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {MAIN.map(link)}
      <div className="mt-4 px-3 pb-1 text-xs font-medium text-muted">Records & details</div>
      {RECORDS.map(link)}
    </nav>
  );
}

export function Sidebar({ footer }: { footer: React.ReactNode }) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line bg-card p-4 lg:flex">
      <Link href="/" className="mb-6 flex items-center gap-2 px-2">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-sm font-bold text-accent-fg">M</span>
        <span className="font-semibold">MentorOS</span>
      </Link>
      <div className="flex-1 overflow-y-auto">
        <Links />
      </div>
      <div className="border-t border-line pt-3 text-xs text-muted">{footer}</div>
    </aside>
  );
}

export function MobileNav({ footer }: { footer: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const current = NAV.find((n) => isActive(path, n.href));
  return (
    <div className="safe-top sticky top-0 z-30 border-b border-line bg-card/95 backdrop-blur lg:hidden">
      <div className="flex items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent text-xs font-bold text-accent-fg">M</span>
          <span className="text-sm font-semibold">{current?.label ?? "MentorOS"}</span>
        </Link>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="mobile-menu"
          className="rounded-lg border border-line px-3 py-1.5 text-sm"
        >
          {open ? "Close" : "Menu"}
        </button>
      </div>
      {open && (
        <div id="mobile-menu" className="max-h-[75dvh] overflow-y-auto border-t border-line p-3">
          <Links onNavigate={() => setOpen(false)} />
          <div className="mt-3 border-t border-line pt-3 text-xs text-muted">{footer}</div>
        </div>
      )}
    </div>
  );
}
