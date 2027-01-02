import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globalSetup: ['./src/test/global-setup.ts'],
    // DB test files truncate a shared database, so files must not run concurrently.
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      // Only where a silent gap would hurt most: merge gating, events and the job queue.
      include: [
        'src/modules/pulls/{mergeability,merge.service,protection.*}.ts',
        'src/modules/{events,jobs}/**/*.ts',
      ],
      exclude: ['**/*.test.ts', '**/*.schema.ts', '**/*.openapi.ts', '**/index.ts'],
      reporter: ['text'],
      thresholds: {
        'src/modules/pulls/**': { lines: 95, branches: 70, functions: 95 },
        'src/modules/events/**': { lines: 95, branches: 75, functions: 95 },
        'src/modules/jobs/**': { lines: 90, branches: 80, functions: 90 },
      },
    },
  },
});
