import { describe, expect, it } from 'vitest';
import {
  boundaryMapMorph29,
  depositClip29,
  mergeToRibbon29,
  wordBoundaryPoint29,
} from '../../rework/lt-rework-painters';
import { sampleLtBox29, sampleLtContext29, ltMotionProblems29 } from '../kit/conformance';
import { ltSample29 } from '../kit/contract';
import {
  wordCascadeFade29 as motion,
  WORD_CASCADE_FADE_EM_PER_LINE_HEIGHT as EM,
  WORD_CASCADE_FADE_MATRA_PADDING_EM as PAD_EM,
  WORD_CASCADE_FADE_RIBBON_PX,
} from './word-cascade-fade';

// Keyframes verbatim from LT-ANIMATION-REWORKS-29.json (word-cascade-fade).
const K = (...p: [number, number][]) => p.map(([atMs, value]) => ({ atMs, value }));
const IN_DEPOSIT = K([0, 0], [500, 1], [700, 1]);
const IN_DOT = K([0, 0], [500, 1], [700, 1]);
const IN_PATH = K([80, 0], [480, 1], [700, 1]);
const IN_NAME = K([0, 0], [240, 0], [500, 1]);
const IN_ROLE = K([0, 0], [300, 0], [560, 1]);
const OUT_MERGE = K([0, 0], [300, 1], [420, 1]);
const OUT_PATH = K([120, 1], [420, 0]);
const OUT_NAME = K([0, 1], [140, 0], [420, 0]);
const TO_MORPH = K([0, 0], [360, 1], [600, 1]);
const TO_DEPOSIT = K([80, 0], [460, 1], [600, 1]);
const FROM_WORDS = K([0, 1], [300, 1], [600, 0]);
const TO_WORDS = K([0, 0], [300, 0], [560, 1]);
const LOOP_DOT = K([0, 0], [6000, 1], [12000, 0]);
const LOOP_OP = K([0, 0.1], [6000, 0.2], [12000, 0.1]);

const box = sampleLtBox29();
const ctx = sampleLtContext29();
const pad = PAD_EM * 92 * EM;
// The sample name words run 48..298 and 326..468: between them each cell takes half the 28 px gap, not its pad.
const inner = (326 - 298) / 2;
// From the authored top (0.05H) down to the name words' foot (24 + 92), above the role line (128).
const cellY = { y: 0.05 * box.height, height: 24 + 92 - 0.05 * box.height };
const cells = [
  { x: 48 - pad, width: 250 + pad + inner, ...cellY },
  { x: 326 - inner, width: 142 + inner + pad, ...cellY },
];
const xs = cells.flatMap((c) => [c.x, c.x + c.width]);
const dotY = 0.54 * box.height + (0.012 * box.width) / 2;
const pathY = 0.6 * box.height;
const node = (f: ReturnType<typeof motion.frame>, id: string) => f.nodes?.find((n) => n.id === id);
const r3 = (n: number) => Math.round(n * 1000) / 1000;

