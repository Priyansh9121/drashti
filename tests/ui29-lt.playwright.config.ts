import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../playwright.config';

/** Allocation-only real App chunks. The unchanged90s/20s timeouts apply; no global pictures/profile cleanup. */
export default defineConfig({
  ...base,
  testDir: './e2e',
  testMatch: 'ui29-lt-saved-app.spec.ts',
  globalSetup: undefined,
  outputDir: join(__dirname, '../work/ui29-lt-e2e', String(Date.now())),
  workers: 1,
  retries: 0,
  reporter: 'list',
  preserveOutput: 'always',
  use: { ...base.use, screenshot: 'off', video: 'off', trace: 'off' },
});
