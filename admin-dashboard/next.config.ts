import type { NextConfig } from 'next';
import path from 'node:path';

// The admin dashboard is its own Vercel project (Root Directory:
// admin-dashboard). Strict security headers: no framing, no sniffing, no
// referrer leak, and the page is never indexed.
//
// Content-Security-Policy: every browser request is same-origin (the pages
// call /api/* only; Firestore, Google OAuth and the main app are reached
// server side), fonts and charts (recharts, SVG) are bundled. Next's App
// Router inlines its bootstrap scripts and styles, hence 'unsafe-inline'.
// `next dev` also needs 'unsafe-eval' (React's dev tooling); production never
// gets it.
const dev = process.env.NODE_ENV !== 'production';
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // This folder is its own app inside the main repo: keep Next from treating
  // the repo root (the main app's lockfile) as the workspace root.
  turbopack: { root: path.resolve(__dirname) },
  outputFileTracingRoot: path.resolve(__dirname),
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=()' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Content-Security-Policy', value: CONTENT_SECURITY_POLICY },
        ],
      },
    ];
  },
};

export default nextConfig;
