import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../playwright.config';

/** One Main-granted actual90s pilot; discovery does not consume the grant. No build or deleting global setup. */
export default defineConfig({
  ...base,
  testDir: './e2e',
  testMatch: 'ui29-basics-focus-pilot.spec.ts',
  globalSetup: undefined,
  outputDir: join(__dirname, '../work/ui29-basics-pilot', String(Date.now())),
  workers: 1,
  retries: 0,
  reporter: 'list',
  preserveOutput: 'always',
  use: { ...base.use, screenshot: 'off', video: 'off', trace: 'off' },
});
