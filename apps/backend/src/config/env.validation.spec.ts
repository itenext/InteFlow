import { validateEnv } from './env.validation.js';

describe('validateEnv', () => {
  const base = {
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/inteflow',
    JWT_ACCESS_SECRET: 'a-very-long-test-secret-of-32-characters!',
  };

  it('applies defaults and parses CORS origins', () => {
    const env = validateEnv({
      ...base,
      CORS_ORIGINS: 'http://localhost:3000, https://app.example.com',
    });
    expect(env.API_PORT).toBe(4000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.CORS_ORIGINS).toEqual([
      'http://localhost:3000',
      'https://app.example.com',
    ]);
  });

  it('rejects a missing DATABASE_URL with a clear message', () => {
    expect(() =>
      validateEnv({ JWT_ACCESS_SECRET: base.JWT_ACCESS_SECRET }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rejects a non-PostgreSQL DATABASE_URL', () => {
    expect(() => validateEnv({ ...base, DATABASE_URL: 'mysql://x' })).toThrow(
      /PostgreSQL/,
    );
  });

  it('rejects an invalid port', () => {
    expect(() => validateEnv({ ...base, API_PORT: 'abc' })).toThrow(/API_PORT/);
  });

  it('requires a strong JWT secret', () => {
    expect(() => validateEnv({ ...base, JWT_ACCESS_SECRET: 'short' })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });

  it('rejects the example secret in production', () => {
    expect(() =>
      validateEnv({
        ...base,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'change-me-to-a-long-random-string-0123456789',
      }),
    ).toThrow(/real random secret/);
  });

  it('uses secure cookies by default only in production', () => {
    expect(validateEnv(base).COOKIE_SECURE).toBe(false);
    expect(validateEnv({ ...base, NODE_ENV: 'production' }).COOKIE_SECURE).toBe(
      true,
    );
  });
});
