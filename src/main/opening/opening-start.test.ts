import { describe, expect, it } from 'vitest';
import {
  OPENING_LATEST_MS,
  type OpeningStartFacts,
  OpeningKeys,
  openingAtStart,
  openingKeysLimitMs,
  openingWaitsToBeSeen,
  operatorShownByTest,
} from './opening-start';
import { OPENING_MS, openingTimesOf } from '../../shared/wallpapers/opening';
import { switchesFor } from '../app/switches';

/*
 * Whether the opening plays as Drashti starts (Session 55, the owner's brief of 3 Nov 2026): once, when a person
 * starts Drashti, on Main's operator window; never after a crash or the watchdog's restart, a restore or an update's
 * first start, on a node, in a self-test or a test that does not ask for it, nor with the first start's welcome; and
 * the keys it takes: any key ends it, and neither the page nor the menu ever hears that key.
 */

const usual: OpeningStartFacts = {
  node: false,
  selfTest: false,
  testNotAsking: false,
  cleanQuit: true,
  recentStop: false,
  restored: false,
  lastVersion: '1.0.0-alpha.14',
  version: '1.0.0-alpha.14',
  welcome: false,
  on: true,
  pageAgain: false,
  asked: false,
  sinceWindow: 400,
};

describe('whether it plays', () => {
  it('plays when a person starts Drashti, the same version as last time, quit on purpose', () => {
    expect(openingAtStart(usual)).toEqual({ play: true });
  });

  it.each([
    [{ node: true }, 'on a node'],
    [{ selfTest: true }, 'in a self-test'],
    [{ testNotAsking: true }, 'in a test that does not ask for it'],
    [{ asked: true }, 'it has played already at this start'],
    [{ pageAgain: true }, 'the operator window was loaded again'],
    [{ cleanQuit: false, recentStop: true }, 'after an unexpected stop'],
    [{ restored: true }, 'after a restore'],
    [{ lastVersion: '1.0.0-alpha.13' }, 'at the first start of 1.0.0-alpha.14'],
    [{ lastVersion: null }, 'at the first start of 1.0.0-alpha.14'],
    [{ welcome: true }, 'the first start’s welcome comes instead'],
    [{ on: false }, 'turned off in File › Opening…'],
    [{ sinceWindow: OPENING_LATEST_MS + 1 }, 'asked for too long after the start'],
  ] as [Partial<OpeningStartFacts>, string][])('never %o: %s', (facts, why) => {
    expect(openingAtStart({ ...usual, ...facts })).toEqual({ play: false, why });
  });

  it('after an unexpected stop more than three hours before, it plays: that start is as after a quit on purpose', () => {
    // The owner's answer of 4 Nov 2026: the same rule by which Drashti then starts afresh (shared/library/recovery.ts).
    expect(openingAtStart({ ...usual, cleanQuit: false, recentStop: false })).toEqual({ play: true });
  });

  it('a crash wins over everything a person could change (the show comes back first)', () => {
    expect(
      openingAtStart({ ...usual, cleanQuit: false, recentStop: true, welcome: true, on: false }),
    ).toEqual({
      play: false,
      why: 'after an unexpected stop',
    });
  });
});

describe('the keys while it plays', () => {
  const down = (code: string, isAutoRepeat = false) => ({ type: 'keyDown', code, key: code, isAutoRepeat });
  const up = (code: string) => ({ type: 'keyUp', code, key: code, isAutoRepeat: false });

  it('any key ends it, and that key is kept from the page and the menu, its repeats and its release too', () => {
    const ended: string[] = [];
    const keys = new OpeningKeys(() => ended.push('key'));
    expect(keys.take(down('Space'))).toBe(false);
    keys.start();
    expect(keys.take(down('Space'))).toBe(true);
    expect(ended).toEqual(['key']);
    // Held: its repeats and its release never reach the show.
    expect(keys.take(down('Space', true))).toBe(true);
    expect(keys.take(up('Space'))).toBe(true);
    // The next press is the show's.
    expect(keys.take(down('Space'))).toBe(false);
    expect(keys.take(up('Space'))).toBe(false);
    expect(ended).toEqual(['key']);
  });

  it('a modifier, F5 or Enter ends it the same way; a key pressed after it ended by itself is the show’s', () => {
    for (const code of ['MetaLeft', 'F5', 'Enter', 'ArrowRight']) {
      const ended: string[] = [];
      const keys = new OpeningKeys(() => ended.push(code));
      keys.start();
      expect(keys.take(down(code))).toBe(true);
      expect(ended).toEqual([code]);
    }
    const keys = new OpeningKeys(() => undefined);
    keys.start();
    keys.stop();
    expect(keys.take(down('Space'))).toBe(false);
  });

  it('a fresh press of the same key is the show’s, though its release was never told (Chromium drops it)', () => {
    // A key down kept from the page is the last the main process hears of it: Chromium drops its char and release.
    const keys = new OpeningKeys(() => undefined);
    keys.start();
    expect(keys.take(down('Space'))).toBe(true);
    expect(keys.take(down('Space', true))).toBe(true);
    expect(keys.take(down('Space'))).toBe(false);
    expect(keys.take(down('Space', true))).toBe(false);
  });

  it('a page loaded again forgets a key held', () => {
    const keys = new OpeningKeys(() => undefined);
    keys.start();
    expect(keys.take(down('KeyB'))).toBe(true);
    keys.reset();
    expect(keys.take(down('KeyB', true))).toBe(false);
  });
});

