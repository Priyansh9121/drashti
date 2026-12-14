import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../playwright.config';

/** Capture-free owned acceptance run. The default global setup creates a picture and removes its root. */
export default defineConfig({
  ...base,
  testDir: './e2e',
  testMatch: 'ui29-sound-desk.spec.ts',
  globalSetup: undefined,
  outputDir: join(import.meta.dirname, '../work/sound-e2e', String(Date.now())),
  retries: 0,
  workers: 1,
  reporter: 'list',
  preserveOutput: 'always',
  use: { ...base.use, screenshot: 'off', trace: 'off', video: 'off' },
});
