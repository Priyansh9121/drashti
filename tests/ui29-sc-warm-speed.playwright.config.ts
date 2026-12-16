import { defineConfig } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import base from '../playwright.config';

/** sc-warm's opt-in warm-up timing probes (tests/e2e/ui29-sc-warm-speed.probe.ts; with WOUT_OUT, ui29-sc-warm-outputs.probe.ts): the usual temporary root and placeholder opening photo, no captures or retry; output outside the repo. */
export default defineConfig({
  ...base,
  testDir: './e2e',
  testMatch: process.env['WOUT_OUT'] ? '**/ui29-sc-warm-outputs.probe.ts' : '**/ui29-sc-warm-speed.probe.ts',
  globalSetup: './global-setup.ts',
  retries: 0,
  workers: 1,
  reporter: 'list',
  outputDir: join(
    process.env['WSPEED_OUT'] ?? process.env['WOUT_OUT'] ?? join(tmpdir(), 'sc-warm-speed'),
    'playwright',
  ),
  preserveOutput: 'failures-only',
  use: { ...base.use, trace: 'off', screenshot: 'off', video: 'off' },
});
