import type { NextConfig } from "next";
import { leakedKeyVariables } from "./src/lib/supabase/keys";

// NEXT_PUBLIC_* values are compiled into browser code, so refuse to start or
// build when one of them holds a key that bypasses Row Level Security.
const leaked = leakedKeyVariables(process.env);
if (leaked.length > 0) {
  throw new Error(
    `${leaked.join(", ")} contains a Supabase secret/service_role key and would expose it to the browser. ` +
      "Move it to SUPABASE_SECRET_KEY, and rotate the key if this was ever deployed.",
  );
}

// MentorOS is a fully personal, authenticated app: every page depends on the
// signed-in user, so we keep the classic dynamic rendering model instead of
// Cache Components (no static shells of personal data).
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  serverExternalPackages: ["web-push", "@electric-sql/pglite"],
  // Calendar files and large resource imports go through Server Actions.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  async headers() {
    const security = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ];
    return [
      { source: "/:path*", headers: security },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
