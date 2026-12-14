import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/e2e/ui29-arrangement-contract.test.ts'],
    maxWorkers: 1,
    fileParallelism: false,
  },
});
