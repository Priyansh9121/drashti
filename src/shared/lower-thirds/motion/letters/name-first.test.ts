import { describe, expect, it } from 'vitest';
import { reviewedLowerThird } from '../../lower-third';
import { ltMotionProblems29, sampleLtContext29 } from '../kit/conformance';
import { ltMotion29, type LtBox29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import { LND_LOOP_OPACITY_MAX, rect, rectPath } from '../kit/lifecycle-lnd';
import {
  NAME_FIRST_LOOP_KEYS,
  NAME_FIRST_OUT_KEYS,
  NAME_FIRST_TAKEOVER_KEYS,
  nameFirst29,
} from './name-first';

const ctx = sampleLtContext29();
const node = (frame: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const found = frame.nodes?.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};
const words = (frame: LtMotionFrame29) => [frame.native?.name?.op, frame.native?.role?.op];
// The sample name 'સાંજની સભા' (48,24 420x92) padded by 0.35em (92 / 1.25 line height), kept in the band.
const pad = (0.35 * 92) / 1.25;
const NAME_EXTENT = rect(48 - pad, 0, 420 + 2 * pad, 116 + pad);
// A shorter one-line outgoing band (760x120) standing on the same bottom-left corner.
const FROM: LtBox29 = {
  width: 760,
  height: 120,
  px: 1,
  lines: [{ rect: rect(40, 16, 300, 60), words: [], graphemes: [] }],
};
const fromPad = (0.35 * 60) / 1.25;
const FROM_EXTENT = rect(40 - fromPad, 88, 300 + 2 * fromPad, 76 + fromPad);

describe('name-first (lifecycle, LtMotion29)', () => {
  it('conforms to the contract in bold, calm and reduced', () => {
    expect(ltMotion29('name-first')).toBe(nameFirst29);
    expect(ltMotionProblems29(nameFirst29)).toEqual([]);
    expect(ltMotionProblems29(nameFirst29, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(nameFirst29, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotionProblems29(nameFirst29, sampleLtContext29({ from: FROM }))).toEqual([]);
  });

  it('keeps the native entry and the authored lengths', () => {
    expect(nameFirst29.owns).toEqual(['out', 'still', 'takeover']);
    expect(nameFirst29.inMs).toBe(reviewedLowerThird('name-first')?.inMs);
    expect([nameFirst29.outMs, nameFirst29.takeoverMs, nameFirst29.loopMs]).toEqual([420, 600, 12000]);
    expect(NAME_FIRST_OUT_KEYS.map((k) => [k.atMs, k.value])).toEqual([
      [0, 0],
      [189, 0.75],
      [420, 1],
    ]);
    expect(NAME_FIRST_TAKEOVER_KEYS.map((k) => [k.atMs, k.value])).toEqual([
      [0, 0],
      [270, 0.8],
      [600, 1],
    ]);
    expect(NAME_FIRST_LOOP_KEYS.map((k) => [k.atMs, k.value])).toEqual([
      [0, 0],
      [6000, 1],
      [12000, 0],
    ]);
    for (const node of nameFirst29.scene(ctx)) expect(node.rest.opacity).toBe(0);
  });

  it('out nameContourRelease: whole band at 0, contracted onto the name at 189 (0.75), released at 420 (1)', () => {
    const start = nameFirst29.frame('out', 0, ctx);
    expect(start.native?.panel).toMatchObject({ x: 0, y: 0, sx: 1, sy: 1, op: 1 });
    expect(words(start)).toEqual([1, 1]);
    expect(node(start, 'contour').opacity).toBe(0);
    expect(node(start, 'ground-role').opacity).toBe(1);

    const mid = nameFirst29.frame('out', 189, ctx);
    expect(mid.native?.panel?.x).toBeCloseTo(NAME_EXTENT.x, 9);
    expect(mid.native?.panel?.y).toBe(0);
    expect(mid.native?.panel?.sx).toBeCloseTo(NAME_EXTENT.width / 1100, 9);
    expect(mid.native?.panel?.sy).toBeCloseTo(NAME_EXTENT.height / 208, 9);
    expect(mid.native?.panel?.org).toBe('0% 0%');
    // The name stays whole on the contracted ground; the role has cleared on its own ground.
    expect(words(mid)).toEqual([1, 0]);
    expect(mid.native?.panel?.op).toBe(1);
    expect(node(mid, 'ground-role').opacity).toBe(0);
    expect(node(mid, 'contour')).toMatchObject({ opacity: 1, dashArray: '1 1', d: rectPath(NAME_EXTENT) });

    const end = nameFirst29.frame('out', 420, ctx);
    expect(words(end)).toEqual([0, 0]);
    expect(end.native?.panel?.op).toBe(0);
    expect(node(end, 'contour').dashArray).toBe('0 1');
    for (const ms of [0, 100, 189, 300, 420]) {
      const f = nameFirst29.frame('out', ms, ctx);
      expect([f.native?.name?.x ?? 0, f.native?.name?.y ?? 0, f.native?.role?.y ?? 0]).toEqual([0, 0, 0]);
    }
  });

  it('takeover nameExtentContourMorph: outgoing extent at 0, incoming extent at 270 (0.8), settled at 600 (1)', () => {
    const tctx = sampleLtContext29({ from: FROM });
    const start = nameFirst29.frame('takeover', 0, tctx);
    expect(start.native?.panel).toMatchObject({ x: 0, y: 88, sx: 760 / 1100, sy: 120 / 208 });
    expect(node(start, 'contour')).toMatchObject({ opacity: 1, d: rectPath(FROM_EXTENT) });
    expect(start.native?.accent?.op).toBe(0);
    expect(start.fromWords).toBe(1);
    expect(words(start)).toEqual([0, 0]);

    const mid = nameFirst29.frame('takeover', 270, tctx);
    expect(node(mid, 'contour').d).toBe(rectPath(NAME_EXTENT));
    expect(mid.native?.panel?.x).toBeCloseTo(NAME_EXTENT.x, 9);
    expect(mid.native?.panel?.sx).toBeCloseTo(NAME_EXTENT.width / 1100, 9);

    // The JSON word crossfade, on grounds under both runs.
    expect(nameFirst29.frame('takeover', 300, tctx).fromWords).toBe(1);
    expect(words(nameFirst29.frame('takeover', 560, tctx))).toEqual([1, 1]);
    expect(node(nameFirst29.frame('takeover', 560, tctx), 'ground-role').opacity).toBe(1);

    const end = nameFirst29.frame('takeover', 600, tctx);
    expect(end.fromWords).toBe(0);
    expect(end.native?.panel).toMatchObject({ x: 0, y: 0, sx: 1, sy: 1, op: 1 });
    expect(end.native?.accent).toMatchObject({ op: 1, kind: 'line' });
    // The contour lies flat on the native 'line' accent under the name (3px, centred) and hands over to it.
    expect(node(end, 'contour')).toMatchObject({ opacity: 0, d: rectPath(rect(48, 117.5, 420, 0)) });
    // Without a measured outgoing band the morph starts from this band's own geometry.
    expect(nameFirst29.frame('takeover', 0, ctx).native?.panel).toMatchObject({ x: 0, y: 0, sx: 1, sy: 1 });
  });

  it('loop outerMarginHighlight: one dim light round the margin outside both word rectangles and back', () => {
    const at = (ms: number, more = {}) =>
      node(nameFirst29.frame('still', ms, sampleLtContext29(more)), 'margin-light');
    // Union of the two word rectangles (48,24)-(468,184), midway to the band edge.
    expect(nameFirst29.scene(ctx).find((n) => n.id === 'margin-light')?.rest.d).toBe(
      rectPath(rect(24, 12, 760, 184)),
    );
    expect(at(0).dashOffset).toBe(0);
    expect(at(6000).dashOffset).toBe(-1);
    expect(at(12000).dashOffset).toBe(0);
    for (const ms of [0, 3000, 6000, 9000]) expect(at(ms).opacity).toBe(LND_LOOP_OPACITY_MAX);
    expect(at(12000, { movement: 'calm' }).dashOffset).toBe(-1);
    expect(at(6000, { reduced: true }).opacity).toBe(0);
  });

  it('calm crossfades and reduced cuts', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(nameFirst29.frame('takeover', 125, calm).fromWords).toBe(1);
    expect(nameFirst29.frame('takeover', 250, calm).fromWords).toBe(0);
    expect(words(nameFirst29.frame('takeover', 240, calm))).toEqual([1, 1]);
    expect(nameFirst29.frame('out', 180, calm).native?.panel?.op).toBe(0);
    const reduced = sampleLtContext29({ reduced: true });
    expect(nameFirst29.frame('takeover', 0, reduced).fromWords).toBe(0);
    expect(words(nameFirst29.frame('takeover', 0, reduced))).toEqual([1, 1]);
    expect(words(nameFirst29.frame('out', 0, reduced))).toEqual([0, 0]);
  });
});
