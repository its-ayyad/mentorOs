import { NextResponse, type NextRequest } from "next/server";
import { createSessionClient } from "@/lib/supabase/server";

// Email confirmation link target: exchanges the one-time code for a session.
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const dest = req.nextUrl.clone();
  dest.search = "";
  if (code) {
    const supabase = await createSessionClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    dest.pathname = error ? "/login" : "/onboarding";
  } else dest.pathname = "/login";
  return NextResponse.redirect(dest);
}
