import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../playwright.config';

/**
 * One folder per run, named once, as tests/ui29-operator-motion-items.playwright.config.ts names its own (C100): a
 * worker loads this file again, and a failed test starts a new worker, so a name of its own each time it loads split
 * one run's output across folders.
 */
const RUN = (process.env['DRASHTI_OPMO_RUN'] ??= String(Date.now()));

/** Scoped local allocation only; no captures, trace or retry, and each run preserves its own output. */
export default defineConfig({
  ...base,
  testDir: './e2e',
  globalSetup: undefined,
  testMatch: '**/ui29-operator-motion.spec.ts',
  retries: 0,
  workers: 1,
  reporter: 'list',
  outputDir: join(process.cwd(), 'work', `ui29-operator-motion-${RUN}`),
  preserveOutput: 'always',
  use: { ...base.use, trace: 'off', screenshot: 'off', video: 'off' },
});
