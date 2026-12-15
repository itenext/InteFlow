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

const nextConfig: NextConfig = {
  // Read from the root .env (loaded above) and inlined into the browser
  // bundle. Empty means "same origin" (production behind one domain).
  env: {
    NEXT_PUBLIC_REALTIME_URL: process.env.NEXT_PUBLIC_REALTIME_URL ?? '',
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
