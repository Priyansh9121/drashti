import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../../playwright.config';

/**
 * The real-app follow-up to the review page's mock BASICS reds (points 4, 7 and 10): an opt-in probe, never in the
 * default run. One worker, no retries, no screenshots, video or trace.
 */
export default defineConfig({
  ...base,
  testDir: '../e2e',
  testMatch: 'ui29-sc-basics.probe.ts',
  // The same one temporary folder and placeholder opening photo as every run (the base's path is from the app folder).
  globalSetup: '../global-setup.ts',
  outputDir: join(__dirname, '../../test-results/ui29-sc-basics', String(Date.now())),
  workers: 1,
  retries: 0,
  reporter: 'list',
  preserveOutput: 'always',
  use: { ...base.use, screenshot: 'off', video: 'off', trace: 'off' },
});