/*
 * Whether it waits for the operator window to be on screen (alpha.28, a-openshown): on a Mac, a show screen restored
 * over the whole operator window before that window was ever on screen (one display). A Mac never counts that window
 * as shown, and the opening's sound in it stayed silent (CI's Mac, P10). Never otherwise: the normal start is as before.
 */
describe('whether it waits for the operator window to be on screen', () => {
  const covered = { mac: true, seen: false, covering: 1 };

  it('waits on a Mac when an output already covers a window that has never been on screen', () => {
    expect(openingWaitsToBeSeen(covered)).toBe(true);
    expect(openingWaitsToBeSeen({ ...covered, covering: 2 })).toBe(true);
  });

  it('never with nothing over the window: the normal start, no added wait', () => {
    expect(openingWaitsToBeSeen({ ...covered, covering: 0 })).toBe(false);
  });

  it('never once the window has been on screen (covered later, its sound plays: P10’s preview)', () => {
    expect(openingWaitsToBeSeen({ ...covered, seen: true })).toBe(false);
  });

  it('never on Windows: a covered window there plays its sound (P10 passed there with the output over it)', () => {
    expect(openingWaitsToBeSeen({ ...covered, mac: false })).toBe(false);
  });

  it('Main takes the opening’s keys 20 s at most, as before, or 60 s more while it waits to be on screen', () => {
    // Before a-openshown: OPENING_MS + OPENING_START_HOLD_MS + 3000. Waiting, the opening plays at most 60 s later.
    expect(openingKeysLimitMs(false, OPENING_MS)).toBe(20_000);
    expect(openingKeysLimitMs(true, OPENING_MS)).toBe(80_000);
    // A film's own length, not two seconds (the security look of 27 Dec 2026).
    expect(openingKeysLimitMs(false, openingTimesOf({ film: 'doors' }).end)).toBe(22_500);
  });
});

/*
 * The test seam for a window covered from its start (alpha.28, a-openshown): DRASHTI_TEST_SHOW_OPERATOR=test leaves
 * the operator window for the end-to-end test to show once it has put a show screen over it, as a restored show does
 * at a Mac's start. Off unless a test asks for it, so Drashti shows its own window, as always; never packaged.
 */
describe('the test’s switch that leaves the operator window for the test to show (tests only)', () => {
  const asks = { DRASHTI_TEST_SHOW_OPERATOR: 'test' };
  /** What operator-window.ts gives it: the switch as switches.ts reads it. */
  const seam = (packaged: boolean, given: Record<string, string>) =>
    operatorShownByTest(switchesFor(packaged, given)('DRASHTI_TEST_SHOW_OPERATOR'));

  it('is off by default: Drashti shows its own window, as always', () => {
    expect(seam(false, {})).toBe(false);
    expect(seam(false, { DRASHTI_TEST_SHOW_OPERATOR: '1' })).toBe(false);
    expect(seam(false, { DRASHTI_TEST_OPENING: '1' })).toBe(false);
  });

  it('on only when a test asks for it, in a Drashti not packaged', () => {
    expect(seam(false, asks)).toBe(true);
  });

  it('never in a packaged Drashti, the performance check’s run included', () => {
    expect(seam(true, asks)).toBe(false);
    expect(seam(true, { ...asks, DRASHTI_SELFTEST: 'performance' })).toBe(false);
  });
});
