import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globalSetup: ['./src/test/global-setup.ts'],
    // DB test files truncate a shared database, so files must not run concurrently.
    fileParallelism: false,
  },
});
