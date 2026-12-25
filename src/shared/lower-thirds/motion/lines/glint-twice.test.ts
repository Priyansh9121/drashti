import { describe, expect, it } from 'vitest';
import { arcPath29 } from '../../rework/lt-rework-painters';
import { sampleLtBox29, sampleLtContext29, ltMotionProblems29 } from '../kit/conformance';
import { ltSample29 } from '../kit/contract';
import { glintTwice29 as motion, GLINT_TWICE_ARC, GLINT_TWICE_LANDED_OPACITY } from './glint-twice';

// Keyframes verbatim from LT-ANIMATION-REWORKS-29.json (glint-twice).
const K = (...p: [number, number][]) => p.map(([atMs, value]) => ({ atMs, value }));
const IN_ARC = K([0, 0], [460, 1], [700, 1]);
const IN_PLATE = K([0, 0], [280, 1], [700, 1]);
const IN_DASH = K([160, 0], [440, 1], [700, 1]);
const IN_NAME = K([0, 0], [240, 0], [500, 1]);
const OUT_RADIUS = K([0, 1], [280, 0.05], [420, 0]);
const OUT_ERASE = K([100, 0], [420, 1]);
const OUT_PLATE = K([180, 1], [420, 0]);
const OUT_NAME = K([0, 1], [140, 0], [420, 0]);
const TO_CENTRE = K([0, 0], [320, 1], [600, 1]);
const TO_ARC = K([100, 0], [440, 1], [600, 1]);
const FROM_WORDS = K([0, 1], [300, 1], [600, 0]);
const TO_WORDS = K([0, 0], [300, 0], [560, 1]);
const LOOP_ARC = K([0, 0], [6000, 1], [12000, 0]);
const LOOP_OP = K([0, 0.08], [6000, 0.18], [12000, 0.08]);

const ctx = sampleLtContext29();
const box = sampleLtBox29();
const e = {
  cx: 1 * box.width,
  cy: 1 * box.height,
  rx: 0.36 * box.width,
  ry: 0.58 * box.height,
};
const arc = (p: number) => arcPath29(e, GLINT_TWICE_ARC.startDeg, GLINT_TWICE_ARC.sweepDeg, p);
const node = (f: ReturnType<typeof motion.frame>, id: string) => f.nodes?.find((n) => n.id === id);

describe('glint-twice', () => {
  it('conforms to the contract (bold, calm, reduced)', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
  });

  it('owns all four phases with the JSON lengths', () => {
    expect(motion.owns).toEqual(['in', 'out', 'still', 'takeover']);
    expect([motion.inMs, motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([700, 420, 600, 12000]);
    expect(motion.sha256).toBe('66d396c48714f5e62db1448def6c120132ecbaf2744e8b8ea4d7aabca22c759a');
  });

  it('in: start, mid and end follow the keyframes', () => {
    for (const ms of [0, 230, 460, 700]) {
      const f = motion.frame('in', ms, ctx);
      expect(node(f, 'p0')?.d).toBe(arc(ltSample29(IN_ARC, ms)));
      expect(node(f, 'p1')?.opacity).toBeCloseTo(ltSample29(IN_PLATE, ms), 3);
      expect(f.native?.panel?.op).toBeCloseTo(ltSample29(IN_PLATE, ms), 3);
      expect(f.native?.name?.op).toBeCloseTo(ltSample29(IN_NAME, ms), 3);
      expect(node(f, 'p2')?.transform).toBe(
        `scale(${String(Math.round(ltSample29(IN_DASH, ms) * 1000) / 1000)},1)`,
      );
      expect(f.native?.accent?.op).toBe(0);
      expect(f.native?.flare?.op).toBe(0);
    }
    expect(node(motion.frame('in', 0, ctx), 'p0')?.d).toBe('');
    expect(node(motion.frame('in', 700, ctx), 'p0')?.opacity).toBe(GLINT_TWICE_LANDED_OPACITY);
  });

  it('out: radius shrinks to a dash and clears', () => {
    for (const ms of [0, 140, 280, 420]) {
      const f = motion.frame('out', ms, ctx);
      expect(f.native?.name?.op).toBeCloseTo(ltSample29(OUT_NAME, ms), 3);
      expect(node(f, 'p1')?.opacity).toBeCloseTo(ltSample29(OUT_PLATE, ms), 3);
      const s = ltSample29(OUT_RADIUS, ms);
      const d = node(f, 'p0')?.d;
      expect(d).toBe(s > 0 ? arcPath29({ ...e, rx: e.rx * s, ry: e.ry * s }, 180, 90, 1) : '');
      const shown = 1 - ltSample29(OUT_ERASE, ms);
      expect(node(f, 'p2')?.transform).toBe(`scale(${String(Math.round(shown * 1000) / 1000)},1)`);
    }
    expect(node(motion.frame('out', 420, ctx), 'p0')?.d).toBe('');
  });

  it('still: the dim reflection advances around the ellipse and loops exactly', () => {
    for (const ms of [0, 3000, 6000, 9000]) {
      const f = motion.frame('still', ms, ctx);
      expect(node(f, 'p0')?.d).toBe(arc(ltSample29(LOOP_ARC, ms)));
      expect(node(f, 'p0')?.opacity).toBeCloseTo(ltSample29(LOOP_OP, ms), 3);
    }
    expect(JSON.stringify(motion.frame('still', 12000, ctx))).toBe(
      JSON.stringify(motion.frame('still', 0, ctx)),
    );
  });

  it('takeover: the shared ellipse centre morphs from the outgoing band', () => {
    const from = { ...box, width: 1000, height: 200 };
    const withFrom = sampleLtContext29({ from });
    for (const ms of [0, 160, 320, 600]) {
      const m = ltSample29(TO_CENTRE, ms);
      const f = motion.frame('takeover', ms, withFrom);
      expect(f.fromWords).toBeCloseTo(ltSample29(FROM_WORDS, ms), 3);
      expect(f.native?.name?.op).toBeCloseTo(ltSample29(TO_WORDS, ms), 3);
      const cx = from.width + (e.cx - from.width) * m;
      const cy = from.height + (e.cy - from.height) * m;
      const rx = 0.36 * from.width + (e.rx - 0.36 * from.width) * m;
      const ry = 0.58 * from.height + (e.ry - 0.58 * from.height) * m;
      expect(node(f, 'p0')?.d).toBe(arcPath29({ cx, cy, rx, ry }, 180, 90, 1));
    }
    // No outgoing geometry: morph from itself and draw the arc in with to.p0.arcProgress.
    for (const ms of [0, 270, 440])
      expect(node(motion.frame('takeover', ms, ctx), 'p0')?.d).toBe(arc(ltSample29(TO_ARC, ms)));
  });

  it('calm caps ornaments at 0.1 and runs the calm lengths; reduced is landed and cuts', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    for (const ms of [0, 125, 250]) {
      const f = motion.frame('in', ms, calm);
      expect(node(f, 'p0')?.opacity ?? 0).toBeLessThanOrEqual(0.1);
      expect(node(f, 'p2')?.opacity ?? 0).toBeLessThanOrEqual(0.1);
    }
    expect(motion.frame('in', 250, calm).native?.name?.op).toBe(1);
    expect(motion.frame('out', 180, calm).native?.name?.op).toBe(0);
    const red = sampleLtContext29({ reduced: true });
    expect(motion.frame('in', 0, red)).toEqual(motion.frame('in', 700, red));
    expect(motion.frame('takeover', 0, red).fromWords).toBe(0);
    expect(motion.frame('takeover', 0, red).native?.name?.op).toBe(1);
  });
});
