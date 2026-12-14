import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../playwright.config';
/** Existing timeouts/assertions retained. Unique output preserves prior evidence; no generated pictures or cleanup. */
export default defineConfig({
  ...base,
  testDir: './e2e',
  testMatch: ['ui29-arrangement-matrix.spec.ts', 'ui29-arrangement-sabha-flow.spec.ts'],
  globalSetup: undefined,
  outputDir: join(__dirname, '../work/ui29-qa-e2e', String(Date.now())),
  workers: 1,
  retries: 0,
  reporter: 'list',
  preserveOutput: 'always',
  use: { ...base.use, screenshot: 'off', video: 'off', trace: 'off' },
});
