import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  // Route C in the app with no stand-in (alpha.23, cap-realc): alpha.22's real caption packs and the live captions
  // engine, which CI fetches in a step of its own in the "End-to-end and installers" job (ci.yml). The parts leave
  // both specs out; that step (DRASHTI_E2E_REAL_CAPTIONS=1) names them.
  // alpha.29 (the lead, 16 Dec, from the Windows quick check 49657583698): the suite is the .spec.ts files only.
  // tests/e2e also holds Vitest's *.test.ts (its own unit project runs them), which Playwright cannot load: listed with
  // the whole suite they stop every part. And seven real-app sweeps run only under their own configs (tests/ui29-*
  // .playwright.config.ts, which spread this one) with the input each needs; without it they fail, and
  // ui29-basics.spec.ts throws as it loads (stopping a whole part) and lists 4800 cells. So each is left out unless its
  // input is set, as the real caption specs are.
  testIgnore: [
    '**/*.test.ts',
    '**/*.test.tsx',
    ...(process.env['DRASHTI_E2E_REAL_CAPTIONS'] === '1'
      ? []
      : ['**/caption-ai-chain.spec.ts', '**/caption-ai-real.spec.ts']),
    ...(process.env['UI29_BASICS_SCOPE'] ? [] : ['**/ui29-basics.spec.ts']),
    ...(process.env['UI29_BASICS_PILOT_CANDIDATE'] ? [] : ['**/ui29-basics-focus-pilot.spec.ts']),
    ...(process.env['UI29_BASICS_REGRESSION_CANDIDATE'] ? [] : ['**/ui29-basics-focus-regression.spec.ts']),
    ...(process.env['UI29_QA_HANDOFF']
      ? []
      : ['**/ui29-arrangement-matrix.spec.ts', '**/ui29-arrangement-sabha-flow.spec.ts']),
    ...(process.env['UI29_LT_COMPAT_CANDIDATE'] ? [] : ['**/ui29-lt-saved-app.spec.ts']),
    ...(Object.keys(process.env).some((k) => /^UI29_SOUND_[A-Z]+_COMBINATION$/u.test(k))
      ? []
      : ['**/ui29-sound-desk.spec.ts']),
    // The flash check of all 108 templates saved before alpha.29 (about 17 min on a Mac): a long sweep, so it is run
    // with its input, UI29_FLASH_SAVED=1, and kept out of the gate's parts (the lead, 16 Dec 2026). The default suite
    // keeps a saved template of each tier (flash-29-bright, -screens, -studio, -reduced).
    ...(process.env['UI29_FLASH_SAVED'] ? [] : ['**/flash-29-saved.spec.ts']),
  ],
  // One temporary folder for the run, removed at the end (tests/global-setup.ts).
  globalSetup: './tests/global-setup.ts',
  timeout: 90_000,
  // 20 s (Session 57): a fresh CI Mac's first app, its first output's fonts and warm-up, or its first window, can take
  // longer than 10 s; a condition must still come true, and timings the tests prove are their own explicit limits.
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  // On CI (Sessions 31–36, TST-3): a .only left in fails the run, and so does a test that passes only on
  // its retry (the retry stays, so the first attempt's trace and screenshots are kept).
  forbidOnly: Boolean(process.env['CI']),
  failOnFlakyTests: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 1 : 0,
  // On CI each failed attempt is also said as it ends (FAIL_TEXT, tests/e2e/fail-text-reporter.ts): a run cancelled
  // before the list reporter's end block (GA29i, 17 Dec) still says what failed and why.
  reporter: process.env['CI']
    ? [['list'], ['./tests/e2e/fail-text-reporter.ts'], ['html', { open: 'never' }]]
    : 'list',
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  // A test's own folder (its crash files, Session 39, among them) is kept only when it fails, so a failed
  // run's report carries them and a green run's stays small (README, "When Drashti crashes in a test").
  preserveOutput: 'failures-only',
});
