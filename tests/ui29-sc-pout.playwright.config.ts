import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../playwright.config';

/**
 * sc-pout's audience-output cost probe (alpha.29): opt-in, never in the default run. One build per run
 * (DRASHTI_E2E_APP_DIR names an earlier one); the figures go to DRASHTI_POUT_OUT.
 */
export default defineConfig({
  ...base,
  testDir: './e2e',
  testMatch: ['ui29-sc-pout.probe.ts'],
  // One temporary folder for the run, removed at the end, and the link guard (as every e2e run).
  globalSetup: './global-setup.ts',
  outputDir: join(__dirname, '../test-results/ui29-sc-pout', String(Date.now())),
  timeout: 300_000,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: { ...base.use, screenshot: 'off', video: 'off', trace: 'off' },
});
