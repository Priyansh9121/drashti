import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../playwright.config';

/** Scoped local allocation only; no captures, trace or retry, and each run preserves its own output. */
export default defineConfig({
  ...base,
  testDir: './e2e',
  globalSetup: './global-setup.ts',
  testMatch: '**/ui29-operator-motion.spec.ts',
  retries: 0,
  workers: 1,
  reporter: 'list',
  outputDir: join(process.cwd(), 'work', `ui29-operator-motion-${String(Date.now())}`),
  preserveOutput: 'always',
  use: { ...base.use, trace: 'off', screenshot: 'off', video: 'off' },
});
