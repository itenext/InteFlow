import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';

// One .env file at the repository root serves every app. Next.js has
// already loaded this app's own folder (which has no .env), so force a
// reload from the root.
loadEnvConfig(
  path.resolve(process.cwd(), '../..'),
  process.env.NODE_ENV !== 'production',
  console,
  true,
);

// Where the Next.js server forwards API calls. The browser always calls
// /api/v1/* on its own origin, so auth cookies stay first-party (Stage 2).
const apiInternalUrl = (
  process.env.API_INTERNAL_URL ?? 'http://localhost:4000'
).replace(/\/$/, '');

const isDev = process.env.NODE_ENV === 'development';

// HTTPS-only headers (HSTS, upgrade-insecure-requests) are sent only when
// the site is served over HTTPS: every origin in CORS_ORIGINS is https.
// On a local PC (http://localhost:3000) they would break the app.
const siteOrigins = (process.env.CORS_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const servedOverHttps =
  siteOrigins.length > 0 &&
  siteOrigins.every((origin) => origin.startsWith('https://'));
const realtimeUrl = process.env.NEXT_PUBLIC_REALTIME_URL ?? '';

/**
 * Where the browser may connect besides this site: the realtime server
 * when it runs on another origin (development), and the file storage
 * endpoint that uploads go to (CSP_CONNECT_SRC, e.g. the bucket's origin).
 */
function connectSources(): string {
  const extra = (process.env.CSP_CONNECT_SRC ?? '')
    .split(/[\s,]+/)
    .filter(Boolean);
  if (realtimeUrl) {
    const origin = new URL(realtimeUrl).origin;
    extra.push(origin, origin.replace(/^http/, 'ws'));
  }
  return ["'self'", ...new Set(extra)].join(' ');
}

// Next.js needs inline scripts for its bootstrap; with static pages a
// nonce is not available, so 'unsafe-inline' is the documented setting.
// 'unsafe-eval' is only for React's development tooling.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  `connect-src ${connectSources()}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(servedOverHttps ? ['upgrade-insecure-requests'] : []),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=()',
  },
  ...(servedOverHttps
    ? [
        {
          key: 'Strict-Transport-Security',
          value: 'max-age=31536000; includeSubDomains',
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  // Read from the root .env (loaded above) and inlined into the browser
  // bundle. Empty means "same origin" (production behind one domain).
  env: {
    NEXT_PUBLIC_REALTIME_URL: realtimeUrl,
  },
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: {
    // Development file uploads (local storage) pass through this server:
    // allow the 25 MB file limit plus headroom.
    proxyClientMaxBodySize: '26mb',
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
  async rewrites() {
    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiInternalUrl}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
