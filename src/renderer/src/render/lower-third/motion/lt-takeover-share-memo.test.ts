/**
 * A takeover's work each frame (sc-perf E086 and E088): ctx.from is built once while nothing moves, so an item may
 * keep what it derives from it, and the incoming item's takeover frame is computed once a moment, the incoming
 * picture painting it and the outgoing picture reading its fromWords from that same frame.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sampleLtContext29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import type { LtMotion29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import { plateShutter29 } from '../../../../../shared/lower-thirds/motion/plates/plate-shutter';
import {
  createLtTakeoverShare29,
  ltBoxIn29,
  ltTakeoverContext29,
  ltTakeoverFromWords29,
} from './lt-motion-overlay-29';

const ctx = sampleLtContext29();
const FROM = { x: 300, y: 820 };
const TO = { x: 100, y: 820 };

/** The item, its frame() counted. */
function counted(motion: LtMotion29): { motion: LtMotion29; calls: { n: number } } {
  const calls = { n: 0 };
  const own = Object.assign(Object.create(motion) as LtMotion29, {
    frame: (...args: Parameters<LtMotion29['frame']>) => {
      calls.n += 1;
      return motion.frame(...args);
    },
  });
  return { motion: own, calls };
}

function shareOf(motion: LtMotion29) {
  const share = createLtTakeoverShare29(motion);
  share.setCtx(ctx);
  share.setFrom(ctx.box, FROM);
  share.setTo(TO);
  return share;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a takeover's context (E086, E088: the memoised takeover ctx)", () => {
  it('builds ctx.from once while nothing moves; again when a band moves, the item context changes or a glide runs', () => {
    const share = shareOf(plateShutter29);
    const first = ltTakeoverContext29(share, 1000);
    expect(first?.from).toEqual(ltBoxIn29(ctx.box, FROM, TO));
    for (const now of [1016, 1033, 5000]) expect(ltTakeoverContext29(share, now)).toBe(first);
    // No time given: no glide, the same place, the same context.
    expect(ltTakeoverContext29(share)).toBe(first);

    share.setTo({ x: 120, y: 820 });
    const moved = ltTakeoverContext29(share, 1050);
    expect(moved).not.toBe(first);
    expect(moved?.from).toMatchObject({ x: 180, y: 0 });
    expect(ltTakeoverContext29(share, 1066)).toBe(moved);

    share.setCtx({ ...ctx });
    const remade = ltTakeoverContext29(share, 1083);
    expect(remade).not.toBe(moved);
    expect(remade).toEqual(moved);

    share.setGlide('from', { distance: 40, start: 2000 });
    const start = ltTakeoverContext29(share, 2000);
    const later = ltTakeoverContext29(share, 2100);
    expect(start?.from?.y).toBe(40);
    expect(later).not.toBe(start);
    expect(later?.from?.y).toBeLessThan(40);
  });
});

describe("a takeover's incoming frame (E086: once a moment, not twice)", () => {
  it('the incoming picture paints it and the outgoing reads its fromWords: one frame() a moment', () => {
    const { motion, calls } = counted(plateShutter29);
    const share = shareOf(motion);
    let moments = 0;
    for (let ms = 0; ms <= 600; ms += 16) {
      const now = 1000 + ms;
      const frame = share.frame(ms, now);
      const words = ltTakeoverFromWords29(share, ms, now);
      moments += 1;
      const context = ltTakeoverContext29(share, now);
      if (!context) throw new Error('no context');
      expect(frame).toEqual(plateShutter29.frame('takeover', ms, context));
      expect(words).toBe(frame?.fromWords);
    }
    expect(calls.n).toBe(moments);
  });

  it('both pictures draw one moment a page frame, though the clock moved a millisecond between their reads', () => {
    const { motion, calls } = counted(plateShutter29);
    const share = shareOf(motion);
    vi.stubGlobal('document', { timeline: { currentTime: 1016.6 } });
    const frame = share.frame(100, 1100);
    expect(ltTakeoverFromWords29(share, 101, 1101)).toBe(frame?.fromWords);
    expect(calls.n).toBe(1);
    // The next page frame: its own moment.
    vi.stubGlobal('document', { timeline: { currentTime: 1033.3 } });
    expect(share.frame(117, 1117)).not.toBe(frame);
    expect(calls.n).toBe(2);
  });

  it('none before the incoming item has its context; the outgoing words then say nothing', () => {
    const share = createLtTakeoverShare29(plateShutter29);
    expect(share.frame(0, 1000)).toBeNull();
    expect(ltTakeoverFromWords29(share, 0, 1000)).toBeUndefined();
  });
});
