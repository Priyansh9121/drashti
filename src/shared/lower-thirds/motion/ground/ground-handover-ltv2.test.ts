import { describe, expect, it } from 'vitest';
import { reviewedLowerThird, type ReviewedPose } from '../../lower-third';
import { reviewedPose } from '../../lower-third-frame';
import type {
  LtBox29,
  LtMotion29,
  LtMotionContext29,
  LtMotionPhase29,
  LtNode29,
  LtNodeFrame29,
  LtRect29,
} from '../kit/contract';
import { sampleLtBox29, sampleLtFromBox29 } from '../kit/conformance';
import { LT_HANDOVER_OVERLAP_PX_29, ltGroundCut29 } from './ground-handover';
import { ltGroundKept29, ltGroundOnce29, ltGroundOnceOn29, ltPlateLook29 } from './ground-once';
import { ltMotion29 } from '../kit/index';

/*
 * sc-ltv2, sweep A108/A116: one reading ground, never laid twice. A model of what a frame draws for its reading grounds
 * (the native panel, and the overlay's nodes in a ground ink), point-sampled on a grid of band pixels. The view draws
 * each frame through its pass that lays a ground once (ground-once.ts), here on a square plate of one flat colour.
 */
const SQUARE = ltPlateLook29('band', { background: 'G', borderRadius: 0 }, 'G', false);

const motionOf = (id: string): LtMotion29 => {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(id);
  return motion;
};

type Inside = (x: number, y: number) => boolean;

/** A clip as the view draws it, on a box: '' and 'none' keep all; inset() and an even-odd polygon() in %. */
function clipOf(clip: string | undefined, box: LtRect29): Inside {
  const text = (clip ?? '').replace(/\s+(?:fill|stroke|border)-box$/u, '').trim();
  if (text === '' || text === 'none') return () => true;
  const len = (v: string, size: number) => (v.endsWith('%') ? (parseFloat(v) / 100) * size : parseFloat(v));
  const inset = /^inset\(([^)]*)\)$/u.exec(text);
  if (inset) {
    const v = (inset[1] ?? '').trim().split(/\s+/u);
    const [t = '0', r = t, b = t, l = r] = v;
    const top = box.y + len(t, box.height);
    const bottom = box.y + box.height - len(b, box.height);
    const left = box.x + len(l, box.width);
    const right = box.x + box.width - len(r, box.width);
    return (x, y) => x >= left && x <= right && y >= top && y <= bottom;
  }
  const poly = /^polygon\(evenodd,([^)]*)\)$/u.exec(text);
  if (!poly) throw new Error(`a clip this model does not read: ${text}`);
  const pts = (poly[1] ?? '').split(',').map((p) => {
    const [a = '0', b = '0'] = p.trim().split(/\s+/u);
    return [box.x + len(a, box.width), box.y + len(b, box.height)] as const;
  });
  return (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
      const [xi, yi] = pts[i] ?? [0, 0];
      const [xj, yj] = pts[j] ?? [0, 0];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
}

interface Layer {
  readonly name: string;
  readonly op: number;
  /** 0: this look's ground; 1: the outgoing look's. */
  readonly from: number;
  readonly inside: Inside;
}

/** The native panel: the band's box posed (translate, scale about its origin; no turn in these items) and clipped. */
function panelLayer(pose: ReviewedPose, box: LtBox29, from: number, cut = ''): Layer {
  const w = box.width;
  const h = box.height;
  const sx = (pose.s ?? 1) * (pose.sx ?? 1);
  const sy = (pose.s ?? 1) * (pose.sy ?? 1);
  const [ox = '50%', oy = '50%'] = (pose.org ?? '50% 50%').split(/\s+/u);
  const o = (v: string, size: number) => (v.endsWith('%') ? (parseFloat(v) / 100) * size : parseFloat(v));
  const cx = o(ox, w);
  const cy = o(oy, h);
  const tx = (pose.x ?? 0) * box.px;
  const ty = (pose.y ?? 0) * box.px;
  const own = { x: 0, y: 0, width: w, height: h };
  const clip = clipOf(pose.cl, own);
  const passed = clipOf(cut, own);
  return {
    name: 'native panel',
    op: pose.op ?? 1,
    from,
    inside: (x, y) => {
      // Back into the panel's own box.
      const lx = (x - tx - cx) / sx + cx;
      const ly = (y - ty - cy) / sy + cy;
      return lx >= 0 && lx <= w && ly >= 0 && ly <= h && clip(lx, ly) && passed(lx, ly);
    },
  };
}

