import { defineConfig } from '@playwright/test';
import suite from '../playwright.config';

const base = { ...suite };
delete base.projects;
export default defineConfig({
  ...base,
  testDir: 'e2e',
  testMatch: '**/zz-ownerwalk.strict.ts',
  testIgnore: [],
  globalSetup: './global-setup.ts',
  outputDir: process.env['OW_OUT'] ? `${process.env['OW_OUT']}/results` : '../test-results/ownerwalk',
  use: { trace: 'off', screenshot: 'off' },
  workers: 1,
  retries: 0,
  forbidOnly: false,
  failOnFlakyTests: false,
  reporter: 'list',
});
