import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../playwright.config';

/** Lead-requested N-only classic-scrollbar proof; preserve every profile/output and keep the original limits. */
export default defineConfig({
  ...base,
  testDir: './e2e',
  globalSetup: undefined,
  testMatch: '**/ui29-n-compact.spec.ts',
  retries: 0,
  workers: 1,
  reporter: 'list',
  outputDir: join(process.cwd(), 'work', `ui29-n-classic-${String(Date.now())}`),
  preserveOutput: 'always',
  use: { ...base.use, trace: 'off', screenshot: 'off', video: 'off' },
});
