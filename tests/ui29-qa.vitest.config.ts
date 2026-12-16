import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'tests/e2e/ui29-arrangement-contract.test.ts',
      'tests/e2e/ui29-native-menu-parity.test.ts',
      'tests/e2e/ui29-operator-motion-guards.test.ts',
      'tests/e2e/ui29-operator-motion-press.test.ts',
      'tests/e2e/ui29-operator-budget.test.ts',
      'tests/e2e/ui29-basics-contract.test.ts',
      'tests/e2e/ui29-flow-budget.test.ts',
      'tests/e2e/ui29-basics-mock-follow-up.test.ts',
      'tests/e2e/ui29-basics-strip-cards.test.ts',
    ],
    maxWorkers: 1,
    fileParallelism: false,
  },
});
