import { describe, expect, it } from 'vitest';
import { LINE_AFTER_HOLD_MS, LINE_MS } from '../../library/undo/undo';
import type { OfferTimers } from './put-back-offer';
import { OFFER_AFTER_HOLD_MS, OFFER_MS, offerClock } from './put-back-offer';

/*
 * Put it back's offer after Clear all (alpha.27, the owner's review of 8 Dec, item 7: it stayed until something else
 * went up): 10 s, as the Undo line's, then dropped (Clear all back, nothing undone); its time stands still while the
 * pointer or the keyboard is on it, and goes on with what it had left, at least 2 s, once both have left.
 */

/** A clock and timers the test moves on by hand. */
function handClock() {
  let now = 0;
  let timers: { at: number; run: () => void; live: boolean }[] = [];
  const timersOf: OfferTimers = {
    now: () => now,
    after: (ms, run) => {
      const timer = { at: now + ms, run, live: true };
      timers.push(timer);
      return () => {
        timer.live = false;
      };
    },
  };
  const later = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const next = timers.filter((t) => t.live && t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      now = next.at;
      next.live = false;
      timers = timers.filter((t) => t.live);
      next.run();
    }
    now = end;
  };
  return { timers: timersOf, later };
}

function offer() {
  const hand = handClock();
  let drops = 0;
  const clock = offerClock(() => {
    drops += 1;
  }, hand.timers);
  return { clock, later: hand.later, drops: () => drops };
}

describe('Put it back’s offer', () => {
  it('lasts the Undo line’s 10 s, with its 2 s after a hold', () => {
    expect(OFFER_MS).toBe(10_000);
    expect(OFFER_MS).toBe(LINE_MS);
    expect(OFFER_AFTER_HOLD_MS).toBe(LINE_AFTER_HOLD_MS);
  });

  it('is dropped 10 s after it is offered, once, and not a moment before', () => {
    const { clock, later, drops } = offer();
    clock.start();
    later(9_999);
    expect(drops()).toBe(0);
    later(1);
    expect(drops()).toBe(1);
    later(60_000);
    expect(drops()).toBe(1);
  });

  it('is never dropped once it has gone another way (pressed, something else up)', () => {
    const { clock, later, drops } = offer();
    clock.start();
    later(5_000);
    clock.stop();
    later(60_000);
    expect(drops()).toBe(0);
  });

  it('offered again, has its whole 10 s again', () => {
    const { clock, later, drops } = offer();
    clock.start();
    later(10_000);
    clock.start();
    later(9_000);
    expect(drops()).toBe(1);
    later(1_000);
    expect(drops()).toBe(2);
  });

  it('stands still while the pointer rests on it, then goes on with what it had left', () => {
    const { clock, later, drops } = offer();
    clock.start();
    later(4_000);
    clock.hold('pointer', true);
    later(60_000);
    expect(drops()).toBe(0);
    clock.hold('pointer', false);
    later(5_999);
    expect(drops()).toBe(0);
    later(1);
    expect(drops()).toBe(1);
  });

  it('stays at least 2 s once the pointer leaves it, however little it had left', () => {
    const { clock, later, drops } = offer();
    clock.start();
    later(9_900);
    clock.hold('pointer', true);
    later(1_000);
    clock.hold('pointer', false);
    later(1_999);
    expect(drops()).toBe(0);
    later(1);
    expect(drops()).toBe(1);
  });

  it('stands still while the keyboard or the pointer is on it, until both have left', () => {
    const { clock, later, drops } = offer();
    clock.start();
    clock.hold('keyboard', true);
    clock.hold('pointer', true);
    later(30_000);
    clock.hold('pointer', false);
    later(30_000);
    expect(drops()).toBe(0);
    clock.hold('keyboard', false);
    // It had all 10 s left when held.
    later(9_999);
    expect(drops()).toBe(0);
    later(1);
    expect(drops()).toBe(1);
  });

  it('letting go of what never held it changes nothing', () => {
    const { clock, later, drops } = offer();
    clock.start();
    later(5_000);
    clock.hold('keyboard', false);
    later(4_999);
    expect(drops()).toBe(0);
    later(1);
    expect(drops()).toBe(1);
  });

  it('a hold left over from an offer that went is forgotten: the next has its own 10 s', () => {
    const { clock, later, drops } = offer();
    clock.start();
    clock.hold('pointer', true);
    clock.stop();
    clock.start();
    later(10_000);
    expect(drops()).toBe(1);
  });
});
