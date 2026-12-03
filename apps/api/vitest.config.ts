import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'mysql://sched:sched@127.0.0.1:3306/sched_test',
      JWT_SECRET: 'test-secret-that-is-long-enough-123',
      CORS_ORIGINS: 'http://localhost:5173',
    },
    globalSetup: './test/global-setup.ts',
    testTimeout: 20000,
    hookTimeout: 30000,
    fileParallelism: false,
  },
})
