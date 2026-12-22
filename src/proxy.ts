import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { supabasePublicConfig } from "@/lib/env";

// Refreshes the Supabase session cookie on each page request and sends
// signed-out visitors to /login. In demo mode (no Supabase config) it does
// nothing. API routes authenticate themselves (MCP tokens, cron secret).
const PUBLIC_PATHS = ["/login", "/auth", "/setup", "/offline"];

export async function proxy(request: NextRequest) {
  const cfg = supabasePublicConfig();
  if (!cfg) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  // Cookie changes and no-store headers from a token refresh. Whatever response
  // is returned must carry them, or the session is lost or could be cached.
  let applySession = (res: NextResponse) => res;
  const supabase = createServerClient(cfg.url, cfg.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        applySession = (res) => {
          for (const { name, value, options } of toSet) res.cookies.set(name, value, options);
          for (const [name, value] of Object.entries(headers ?? {})) res.headers.set(name, value);
          return res;
        };
        response = applySession(NextResponse.next({ request }));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const path = request.nextUrl.pathname;
  if (!data?.claims && !PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    return applySession(NextResponse.redirect(login));
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!api/|_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icons/|apple-icon|icon).*)",
  ],
};
