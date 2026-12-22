import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { reviewedTestPatterns } from './scripts/alpha30-reviewed-deferrals.mjs';
import { defineConfig, type PlaywrightTestConfig } from '@playwright/test';

/**
 * The specs ci.yml's Mac parts run first (alpha.29, O74, 17 Dec): every CI Mac job slows from about 2 h in (WebKit's
 * pages drew once each ~15.7 s), and these are the ones its rules name: the five that failed past 95 min (stage-screen,
 * phone-swipes, phone-targets, help-switch, help-targets), the chat, one-at-a-time and secelectron specs that must start
 * by 90 min, the known slow-window failures and video-cue-still (by ~60) and two GPU warm-up specs (by ~63). Weights
 * alone could no longer place them all with 2,469 tests in five parts, so on a Mac (E2E_FIRST, ci.yml) they are a
 * project of their own listed before the rest: all in part 1, from its first e2e minute (~22) to ~60, whatever the
 * suite grows to. Windows and every local run keep the one unnamed project. warm-up.spec.ts is not one of them (O77,
 * GA29o): run first, ~7 min into part 2's fresh Mac, its stream's page drew its warm-up all at once so late (past the
 * 6 s its scenes' transitions allow before the page's clock is paused, WarmUp.tsx) that some scenes took none, both
 * tries; it passed where it ran before, among the rest (GA29m, 3 h 24 min in). A known alpha.29 weakness, fixed in
 * alpha.30: a hall screen's or the stream page's warm-up drawn all at once on a starved page warms only part of it.
 */
export const FIRST_ON_MAC = [
  'chat-group',
  'chat-phone',
  'chat-safety',
  'help-switch',
  'help-targets',
  'motionpanels-warm-pipelines',
  'one-at-a-time',
  'phone-swipes',
  'phone-targets',
  'sabha-flow-follow',
  'screen-keeps-failing',
  'secelectron',
  'stage-screen',
  'stream-panel-warm',
  'video-cue-still',
  'video-error-comes-off',
  'video-input',
  'video-no-picture',
  'video-shape',
] as const;

/**
 * Every other spec that drives WebKit (O74b, 17 Dec): ci.yml's rule is that WebKit specs end by 120 min, so on a Mac
 * they are the second project, straight after FIRST_ON_MAC (one project would list its files by name, and the video
 * and warm-up specs would slip past ~60). A spec drives WebKit when it names the 'webkit' engine (devices.ts device(),
 * sabha-flow.ts phoneOnShow()), calls webkit.launch( or picks `? webkit :`; e2e-first.test.ts holds every such spec to
 * one of the two lists.
 */
export const WEBKIT_ON_MAC = [
  'a30-auto-pair',
  'a30-phone-sheet-drag',
  'a30-phone-viewport',
  'access-devices',
  'audience-pixels',
  'chat-remote-keyboard',
  'editor-motion-render',
  'markers',
  'network-pairing',
  'phone-camera-page',
  'phone-desktop',
  'phone-files',
  'phone-fit',
  'phone-full-quality',
  'phone-live-4k',
  'phone-look',
  'phone-pages',
  'phone-rows',
  'phone-wallpapers',
  'remote',
  'remote-mirror',
  'remote-presenter',
  'sabha-flow-screens',
  'screenshots',
  'simple-phone',
  'stage-display',
  'stage-timers',
  'time-bar',
] as const;

/** With E2E_FIRST set, the same suite as three projects: FIRST_ON_MAC's specs, WEBKIT_ON_MAC's, then every other one. */
function firstOnMac(config: PlaywrightTestConfig): PlaywrightTestConfig {
  if (process.env['E2E_FIRST'] !== '1') return config;
  const specs = (names: readonly string[]) => names.map((name) => `**/${name}.spec.ts`);
  const first = specs(FIRST_ON_MAC);
  const webkit = specs(WEBKIT_ON_MAC);
  const ignored = [config.testIgnore ?? []].flat();
  return {
    ...config,
    projects: [
      { name: 'first', testMatch: first },
      { name: 'webkit', testMatch: webkit },
      { name: 'rest', testIgnore: [...ignored, ...first, ...webkit] },
    ],
  };
}

const suite = defineConfig({
  testDir: 'tests/e2e',
  // Owner-approved named obsolete checks only; no safety/output/release checks are exempted.
  grepInvert: reviewedTestPatterns(
    (JSON.parse(readFileSync(join(__dirname, 'package.json'), 'utf8')) as { version: string }).version,
    process.env['DRASHTI_ALPHA30_REVIEWED_DEFERRALS'] === '1',
  ),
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
    // alpha.30's "never blank" frame checks (tests/e2e/never-blank.ts: every frame of every screen, 100 ms waits between
    // a page's own frames a fault): strict local runs, with their input, A30_NEVER_BLANK=1 (CI's VMs draw slower).
    ...(process.env['A30_NEVER_BLANK']
      ? []
      : ['**/a30-mode-switch.spec.ts', '**/a30-never-blank-oracle.spec.ts']),
  ],
  // One temporary folder for the run, removed at the end (tests/global-setup.ts).
  globalSetup: './tests/global-setup.ts',
  timeout: 90_000,
  // 20 s (Session 57): a fresh CI Mac's first app, its first output's fonts and warm-up, or its first window, can take
  // longer than 10 s; a condition must still come true, and timings the tests prove are their own explicit limits.
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  // On CI (Sessions 31–36, TST-3): a .only left in fails the run, and so did a test that passes only on its retry
  // (the retry stays, so the first attempt's trace and screenshots are kept). For alpha.29 alone that one is off, the
  // owner's decision of 18 Dec 2026 ("Loosen for 29", O108), after round on round whose reds were timing on CI's
  // starved virtual Macs and its Windows without a graphics chip: such a test is reported as flaky, and listed for the
  // owner before publishing, but does not fail the run; one that fails both tries still does. alpha.30 turns it back
  // on (failOnFlakyTests: Boolean(process.env['CI'])).
  forbidOnly: Boolean(process.env['CI']),
  failOnFlakyTests: false,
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

export default firstOnMac(suite);
