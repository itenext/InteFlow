import { z } from 'zod';

/**
 * Every environment variable the backend reads, validated at startup.
 * A missing or invalid value stops the app with a clear message
 * instead of failing later in a confusing way.
 */
export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    DATABASE_URL: z
      .string({ error: 'DATABASE_URL is required. Copy .env.example to .env.' })
      .refine(
        (value) =>
          value.startsWith('postgresql://') || value.startsWith('postgres://'),
        'DATABASE_URL must be a PostgreSQL connection string (postgresql://...)',
      ),
    /** Trust X-Forwarded-For from these proxies (Next.js, load balancer). */
    TRUST_PROXY: z.string().default('loopback'),

    JWT_ACCESS_SECRET: z
      .string({
        error: 'JWT_ACCESS_SECRET is required. Copy .env.example to .env.',
      })
      .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    /** Access token lifetime in seconds (default 15 minutes). */
    JWT_ACCESS_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(60)
      .max(3600)
      .default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    REFRESH_TOKEN_REMEMBER_DAYS: z.coerce
      .number()
      .int()
      .min(1)
      .max(90)
      .default(30),
    /** Send cookies only over HTTPS. Defaults to true in production. */
    COOKIE_SECURE: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) =>
        value === undefined ? undefined : value === 'true',
      ),

    /** Login attempts allowed per IP + email in 15 minutes. */
    LOGIN_RATE_LIMIT: z.coerce.number().int().min(1).default(10),

    /**
     * File storage. "local" keeps files in a folder on this server (development);
     * "s3" uses any S3-compatible private bucket (chosen with hosting, Stage 8).
     */
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    /** Folder for the local driver, relative to the repository root. */
    STORAGE_LOCAL_DIR: z.string().default('.storage'),
    S3_ENDPOINT: z.string().optional(),
    S3_REGION: z.string().default('auto'),
    S3_BUCKET: z.string().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    S3_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
  })
  .superRefine((env, ctx) => {
    if (
      env.NODE_ENV === 'production' &&
      env.JWT_ACCESS_SECRET.startsWith('change-me')
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_ACCESS_SECRET'],
        message: 'Set a real random secret in production',
      });
    }
    if (env.STORAGE_DRIVER === 's3') {
      for (const key of [
        'S3_BUCKET',
        'S3_ACCESS_KEY_ID',
        'S3_SECRET_ACCESS_KEY',
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is required when STORAGE_DRIVER=s3`,
          });
        }
      }
    }
  })
  .transform((env) => ({
    ...env,
    COOKIE_SECURE: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
  }));

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}
