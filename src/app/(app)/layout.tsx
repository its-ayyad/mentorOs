import { requireContext } from "@/lib/auth";
import { MobileNav, Sidebar } from "@/components/nav";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await requireContext();
  const footer = (
    <div className="space-y-2">
      <div className="truncate">{ctx.mode === "demo" ? "Local demo mode" : ctx.email}</div>
      {ctx.mode === "supabase" && (
        <form action="/auth/signout" method="post">
          <button type="submit" className="text-accent hover:underline">Sign out</button>
        </form>
      )}
    </div>
  );
  return (
    <div className="flex min-h-dvh">
      <Sidebar footer={footer} />
      <div className="min-w-0 flex-1">
        <MobileNav footer={footer} />
        {ctx.mode === "demo" && (
          <div className="border-b border-warn/30 bg-warn/10 px-4 py-2 text-xs text-warn">
            Local demo mode: Supabase is not configured, so data is stored in <code>.data/mentoros-demo.json</code> on this
            machine without login. Configure Supabase before deploying (see README).
          </div>
        )}
        <main className="safe-bottom mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
