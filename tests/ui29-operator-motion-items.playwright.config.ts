import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../playwright.config';

/** One folder per run: a worker loads this file again, and a failed test starts a new worker. */
const RUN = (process.env['DRASHTI_OPMO_RUN'] ??= String(Date.now()));

/** sc-opmo: the 14 operator motions and the Inspector's D-01 on their native routes. Scoped local allocation only. */
export default defineConfig({
  ...base,
  testDir: './e2e',
  globalSetup: undefined,
  testMatch: '**/ui29-operator-motion-items.spec.ts',
  retries: 0,
  workers: 1,
  reporter: 'list',
  outputDir: join(process.cwd(), 'test-results', `ui29-operator-motion-items-${RUN}`),
  preserveOutput: 'always',
  use: { ...base.use, trace: 'off', screenshot: 'off', video: 'off' },
});
