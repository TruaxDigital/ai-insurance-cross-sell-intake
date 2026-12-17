import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // The portal lives at portal.getcertain.ca (2026-12-17). Send people on the old
  // vercel.app address there. API routes are left alone so Vercel Cron and any
  // in-flight calls keep working.
  async redirects() {
    return [
      {
        source: "/:path((?!api/).*)",
        has: [{ type: "host", value: "ai-insurance-cross-sell-intake.vercel.app" }],
        destination: "https://portal.getcertain.ca/:path",
        permanent: true,
      },
    ];
  },
};

export default config;