/** A rect node (rounded corners kept: a cut must lie under what the node really covers). */
function nodeLayer(node: LtNode29, paint: LtNodeFrame29 | LtNode29['rest']): Layer | null {
  if (node.kind !== 'rect') throw new Error(`${node.id}: a ground this model does not draw (${node.kind})`);
  const r = { x: paint.x ?? 0, y: paint.y ?? 0, width: paint.width ?? 0, height: paint.height ?? 0 };
  const rx = Math.min(paint.rx ?? 0, r.width / 2, r.height / 2);
  const clip = clipOf(paint.clipPath, r);
  const fromInk = node.fill === 'fromGround' ? 1 : (paint.fromInk ?? 0);
  return {
    name: node.id,
    op: paint.opacity ?? 1,
    from: fromInk,
    inside: (x, y) => {
      if (x < r.x || x > r.x + r.width || y < r.y || y > r.y + r.height) return false;
      const dx = Math.max(r.x + rx - x, x - (r.x + r.width - rx), 0);
      const dy = Math.max(r.y + rx - y, y - (r.y + r.height - rx), 0);
      return dx * dx + dy * dy <= rx * rx + 1e-9 && clip(x, y);
    },
  };
}

const VISIBLE = 0.02;
const ground = (n: LtNode29) => n.fill === 'ground' || n.fill === 'fromGround';

/**
 * The reading grounds a frame draws, bottom first (the native panel under the overlay; the overlay in scene order),
 * through the view's pass where it draws one (`once`).
 */
function layersOf(
  motion: LtMotion29,
  phase: LtMotionPhase29,
  ms: number,
  ctx: LtMotionContext29,
  once = true,
): Layer[] {
  const f = motion.frame(phase, ms, ctx);
  const landed = reviewedLowerThird(motion.id)?.pose(1);
  const out: Layer[] = [];
  const panel = f.native?.panel ?? landed?.panel;
  const frames = new Map((f.nodes ?? []).map((n) => [n.id, n]));
  const scene = motion.scene(ctx);
  const paint = (node: LtNode29) => ({ ...node.rest, ...frames.get(node.id) });
  const inks = phase === 'takeover' ? (f.nativeFromInk?.panel ?? 0) : 0;
  const pass =
    once && ltGroundOnceOn29(motion.id, phase, ctx.movement, ctx.reduced)
      ? ltGroundOnce29({
          box: ctx.box,
          scene,
          paint: (id) => {
            const node = scene.find((n) => n.id === id);
            return node ? paint(node) : undefined;
          },
          plate: panel ? { pose: reviewedPose(panel), ink: inks } : undefined,
          look: SQUARE,
          kept: ltGroundKept29(motion.id),
          oneInk: phase !== 'takeover',
        })
      : null;
  if (panel) out.push(panelLayer(panel, ctx.box, inks, pass?.plate ?? ''));
  for (const node of scene) {
    if (!ground(node)) continue;
    const cut = pass?.nodes.get(node.id);
    const layer = nodeLayer(node, { ...paint(node), ...(cut !== undefined && { clipPath: cut }) });
    if (layer) out.push(layer);
  }
  return out;
}

const STEP = 2;
/** Beyond the band: the sample outgoing band lies 24 px above it. */
const REACH = 64;
function* cells(box: LtBox29): Generator<readonly [number, number]> {
  for (let y = -REACH + STEP / 2; y < box.height + REACH; y += STEP)
    for (let x = -REACH + STEP / 2; x < box.width + REACH; x += STEP) yield [x, y];
}

