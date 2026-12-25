import { describe, expect, it } from 'vitest';
import type { LtBox29, LtNode29, LtNodePaint29 } from '../kit/contract';
import {
  LT_REST_ONCE_29,
  ltFromPlateCut29,
  ltGroundKept29,
  ltGroundOnce29,
  ltGroundOnceOn29,
} from './ground-once';
import { clipOf, ctxFor, IDS, LOOKS, PHASES, twiceIn, type LookName } from './ground-once-test-kit';

/*
 * sc-ltv2, sweep A108 (the lead's (B)): a reading ground is laid once as the view draws a frame (ground-once.ts), on the
 * model in ground-once-test-kit.ts: nothing laid twice that the pass's rules can lay once, the gate, the decorations,
 * and the pass part by part. ground-once-identity-*-ltv2.test.ts check that an opaque look draws exactly as before.
 */

describe('a reading ground is laid once as the view draws Bold (sweep A108, (B))', () => {
  for (const id of IDS)
    it(`${id}: in, out and takeover, square and outline plates: nothing laid twice that could be once`, () => {
      expect(
        twiceIn(id, ctxFor('bold'), PHASES, (phase) => ltGroundOnceOn29(id, phase, 'bold', false)),
      ).toEqual([]);
    }, 120_000);
});

describe('what draws as before: Calm, Reduced, the still, the decorations', () => {
  it("Bold's in, out and takeover; Calm, Reduced and the still only for the items laid once at rest (the owner's (A))", () => {
    for (const id of IDS) {
      const rest = LT_REST_ONCE_29.has(id);
      for (const phase of ['in', 'out', 'takeover'] as const) {
        expect(ltGroundOnceOn29(id, phase, 'bold', false)).toBe(true);
        expect(ltGroundOnceOn29(id, phase, 'bold', true)).toBe(rest);
        expect(ltGroundOnceOn29(id, phase, 'calm', false)).toBe(rest);
        expect(ltGroundOnceOn29(id, phase, 'calm', true)).toBe(rest);
      }
      expect(ltGroundOnceOn29(id, 'still', 'bold', false)).toBe(rest);
      expect(ltGroundOnceOn29(id, 'still', 'calm', true)).toBe(rest);
    }
    // The panel decorations' items are not among them (the owner kept those as built).
    for (const id of ['hairline-type', 'letter-drop', 'tab-stack', 'ribbon-wave'])
      expect(LT_REST_ONCE_29.has(id)).toBe(false);
  });
  it('the panel decorations are left as built: never cut, never cutting', () => {
    const kept = (id: string) => ltGroundKept29(id);
    expect(kept('hairline-type')('p1-0')).toBe(true);
    expect(kept('letter-drop')('p1-3')).toBe(true);
    expect(kept('tab-stack')('p1')).toBe(true);
    expect(kept('ribbon-wave')('p2')).toBe(true);
    expect(kept('ribbon-wave')('p1')).toBe(false);
    expect(kept('plate-drop')('p1')).toBe(false);
  });
});

