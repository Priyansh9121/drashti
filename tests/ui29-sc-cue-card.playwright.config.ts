import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../playwright.config';

/**
 * CUE-CARD-ROWS: the cued video card at every width from alpha.29's 300 px LIVE up, an opt-in probe, never in the
 * default run. One worker, no retries, no screenshots, video or trace.
 */
export default defineConfig({
  ...base,
  testDir: './e2e',
  testMatch: 'ui29-sc-cue-card.probe.ts',
  // The same one temporary folder and placeholder opening photo as every run (the base's path is from the app folder).
  globalSetup: './global-setup.ts',
  outputDir: join(__dirname, '../test-results/ui29-sc-cue-card', String(Date.now())),
  workers: 1,
  retries: 0,
  reporter: 'list',
  preserveOutput: 'always',
  use: { ...base.use, screenshot: 'off', video: 'off', trace: 'off' },
});