/** Deep inside: the point and the four at ±d all in it (a seam strip along any of its edges does not count). */
const deep = (l: Layer, x: number, y: number, d: number) =>
  l.inside(x, y) &&
  l.inside(x - d, y - d) &&
  l.inside(x + d, y - d) &&
  l.inside(x - d, y + d) &&
  l.inside(x + d, y + d);

/** Band px² where two visible grounds lie on each other away from their edges (`seam` px of an edge is a seam). */
function laidTwice(layers: readonly Layer[], box: LtBox29, seam: number): { area: number; pair: string } {
  const shown = layers.filter((l) => l.op > VISIBLE);
  let area = 0;
  let pair = '';
  for (const [x, y] of cells(box)) {
    const on = shown.filter((l) => deep(l, x, y, seam));
    if (on.length < 2) continue;
    area += STEP * STEP;
    pair ||= on.map((l) => l.name).join(' × ');
  }
  return { area, pair };
}

/** The colour an opaque look draws at a point: two inks (this look's, the outgoing look's), composited bottom first. */
function opaqueAt(layers: readonly Layer[], x: number, y: number): readonly [number, number] {
  let to = 0;
  let from = 0;
  for (const l of layers) {
    if (!l.inside(x, y)) continue;
    const a = Math.min(1, Math.max(0, l.op));
    to = to * (1 - a) + a * (1 - l.from);
    from = from * (1 - a) + a * l.from;
  }
  return [Number(to.toFixed(9)), Number(from.toFixed(9))];
}

// The handovers (Bold; Calm and Reduced draw as before) and how far a cut's seam may reach (overlap, corner radius).
const CASES = [
  { id: 'name-first', phase: 'out', seam: LT_HANDOVER_OVERLAP_PX_29 },
  { id: 'name-first', phase: 'takeover', seam: LT_HANDOVER_OVERLAP_PX_29 },
  { id: 'ribbon-unfold', phase: 'takeover', seam: LT_HANDOVER_OVERLAP_PX_29 },
  { id: 'word-cascade-up', phase: 'out', seam: 2 * (LT_HANDOVER_OVERLAP_PX_29 + 3) },
  { id: 'word-cascade-up', phase: 'takeover', seam: 2 * (LT_HANDOVER_OVERLAP_PX_29 + 3) },
] as const;
const SAMPLES = 24;

const ctxFor = (movement: 'bold' | 'calm', reduced = false): LtMotionContext29 => ({
  box: sampleLtBox29(),
  movement,
  reduced,
  from: sampleLtFromBox29(),
});
const lengthOf = (m: LtMotion29, phase: LtMotionPhase29) => (phase === 'out' ? m.outMs : m.takeoverMs);
const times = (m: LtMotion29, phase: LtMotionPhase29) =>
  Array.from({ length: SAMPLES + 1 }, (_, k) => Math.round((k * lengthOf(m, phase)) / SAMPLES));

describe('ltGroundCut29: a ground cut away where another already grounds it', () => {
  const self = { x: 100, y: 50, width: 200, height: 100 };
  it('no cover that reaches it: no cut; a cover over all of it: all of it', () => {
    expect(ltGroundCut29(self, [])).toBe('');
    expect(ltGroundCut29(self, [{ x: 400, y: 0, width: 50, height: 50 }])).toBe('');
    expect(ltGroundCut29(self, [{ x: 0, y: 0, width: 500, height: 500 }])).toBe('inset(50%)');
  });
  it('a cover inside it is cut out short of its own edges by the overlap; at its edges the cut meets them', () => {
    const clip = ltGroundCut29(self, [{ x: 150, y: 0, width: 50, height: 500 }]);
    const inside = clipOf(clip, self);
    // The cover spans 150..200 across; the cut 151..199, all the way down (the cover reaches past both edges).
    expect(inside(150.5, 100)).toBe(true);
    expect(inside(151.5, 100)).toBe(false);
    expect(inside(198.5, 100)).toBe(false);
    expect(inside(199.5, 100)).toBe(true);
    expect(inside(175, 50.5)).toBe(false);
    expect(inside(175, 149.5)).toBe(false);
    expect(inside(120, 100)).toBe(true);
  });
  it('covers that lie on each other cut once: the even-odd rule never lets their common part back in', () => {
    const covers = [
      { x: 120, y: 60, width: 100, height: 60 },
      { x: 160, y: 80, width: 100, height: 60 },
      { x: 180, y: 70, width: 30, height: 30 },
    ];
    const inside = clipOf(ltGroundCut29(self, covers, 0), self);
    for (let y = 51; y < 150; y += 1)
      for (let x = 101; x < 300; x += 1) {
        const covered = covers.some((c) => x > c.x && x < c.x + c.width && y > c.y && y < c.y + c.height);
        if (covered) expect(inside(x, y), `${String(x)},${String(y)}`).toBe(false);
      }
  });
});

