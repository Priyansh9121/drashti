import { defineConfig } from '@playwright/test';
import suite from '../playwright.config';

// Its own projects (the suite's are split by spec name, and would leave these out).
const base = { ...suite };
delete base.projects;

/**
 * alpha.31's strict local runs (tests/e2e/*.strict.ts): on the owner's Mac, quietly, through the heavy lane, never
 * on CI. No retry: a test that passes only the second time has failed.
 *   A31_ONLY=<a design's or a case's id>   that one alone
 *   A31_PART=2/7                           one night's part of the combinations
 *   A31_CPU=4                              the screens' pages slowed 4 times, as a slow laptop
 */
export default defineConfig({
  ...base,
  testDir: 'e2e',
  testMatch: ['**/a31-*.strict.ts', '**/lower-thirds-*.strict.ts', '**/moments-*.strict.ts'],
  testIgnore: [],
  globalSetup: './global-setup.ts',
  workers: 1,
  retries: 0,
  reporter: 'list',
});
