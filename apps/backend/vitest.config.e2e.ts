import { defineConfig } from 'vitest/config';
import { testDatabaseUrl } from './test/setup/test-database.js';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/setup/global-setup.ts'],
    // Real environment variables win over the .env file, so the app under
    // test connects to the separate test database.
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl(),
      STORAGE_DRIVER: 'local',
      STORAGE_LOCAL_DIR: '/tmp/inteflow-test-storage',
    },
    // Test files share one database: run them one after another.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
