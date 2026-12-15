import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../playwright.config';

/**
 * sc-plow's before/after in the built app (the capability profile under 4x CPU throttling): an opt-in probe, never in
 * the default run, since its figures are the computer's it runs on. One worker, no retries, no screenshots, video or
 * trace.
 */
export default defineConfig({
  ...base,
  testDir: './e2e',
  testMatch: 'ui29-sc-plow.probe.ts',
  // The same one temporary folder and placeholder opening photo as every run (the base's path is from the app folder).
  globalSetup: './global-setup.ts',
  outputDir: join(__dirname, '../test-results/ui29-sc-plow', String(Date.now())),
  workers: 1,
  retries: 0,
  reporter: 'list',
  preserveOutput: 'always',
  use: { ...base.use, screenshot: 'off', video: 'off', trace: 'off' },
});
