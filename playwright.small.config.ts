import { defineConfig } from '@playwright/test';
import suite from './playwright.config';

/**
 * The small set GitHub runs on Windows, an Apple silicon Mac and an Intel Mac for every push of phase1 and main, and a
 * release needs green (.github/workflows/ci.yml, `small-set`; scripts/release-gate.mjs). The owner, 22 Dec 2026: heavy
 * testing on the owner's Mac, on GitHub tests that pass, made for the new look. So each one here goes through a real
 * short show and says no exact pixel and no tight time; a test joins only after passing again and again on the owner's
 * Mac, drawn as GitHub's machines draw. The whole suite stays on that Mac, and can be started by hand on GitHub.
 *
 * Named by file and whole title: small-set.test.ts fails when one of them is no longer a test of the suite, so a test
 * renamed or removed can never leave this set quietly.
 */
export const SMALL_SET = [
  // Drashti starts, a screen is set up by hand, a slide goes up on it.
  ['start-and-quit/smoke.spec.ts', 'smoke: launch, go live on slide 1, the output window shows it'],
  // Go, Next, Back, a video, a lower third and its change of name, a real stream to this machine, Simple and Pro, quit.
  [
    'sabha-flow/final-short-show.spec.ts',
    'final quiet short show: native Go Next Back video name change mode switch real local stream and clean quit',
  ],
  // Next pressed fast never loses its place.
  [
    'operator-window/operator.spec.ts',
    'Next pressed quickly goes on through what is live, even when the window hears of it late',
  ],
  // Black-out and the Wallpaper over a playing video, and back.
  [
    'live-column/one-at-a-time.spec.ts',
    'Pro Mode: Black-out and the Wallpaper take a playing video off the screen, and putting the video up takes them off; a slide stays under them',
  ],
  // A lower third under Clear all, Put it back and Black-out; one for the stream never in the hall.
  [
    'lower-thirds/lower-thirds-panel.spec.ts',
    'Clear all takes it off at once, as it takes off the slide, and Put it back brings it back; Black-out covers it; one for the stream never shows in the hall',
  ],
  // A whole sabha with the keys only, in Simple Mode and in Pro Mode.
  [
    'simple-mode/simple-mode.spec.ts',
    'a short sabha in Simple Mode with the keys only, and nothing can be broken',
  ],
  ['access-for-all/a11y-keyboard.spec.ts', 'Pro Mode: a whole sabha by keyboard alone'],
  // After a crash the show comes back; after a clean quit nothing is live.
  [
    'start-and-quit/recovery.spec.ts',
    'after a crash the same slide, background and black-out come back; after a clean quit nothing is live, even after a start that changed nothing',
  ],
] as const;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
/** A file as Playwright names it before a test's title: `folder/file` here, `folder\file` on Windows. */
const either = (file: string) => file.split('/').map(escaped).join('[/\\\\]');

export default defineConfig({
  ...suite,
  testMatch: SMALL_SET.map(([file]) => `**/${file}`),
  grep: SMALL_SET.map(([file, title]) => new RegExp(`(?:^|\\s)${either(file)} ${escaped(title)}$`, 'u')),
});
