import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../playwright.config';

/** Prepared post-pilot regression; this configuration does not extend or reuse the single diagnostic grant. */
export default defineConfig({
  ...base,
  testDir: './e2e',
  testMatch: 'ui29-basics-focus-regression.spec.ts',
  globalSetup: undefined,
  outputDir: join(__dirname, '../work/ui29-basics-focus-regression', String(Date.now())),
  workers: 1,
  retries: 0,
  reporter: 'list',
  preserveOutput: 'always',
  use: { ...base.use, screenshot: 'off', video: 'off', trace: 'off' },
});
