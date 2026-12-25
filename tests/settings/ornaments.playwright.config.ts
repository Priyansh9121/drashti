import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from '../../playwright.config';

/**
 * BASICS point 12 on the built app (e2e/old-probes/ui29-ornaments.probe.ts): opt-in, never in the default suite. Run after
 * electron-vite build: playwright test -c tests/settings/ornaments.playwright.config.ts. UI29_ORNAMENTS_OUT=<file> keeps
 * every finding as JSON.
 */
export default defineConfig({
  ...base,
  testDir: '../e2e',
  testMatch: 'ui29-ornaments.probe.ts',
  // The suite's one temporary folder for the run (base's path is relative to the repository's root).
  globalSetup: join(__dirname, '../global-setup.ts'),
  outputDir: join(__dirname, '../../test-results/ui29-ornaments'),
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: { ...base.use, screenshot: 'off', video: 'off', trace: 'off' },
});