describe('word-cascade-fade', () => {
  it('conforms to the contract (bold, calm, reduced)', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(motion.sha256).toBe('ab6fbb314de3f248ef7078109f4c37dfc0c50ba9918f9441fb9e137c3bce1730');
    expect([motion.inMs, motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([700, 420, 600, 12000]);
  });

  it('scene: one cell per measured word, a dot and a boundary path', () => {
    const ids = motion.scene(ctx).map((n) => n.id);
    expect(ids).toEqual(['p0-0', 'p0-1', 'p2', 'p1']);
  });

  it('in: start, mid and end follow the keyframes', () => {
    for (const ms of [0, 250, 480, 500, 700]) {
      const f = motion.frame('in', ms, ctx);
      for (const i of [0, 1])
        expect(node(f, `p0-${String(i)}`)?.clipPath).toBe(depositClip29(ltSample29(IN_DEPOSIT, ms)));
      const at = wordBoundaryPoint29(xs, dotY, ltSample29(IN_DOT, ms)) ?? [0, 0];
      expect(node(f, 'p1')?.cx).toBeCloseTo(at[0], 2);
      expect(node(f, 'p2')?.dashArray).toBe(`${String(r3(ltSample29(IN_PATH, ms)))} 1`);
      expect(f.native?.name?.op).toBeCloseTo(ltSample29(IN_NAME, ms), 3);
      expect(f.native?.role?.op).toBeCloseTo(ltSample29(IN_ROLE, ms), 3);
      expect(f.native?.accent?.op).toBe(0);
    }
    expect(node(motion.frame('in', 700, ctx), 'p0-0')?.clipPath).toBe('');
    expect(node(motion.frame('in', 0, ctx), 'p0-0')?.clipPath).toBe('inset(0 100% 0 0)');
  });

  it('out: cells merge onto a thin ribbon then dissolve', () => {
    const ribbon = { y: pathY - WORD_CASCADE_FADE_RIBBON_PX / 2, height: WORD_CASCADE_FADE_RIBBON_PX };
    for (const ms of [0, 150, 300, 420]) {
      const f = motion.frame('out', ms, ctx);
      const want = mergeToRibbon29(
        cells[0] ?? { x: 0, y: 0, width: 0, height: 0 },
        ribbon,
        ltSample29(OUT_MERGE, ms),
      );
      expect(node(f, 'p0-0')?.y).toBeCloseTo(want.y, 2);
      expect(node(f, 'p0-0')?.height).toBeCloseTo(want.height, 2);
      expect(node(f, 'p2')?.opacity).toBeCloseTo(ltSample29(OUT_PATH, ms), 3);
      expect(f.native?.name?.op).toBeCloseTo(ltSample29(OUT_NAME, ms), 3);
    }
    expect(node(motion.frame('out', 300, ctx), 'p0-0')?.height).toBe(WORD_CASCADE_FADE_RIBBON_PX);
  });

  it('still: the relay repeats under the landed cells and loops exactly', () => {
    for (const ms of [0, 3000, 6000, 9000]) {
      const f = motion.frame('still', ms, ctx);
      const at = wordBoundaryPoint29(xs, dotY, ltSample29(LOOP_DOT, ms)) ?? [0, 0];
      expect(node(f, 'p1')?.cx).toBeCloseTo(at[0], 2);
      expect(node(f, 'p1')?.opacity).toBeCloseTo(ltSample29(LOOP_OP, ms), 3);
      expect(node(f, 'p0-0')?.clipPath).toBe('');
      expect(f.native?.name?.op).toBe(1);
    }
    expect(JSON.stringify(motion.frame('still', 12000, ctx))).toBe(
      JSON.stringify(motion.frame('still', 0, ctx)),
    );
  });

  it('takeover: one bridge path from the outgoing boundaries to the new ones', () => {
    const line0 = box.lines[0] ?? {
      rect: box.lines[1]?.rect ?? { x: 0, y: 0, width: 0, height: 0 },
      words: [],
      graphemes: [],
    };
    const from = { ...box, lines: [{ ...line0, words: [{ x: 100, y: 24, width: 200, height: 92 }] }] };
    const withFrom = sampleLtContext29({ from });
    const fpad = PAD_EM * 92 * EM;
    const fromXs = [100 - fpad, 300 + fpad];
    for (const ms of [0, 180, 360, 600]) {
      const f = motion.frame('takeover', ms, withFrom);
      const pts = (l: number[], y: number) => l.map((x): [number, number] => [x, y]);
      const want = boundaryMapMorph29(
        pts(fromXs, 0.6 * from.height),
        pts(xs, pathY),
        ltSample29(TO_MORPH, ms),
      );
      expect(node(f, 'p2')?.d).toBe(want);
      expect(node(f, 'p0-0')?.clipPath).toBe(depositClip29(ltSample29(TO_DEPOSIT, ms)));
      expect(f.fromWords).toBeCloseTo(ltSample29(FROM_WORDS, ms), 3);
      expect(f.native?.name?.op).toBeCloseTo(ltSample29(TO_WORDS, ms), 3);
    }
    // No outgoing geometry: the bridge is this item's own boundary path.
    expect(node(motion.frame('takeover', 0, ctx), 'p2')?.d).toMatch(/^M/u);
  });

  it('calm caps ornaments at 0.1 and uses the calm lengths; reduced is landed and cuts', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    for (const ms of [0, 125, 250]) {
      const f = motion.frame('in', ms, calm);
      expect(node(f, 'p1')?.opacity ?? 0).toBeLessThanOrEqual(0.1);
      expect(node(f, 'p2')?.opacity ?? 0).toBeLessThanOrEqual(0.1);
    }
    expect(motion.frame('in', 250, calm).native?.role?.op).toBe(1);
    expect(motion.frame('out', 180, calm).native?.name?.op).toBe(0);
    const red = sampleLtContext29({ reduced: true });
    expect(motion.frame('in', 0, red)).toEqual(motion.frame('in', 700, red));
    expect(motion.frame('takeover', 100, red).fromWords).toBe(0);
    expect(motion.frame('takeover', 100, red).native?.name?.op).toBe(1);
  });

  it('keeps the cells whole-word wide (Gujarati clusters stay inside a cell)', () => {
    const f = motion.frame('in', 700, ctx);
    const g = box.lines[0]?.graphemes ?? [];
    const c = node(f, 'p0-0');
    for (const gr of g.slice(0, 3)) {
      expect(gr.x).toBeGreaterThanOrEqual(c?.x ?? 0);
      expect(gr.x + gr.width).toBeLessThanOrEqual((c?.x ?? 0) + (c?.width ?? 0));
    }
  });
});
