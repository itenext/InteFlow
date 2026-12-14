import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';

// One .env file at the repository root serves every app.
loadEnvConfig(path.resolve(process.cwd(), '../..'));

// Where the Next.js server forwards API calls. The browser always calls
// /api/v1/* on its own origin, so auth cookies stay first-party (Stage 2).
const apiInternalUrl = (
  process.env.API_INTERNAL_URL ?? 'http://localhost:4000'
).replace(/\/$/, '');

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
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
