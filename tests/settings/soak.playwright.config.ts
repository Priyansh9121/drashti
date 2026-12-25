import { defineConfig } from '@playwright/test';
import base from './strict.playwright.config';

/**
 * The longest sabha alone (tests/e2e/hard/hard-soak.strict.ts), hours of it: no trace and no screenshots, which would
 * themselves fill the memory and the disk that are measured.
 */
export default defineConfig({
  ...base,
  testMatch: ['**/hard-soak.strict.ts', '**/hard-film.strict.ts', '**/hard-holder.strict.ts'],
  use: { trace: 'off', screenshot: 'off', video: 'off' },
});
