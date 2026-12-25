import { defineConfig } from '@playwright/test';

/**
 * alpha.30's speed, size and "any laptop" budgets (tests/perf/a30-budgets.probe.ts): opt-in on the owner's Mac, by
 * hand, never on CI, whose computers measure differently. One worker, no retry: a budget is met first time or not.
 */
export default defineConfig({
  testDir: '../perf',
  testMatch: '**/a30-budgets.probe.ts',
  globalSetup: '../global-setup.ts',
  timeout: 3_600_000,
  workers: 1,
  retries: 0,
  reporter: 'list',
});
