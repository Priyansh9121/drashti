import { defineConfig } from '@playwright/test';

/** The Performance check run quietly here, one scenario (tests/perf/perf-local.probe.ts): opt-in, never on CI. */
export default defineConfig({
  testDir: '../perf',
  globalSetup: '../global-setup.ts',
  testMatch: '**/perf-local.probe.ts',
  timeout: 660_000,
  workers: 1,
  retries: 0,
  reporter: 'list',
});
