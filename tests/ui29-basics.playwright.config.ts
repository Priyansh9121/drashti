import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../playwright.config';

/** A separate, explicitly filtered allocation; never silently enlarges the retained 96 parity cases. */
export default defineConfig({
  ...base,
  testDir: './e2e',
  testMatch: 'ui29-basics.spec.ts',
  globalSetup: undefined,
  outputDir: join(__dirname, '../work/ui29-basics-e2e', String(Date.now())),
  workers: 1,
  retries: 0,
  reporter: 'list',
  preserveOutput: 'always',
  use: { ...base.use, screenshot: 'off', video: 'off', trace: 'off' },
});
