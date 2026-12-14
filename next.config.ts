import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  // Authenticated, per-user financial pages are always rendered dynamically.
  cacheComponents: false,
  serverExternalPackages: ["exceljs", "archiver", "@react-pdf/renderer"],
  // PDF fonts (Noto Sans SC for Chinese names) are read from disk at runtime
  outputFileTracingIncludes: {
    "/api/pdf/**": ["./assets/fonts/**"],
    "/api/exports/**": ["./assets/fonts/**"],
    "/api/accountant/**": ["./assets/fonts/**"],
    "/api/public/**": ["./assets/fonts/**"],
    "/accountant/**": ["./assets/fonts/**"],
  },
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
