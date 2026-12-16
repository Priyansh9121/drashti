import { defineConfig } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import base from '../playwright.config';

/** sc-panim's opt-in trace probe (tests/e2e/ui29-sc-panim.probe.ts): the usual temporary root and placeholder opening photo, no captures or retry; output outside the repo. */
export default defineConfig({
  ...base,
  testDir: './e2e',
  testMatch: '**/ui29-sc-panim*.probe.ts',
  globalSetup: './global-setup.ts',
  retries: 0,
  workers: 1,
  reporter: 'list',
  outputDir: join(process.env['PANIM_OUT'] ?? join(tmpdir(), 'sc-panim'), 'playwright'),
  preserveOutput: 'failures-only',
  use: { ...base.use, trace: 'off', screenshot: 'off', video: 'off' },
});
