import type { NextConfig } from "next";

// Note: the scaffold enables Cache Components + partial prefetching. This app is fully
// per-user and authenticated, so everything is dynamic; we run without them (see DECISIONS.md D-048).
const isProd = process.env.NODE_ENV === "production";

/** Headers every response carries. The Content Security Policy is separate: it needs a nonce per request, so it is set in src/proxy.ts. */
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Camera, microphone and screen capture are for recording video check-ins (and the camera for barcodes), on this site only.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // App routes carry health data: keep them out of search indexes.
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  // HTTPS only, for two years. Only sent in production (it has no meaning over plain http on localhost).
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      {
        // The service worker must never be served from a cache, or a bad one could stick around.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