describe('a ground is laid once (sweep A108, A116)', () => {
  for (const c of CASES) {
    it(`${c.id} ${c.phase} (Bold): no two visible grounds lie on each other, but along a seam`, () => {
      const motion = motionOf(c.id);
      const ctx = ctxFor('bold');
      const twice = times(motion, c.phase)
        .map((ms) => ({ ms, ...laidTwice(layersOf(motion, c.phase, ms, ctx), ctx.box, c.seam + STEP) }))
        .filter((t) => t.area > 0);
      expect(twice).toEqual([]);
    }, 60_000);

    it(`${c.id} ${c.phase} (Bold): an opaque look draws what it drew (every cut lies under a whole ground)`, () => {
      const motion = motionOf(c.id);
      const ctx = ctxFor('bold');
      for (const ms of times(motion, c.phase)) {
        const f = motion.frame(c.phase, ms, ctx);
        // The same frame laid as before the handover: no cut, every step at the steps' own opacity.
        const steps = (f.nodes ?? []).filter((n) => n.id.startsWith('step-'));
        const plain = steps.at(-1)?.opacity;
        const uncut = {
          ...f,
          ...(f.native?.panel && { native: { ...f.native, panel: { ...f.native.panel, cl: undefined } } }),
          nodes: (f.nodes ?? []).map((n) => ({
            ...n,
            ...(n.clipPath !== undefined && { clipPath: '' }),
            ...(n.id.startsWith('step-') && plain !== undefined && { opacity: plain }),
          })),
        };
        const now = layersOf({ ...motion, frame: () => f }, c.phase, ms, ctx);
        const before = layersOf({ ...motion, frame: () => uncut }, c.phase, ms, ctx, false);
        let differ = 0;
        for (const [x, y] of cells(ctx.box)) {
          const a = opaqueAt(now, x, y);
          const b = opaqueAt(before, x, y);
          if (Math.abs(a[0] - b[0]) > 1e-6 || Math.abs(a[1] - b[1]) > 1e-6) differ += 1;
        }
        expect(differ, `${c.id} ${c.phase} at ${String(ms)} ms`).toBe(0);
      }
    }, 60_000);
  }
});

describe('Calm and Reduced draw as before: no handover there', () => {
  const IDS = [...new Set(CASES.map((c) => c.id))];
  for (const id of IDS)
    for (const [movement, reduced] of [
      ['calm', false],
      ['calm', true],
      ['bold', true],
    ] as const)
      it(`${id}, ${movement}${reduced ? ' reduced' : ''}: no cut, every step at one opacity`, () => {
        const motion = motionOf(id);
        const ctx = ctxFor(movement, reduced);
        for (const phase of ['out', 'takeover', 'still'] as const)
          for (const ms of phase === 'still' ? [0, 500, 3000] : times(motion, phase)) {
            const f = motion.frame(phase, ms, ctx);
            expect(f.native?.panel?.cl, `${phase} ${String(ms)}`).toBeUndefined();
            for (const n of f.nodes ?? []) expect([undefined, ''], n.id).toContain(n.clipPath);
            const steps = new Set(
              (f.nodes ?? []).filter((n) => n.id.startsWith('step-')).map((n) => n.opacity),
            );
            expect(steps.size, `${phase} ${String(ms)}`).toBeLessThanOrEqual(1);
          }
      });
});
