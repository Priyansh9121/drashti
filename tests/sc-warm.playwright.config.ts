import { defineConfig } from '@playwright/test';

/**
 * sc-warm's opt-in probe (tests/e2e/sc-warm-first-show.probe.ts), started by hand, never in the default run: the first
 * alpha.29 template's frames on a hall screen in an earlier build (SC_WARM_BEFORE) and this one.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/sc-warm-*.probe.ts',
  globalSetup: './global-setup.ts',
  timeout: 900_000,
  workers: 1,
  retries: 0,
  reporter: 'list',
});