describe('the pass, part by part', () => {
  const box: LtBox29 = { width: 400, height: 100, px: 1, lines: [] };
  const node = (id: string, fill: 'ground' | 'accent' = 'ground'): LtNode29 => ({
    id,
    part: id,
    kind: 'rect',
    fill,
    rest: {},
  });
  const square = LOOKS.square.look;
  const plate = (op = 1, clip = '') => ({ pose: { opacity: op, transform: '', clip, origin: '' }, ink: 0 });
  it('a part under a whole one is cut away there, short of its edges by the overlap', () => {
    const paints = new Map<string, LtNodePaint29>([
      ['a', { x: 0, y: 0, width: 200, height: 100, opacity: 0.5 }],
      ['b', { x: 100, y: 0, width: 200, height: 100, opacity: 1 }],
    ]);
    const once = ltGroundOnce29({
      box,
      scene: [node('a'), node('b')],
      paint: (id) => paints.get(id),
      look: square,
    });
    const a = clipOf(once.nodes.get('a'), { x: 0, y: 0, width: 200, height: 100 });
    expect(a(50, 50)).toBe(true);
    expect(a(100.5, 50)).toBe(true);
    expect(a(150, 50)).toBe(false);
    expect(once.nodes.get('b')).toBe('');
  });
  it('the plate under a whole part is cut away whatever its look; a part-way one on it gives way only where it is flat', () => {
    const paints = new Map<string, LtNodePaint29>([
      ['whole', { x: 0, y: 0, width: 100, height: 100, opacity: 1 }],
      ['half', { x: 200, y: 0, width: 100, height: 100, opacity: 0.5 }],
    ]);
    const scene = [node('whole'), node('half')];
    for (const name of Object.keys(LOOKS) as LookName[]) {
      const once = ltGroundOnce29({
        box,
        scene,
        paint: (id) => paints.get(id),
        plate: plate(),
        look: LOOKS[name].look,
      });
      const p = clipOf(once.plate, { x: 0, y: 0, width: 400, height: 100 });
      expect(p(50, 50), name).toBe(false);
      expect(p(250, 50), name).toBe(true);
      const half = clipOf(once.nodes.get('half'), { x: 200, y: 0, width: 100, height: 100 });
      expect(half(250, 50), name).toBe(!LOOKS[name].look.flat);
    }
  });
  it('a part-way part gives way to no plate that is not whole, has its own clip, or is in another ink', () => {
    const paints = new Map<string, LtNodePaint29>([
      ['half', { x: 200, y: 0, width: 100, height: 100, opacity: 0.5 }],
    ]);
    const scene = [node('half')];
    const run = (p: ReturnType<typeof plate>, fromInk?: number) =>
      ltGroundOnce29({
        box,
        scene,
        paint: (id) => ({ ...paints.get(id), ...(fromInk !== undefined && { fromInk }) }),
        plate: p,
        look: square,
      }).nodes.get('half');
    expect(run(plate())).not.toBe('');
    expect(run(plate(0.9))).toBe('');
    expect(run(plate(1, 'inset(0 50% 0 0)'))).toBe('');
    expect(run(plate(), 0.4)).toBe('');
  });
  it('something else under a part-way part keeps it over that thing', () => {
    const paints = new Map<string, LtNodePaint29>([
      ['line', { x: 0, y: 40, width: 400, height: 4, opacity: 1 }],
      ['half', { x: 200, y: 0, width: 100, height: 100, opacity: 0.5 }],
    ]);
    const once = ltGroundOnce29({
      box,
      scene: [node('line', 'accent'), node('half')],
      paint: (id) => paints.get(id),
      plate: plate(),
      look: square,
    });
    const half = clipOf(once.nodes.get('half'), { x: 200, y: 0, width: 100, height: 100 });
    expect(half(250, 42)).toBe(true);
    expect(half(250, 39)).toBe(true);
    expect(half(250, 20)).toBe(false);
    expect(half(250, 80)).toBe(false);
  });
  it('a stroke is never cut: a cut stays inside it, and the clip keeps its outer half', () => {
    const paints = new Map<string, LtNodePaint29>([
      ['cell', { x: 100, y: 20, width: 100, height: 60, opacity: 0.5 }],
      ['over', { x: 0, y: 0, width: 400, height: 100, opacity: 1 }],
    ]);
    const once = ltGroundOnce29({
      box,
      scene: [{ ...node('cell'), stroke: 'accent', strokeWidth: 4 }, node('over')],
      paint: (id) => paints.get(id),
      look: square,
    });
    const cell = clipOf(once.nodes.get('cell'), { x: 100, y: 20, width: 100, height: 60 });
    expect(cell(150, 50)).toBe(false);
    // The stroke: 2 px in and 2 px out of the edge.
    for (const [x, y] of [
      [101, 50],
      [99, 50],
      [199, 50],
      [201, 50],
      [150, 21],
      [150, 19],
      [150, 79],
      [150, 81],
    ] as const)
      expect(cell(x, y), `${String(x)},${String(y)}`).toBe(true);
  });
  it('a part-way part on the plate keeps the box of anything else under it, and gives way elsewhere', () => {
    const paints = new Map<string, LtNodePaint29>([
      ['tab', { points: '20,10 60,10 60,90 20,90', opacity: 1 }],
      ['half', { x: 0, y: 0, width: 200, height: 100, opacity: 0.5 }],
    ]);
    const tab: LtNode29 = { id: 'tab', part: 'tab', kind: 'polygon', fill: 'accent', rest: {} };
    const once = ltGroundOnce29({
      box,
      scene: [tab, node('half')],
      paint: (id) => paints.get(id),
      plate: plate(),
      look: square,
    });
    const half = clipOf(once.nodes.get('half'), { x: 0, y: 0, width: 200, height: 100 });
    expect(half(40, 50)).toBe(true);
    expect(half(150, 50)).toBe(false);
    const path: LtNode29 = { id: 'tab', part: 'tab', kind: 'path', fill: 'accent', rest: {} };
    const blind = ltGroundOnce29({
      box,
      scene: [path, node('half')],
      paint: (id) => paints.get(id),
      plate: plate(),
      look: square,
    });
    expect(blind.nodes.get('half')).toBe('');
  });
  it('a folded plate grounds the upright rectangle inside its folded picture', () => {
    const paints = new Map<string, LtNodePaint29>([
      ['half', { x: 0, y: 0, width: 400, height: 100, opacity: 0.5 }],
    ]);
    const once = ltGroundOnce29({
      box,
      scene: [node('half')],
      paint: (id) => paints.get(id),
      plate: {
        pose: { opacity: 1, transform: 'perspective(1200px) rotateX(60deg)', clip: '', origin: '50% 100%' },
        ink: 0,
      },
      look: square,
    });
    const half = clipOf(once.nodes.get('half'), { x: 0, y: 0, width: 400, height: 100 });
    // Folded about its lower edge: its top comes down to about half its height, and in from each side.
    expect(half(200, 90)).toBe(false);
    expect(half(200, 30)).toBe(true);
    expect(half(1, 90)).toBe(true);
    expect(half(399, 90)).toBe(true);
  });
  it("a whole part's own inset (an item's wipe) grounds only what it keeps", () => {
    const paints = new Map<string, LtNodePaint29>([
      ['wiped', { x: 0, y: 0, width: 200, height: 100, opacity: 1, clipPath: 'inset(0 0 0 50%)' }],
    ]);
    const once = ltGroundOnce29({
      box,
      scene: [node('wiped')],
      paint: (id) => paints.get(id),
      plate: plate(),
      look: square,
    });
    const p = clipOf(once.plate, { x: 0, y: 0, width: 400, height: 100 });
    expect(p(50, 50)).toBe(true);
    expect(p(150, 50)).toBe(false);
    expect(p(250, 50)).toBe(true);
    // Its own clip is the item's: the pass leaves it.
    expect(once.nodes.has('wiped')).toBe(false);
  });
  it("a part-way part with its own inset (an item's wipe) gives way within what that keeps", () => {
    const paints = new Map<string, LtNodePaint29>([
      ['wiped', { x: 300, y: 0, width: 200, height: 100, opacity: 0.5, clipPath: 'inset(0 0 0 25%)' }],
    ]);
    const once = ltGroundOnce29({
      box,
      scene: [node('wiped')],
      paint: (id) => paints.get(id),
      plate: plate(),
      look: square,
    });
    const w = clipOf(once.nodes.get('wiped'), { x: 300, y: 0, width: 200, height: 100 });
    // Its wipe still keeps its left quarter out; on the plate (to x = 400) it gives way, a px short of the plate's edge.
    expect(w(340, 50)).toBe(false);
    expect(w(375, 50)).toBe(false);
    expect(w(399.5, 50)).toBe(true);
    expect(w(450, 50)).toBe(true);
    // Not whole, it leaves the plate as it is.
    expect(once.plate).toBe('');
  });
  it('a whole convex polygon of ground grounds what is under it, row by row along its slant', () => {
    const paints = new Map<string, LtNodePaint29>([
      ['slant', { points: '100,0 300,0 260,100 60,100', opacity: 1 }],
    ]);
    const slant: LtNode29 = { id: 'slant', part: 'slant', kind: 'polygon', fill: 'ground', rest: {} };
    const once = ltGroundOnce29({
      box,
      scene: [slant],
      paint: (id) => paints.get(id),
      plate: plate(),
      look: square,
    });
    const p = clipOf(once.plate, { x: 0, y: 0, width: 400, height: 100 });
    // Inside its slant (the edge at x = 100 - 0.4 y on the left), cut to within a strip's step and the overlap.
    expect(p(180, 50)).toBe(false);
    expect(p(84, 50)).toBe(false);
    expect(p(76, 50)).toBe(true);
    expect(p(40, 50)).toBe(true);
    expect(p(350, 50)).toBe(true);
    // Part-way, in the plate's ink, it gives way (cut on its points' box) where the whole plate and a whole
    // one of its ink under it are; the one under it is left as it is.
    const faded = ltGroundOnce29({
      box,
      scene: [{ ...slant, id: 'under' }, slant],
      paint: (id) => ({ points: '100,0 300,0 260,100 60,100', opacity: id === 'under' ? 1 : 0.5 }),
      plate: plate(),
      look: square,
    });
    const on = clipOf(faded.nodes.get('slant'), { x: 60, y: 0, width: 240, height: 100 });
    expect(on(180, 50)).toBe(false);
    const under = clipOf(faded.nodes.get('under'), { x: 60, y: 0, width: 240, height: 100 });
    expect(under(180, 50)).toBe(true);
    const bent: LtNode29 = { ...slant, id: 'bent' };
    const concave = ltGroundOnce29({
      box,
      scene: [bent],
      paint: () => ({ points: '0,0 200,0 100,50 200,100 0,100', opacity: 1 }),
      plate: plate(),
      look: square,
    });
    expect(concave.plate).toBe('');
  });
  it('a plate clipped by a polygon round all of its box is whole, and its cut keeps that polygon', () => {
    const paints = new Map<string, LtNodePaint29>([
      ['whole', { x: 0, y: 0, width: 100, height: 100, opacity: 1 }],
    ]);
    const once = ltGroundOnce29({
      box,
      scene: [node('whole')],
      paint: (id) => paints.get(id),
      plate: plate(1, 'polygon(0% 0%, 200% 0%, 100% 100%, 0% 100%)'),
      look: square,
    });
    expect(once.plate?.startsWith('polygon(evenodd, 0% 0%, 200% 0%, 100% 100%, 0% 100%, 0% 0%,')).toBe(true);
    const p = clipOf(once.plate, { x: 0, y: 0, width: 400, height: 100 });
    expect(p(50, 50)).toBe(false);
    expect(p(250, 50)).toBe(true);
    expect(once.covers.some((c) => c.x <= 200 && c.x + c.width >= 300)).toBe(true);
  });
  it("the outgoing plate is cut away under the incoming band's covers, in its own box", () => {
    const from: LtBox29 = { x: 100, y: -20, width: 300, height: 80, px: 1, lines: [] };
    const clip = ltFromPlateCut29([{ x: 0, y: 0, width: 400, height: 100 }], from, {
      opacity: 1,
      transform: '',
      clip: '',
      origin: '',
    });
    const inside = clipOf(clip, { x: 0, y: 0, width: 300, height: 80 });
    expect(inside(150, 10)).toBe(true);
    expect(inside(150, 40)).toBe(false);
    expect(ltFromPlateCut29([], from, { opacity: 1, transform: '', clip: '', origin: '' })).toBe('');
    expect(
      ltFromPlateCut29([{ x: 0, y: 0, width: 400, height: 100 }], from, {
        opacity: 1,
        transform: '',
        clip: 'polygon(0% 0%, 100% 0%, 50% 100%)',
        origin: '',
      }),
    ).toBeUndefined();
  });
});
