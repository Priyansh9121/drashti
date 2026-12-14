import { defineConfig } from 'vitest/config';

/** Explicit LT source/guard lane; this does not run the app or the Performance scenario. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/e2e/ui29-lt-*.test.ts'],
    maxWorkers: 1,
    fileParallelism: false,
  },
});
