import type { NextConfig } from "next";
import { hiddenAgents } from "./src/config/hidden-agents";
import {
  HERO_EXTRA_WIDTHS,
  PHOTO_CACHE_SECONDS,
  PHOTO_QUALITY,
  PHOTO_WIDTHS,
  THUMB_WIDTHS,
} from "./src/config/images";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const isProduction = process.env.NODE_ENV === "production";
/**
 * The fake MLS photo host the tests use (e2e/fixtures/photo-host.mjs) is on 127.0.0.1, which
 * the optimizer refuses by default (SSRF protection). Allow loopback in development, and in a
 * local `next start` only when E2E_PHOTO_HOST says so. Never set E2E_PHOTO_HOST on Vercel.
 */
const allowFixtureHost = !isProduction || !!process.env.E2E_PHOTO_HOST;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  /**
   * Inlined into the bundle at build time: the Georgia MLS disclaimer's "Last updated" falls
   * back to it before the feed's first successful sync (src/lib/mls-copyright.ts).
   */
  env: {
    BUILD_TIME: new Date().toISOString(),
    /**
     * Cloudflare Turnstile's site key (src/lib/turnstile.ts), built in only when the build has
     * the secret too, so the forms never run a check the server can't verify; otherwise "".
     * Always inlined: Next inlines a NEXT_PUBLIC_ variable only when the build has it, so the
     * server would otherwise read it at run time and could expect tokens the browser was never
     * built to send.
     */
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.TURNSTILE_SECRET_KEY?.trim()
      ? (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "")
      : "",
  },
  /**
   * Listing photos from Georgia MLS and from links agents paste can be on any host, and
   * arrive full size, so any http(s) host may be resized (src/lib/photos.ts decides which
   * photos go through here: everything except a CDN that resizes on its own). Only the widths
   * and the one quality in src/config/images.ts are made, and only AVIF, with WebP as the
   * fallback (or the original format for clients that accept neither).
   * See ARCHITECTURE.md → "Photos".
   */
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**" },
      { protocol: "http", hostname: "**" },
    ],
    deviceSizes: [...PHOTO_WIDTHS, ...HERO_EXTRA_WIDTHS],
    imageSizes: [...THUMB_WIDTHS],
    qualities: [PHOTO_QUALITY],
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: PHOTO_CACHE_SECONDS,
    // MLS originals are a few MB; nothing legitimate is near this.
    maximumResponseBody: 25_000_000,
    maximumRedirects: 3,
    dangerouslyAllowLocalIP: allowFixtureHost,
  },
  experimental: {
    // Enables `forbidden()` for role-gated pages (renders app/forbidden.tsx with a 403).
    authInterrupts: true,
  },
  /**
   * Hidden agents' photos (src/config/hidden-agents.ts) are a 301 to /agents: files in
   * public/, which the proxy never sees (its matcher skips /team), and redirects come first.
   * So is the image optimizer's URL for each (/_next/image?url=<photo path>), matched on `url`.
   */
  async redirects() {
    const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return hiddenAgents.flatMap((a) =>
      a.photoPaths.flatMap((source) => [
        { source, destination: "/agents", statusCode: 301 },
        {
          source: "/_next/image",
          has: [{ type: "query" as const, key: "url", value: `^${escapeRegex(source)}$` }],
          destination: "/agents",
          statusCode: 301,
        },
      ]),
    );
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // Versioned MapLibre worker copied at install time — safe to cache forever.
        source: "/vendor/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
