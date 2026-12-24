import { defineConfig } from '@playwright/test';
import base from './a31.playwright.config';

/**
 * The longest sabha alone (tests/e2e/a31-hard-soak.strict.ts), hours of it: no trace and no screenshots, which would
 * themselves fill the memory and the disk that are measured.
 */
export default defineConfig({
  ...base,
  testMatch: ['**/a31-hard-soak.strict.ts', '**/a31-hard-film.strict.ts', '**/a31-hard-holder.strict.ts'],
  use: { trace: 'off', screenshot: 'off', video: 'off' },
});
