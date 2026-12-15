import { defineConfig } from '@playwright/test';
import base from '../playwright.config';

/** sc-pstart's start-up probe (tests/e2e/sc-pstart-startup.probe.ts): opt-in, one worker, no retry. */
export default defineConfig({
  ...base,
  testDir: './e2e',
  // The base's own globalSetup, named from this folder (its path is relative to the config's own folder).
  globalSetup: './global-setup.ts',
  testMatch: '**/sc-pstart-startup.probe.ts',
  timeout: 3_600_000,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: { ...base.use, trace: 'off', screenshot: 'off', video: 'off' },
});
