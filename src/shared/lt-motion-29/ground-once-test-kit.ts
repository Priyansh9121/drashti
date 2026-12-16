import { reviewedLowerThird, type ReviewedPose } from '../lower-third-29';
import { reviewedPose } from '../lower-third-29-frame';
import type {
  LtBox29,
  LtMotion29,
  LtMotionContext29,
  LtMotionFrame29,
  LtMotionPhase29,
  LtNode29,
  LtNodePaint29,
  LtRect29,
} from './contract';
import { sampleLtBox29, sampleLtFromBox29 } from './conformance';
import { LT_HANDOVER_OVERLAP_PX_29 } from './ground-handover';
import {
  ltFromPlateCut29,
  ltGroundKept29,
  ltGroundOnce29,
  ltPlateLook29,
  type LtPlateLook29,
} from './ground-once';
import { ltMotion29, ltMotionIds29 } from './index';

/*
 * Test kit (not imported by production code), sc-ltv2, sweep A108: a reading ground is laid once as the view draws a
 * frame (ground-once.ts). The ground-once-*ltv2 tests share this model
 * of what the view draws, point-sampled on a grid of band pixels: the native plate in its look (rounded corners, a
 * border, a flat fill or one with something drawn on it), the overlay's nodes, and in a takeover the outgoing band's
 * plate under it all. Colours are vectors (this look's ground, the outgoing look's, the border, a pattern, anything
 * else), composited bottom first, so an opaque look's picture is compared exactly.
 */

export const G = '#123456ff';
export const LOOKS = {
  /** A square plate of one flat colour. */
  square: { look: ltPlateLook29('band', { background: G, borderRadius: 0 }, G, false), alpha: 1 },
  /** Rounded and bordered (outline): its border is another colour, its corners are not the plate. */
  outline: {
    look: ltPlateLook29('band', { background: G, borderRadius: 18, border: '6px solid #ff0000' }, G, false),
    alpha: 1,
  },
  /** Glass: a light over a lighter fill (never one flat colour, never solid), its edge of light. */
  glass: {
    look: ltPlateLook29(
      'band',
      {
        background: `linear-gradient(180deg, #fff3, #fff1), ${G}`,
        borderRadius: 30,
        border: '1px solid #fff6',
      },
      G,
      false,
    ),
    alpha: 0.6,
  },
  /** A moving background on a rounded plate: one solid fill with pieces drawn on it. */
  moving: { look: ltPlateLook29('band', { background: G, borderRadius: 18 }, G, true), alpha: 1 },
} as const satisfies Record<string, { look: LtPlateLook29; alpha: number }>;
export type LookName = keyof typeof LOOKS;
export const LOOK_NAMES = Object.keys(LOOKS) as LookName[];

// Colour channels: this look's ground, the outgoing look's ground, a border, a pattern, anything else.
export type Vec = readonly [number, number, number, number, number];
export const ink = (from: number): Vec => [1 - from, from, 0, 0, 0];
export const BORDER: Vec = [0, 0, 1, 0, 0];
export const OTHER: Vec = [0, 0, 0, 0, 1];
export const pattern = (x: number, y: number): Vec => [
  0,
  0,
  0,
  0.2 + 0.7 * Math.abs(Math.sin(x * 0.37 + y * 0.11)),
  0,
];

export type Inside = (x: number, y: number) => boolean;

/** The top-level pieces of a CSS list, split at `sep` outside parentheses. */
export function piecesOf(text: string, sep: RegExp): string[] {
  const out: string[] = [];
  let depth = 0;
  let at = '';
  for (const ch of text) {
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    if (depth === 0 && sep.test(ch)) {
      if (at.trim() !== '') out.push(at.trim());
      at = '';
    } else at += ch;
  }
  if (at.trim() !== '') out.push(at.trim());
  return out;
}

/** A length on `size`: %, px or bare, or the view's `calc(var(--lt29-pixel, 1px) * n)` (n band pixels of `px`). */
export function lengthOn(v: string, size: number, px: number): number {
  const pixel = /^calc\(var\(--lt29-pixel,\s*1px\)\s*\*\s*(-?[\d.e+-]+)\)$/u.exec(v);
  if (pixel) return Number(pixel[1]) * px;
  if (v.endsWith('%')) return (parseFloat(v) / 100) * size;
  const n = parseFloat(v);
  if (!Number.isFinite(n)) throw new Error(`a length this model does not read: ${v}`);
  return n;
}

/** A clip as the view draws it, on a box: '' keeps all; inset() and an even-odd polygon() in %, px or band pixels. */
export function clipOf(clip: string | undefined, box: LtRect29, px = 1): Inside {
  const text = (clip ?? '').replace(/\s+(?:fill|stroke|border)-box$/u, '').trim();
  if (text === '' || text === 'none') return () => true;
  const len = (v: string, size: number) => lengthOn(v, size, px);
  const inset = /^inset\((.*)\)$/u.exec(text);
  if (inset) {
    const [t = '0', r = t, b = t, l = r] = piecesOf(inset[1] ?? '', /\s/u);
    const top = box.y + len(t, box.height);
    const bottom = box.y + box.height - len(b, box.height);
    const left = box.x + len(l, box.width);
    const right = box.x + box.width - len(r, box.width);
    // inset(50%) and the like keep nothing.
    if (!(right > left && bottom > top)) return () => false;
    return (x, y) => x >= left && x <= right && y >= top && y <= bottom;
  }
  const poly = /^polygon\((.*)\)$/u.exec(text);
  if (!poly) throw new Error(`a clip this model does not read: ${text}`);
  const words = piecesOf(poly[1] ?? '', /,/u);
  if (words[0] === 'evenodd' || words[0] === 'nonzero') words.shift();
  const pts = words.map((p) => {
    const [a = '0', b = '0'] = piecesOf(p, /\s/u);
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

/** Back from the band into a node's own box: its transform (translate, scale) about its origin, read here anew. */
export function backOf(transform: string | undefined, origin: string | undefined, box: LtRect29) {
  const text = (transform ?? '').trim();
  const words = (origin ?? 'center').trim().split(/\s+/u);
  const [ow = 'center', oh = 'center'] =
    words.length === 1 && (words[0] === 'top' || words[0] === 'bottom') ? ['center', words[0]] : words;
  const at = (w: string, size: number) =>
    w === 'center'
      ? size / 2
      : w === 'left' || w === 'top'
        ? 0
        : w === 'right' || w === 'bottom'
          ? size
          : len(w, size);
  const len = (v: string, size: number) => (v.endsWith('%') ? (parseFloat(v) / 100) * size : parseFloat(v));
  const ox = box.x + at(ow, box.width);
  const oy = box.y + at(oh, box.height);
  // Each function maps a point; the list applies right to left, so going back undoes them left to right.
  const steps: ((p: [number, number]) => [number, number])[] = [];
  for (const [, fn = '', args = ''] of text.matchAll(/(\w+)\(([^)]*)\)/gu)) {
    const v = args.split(/[\s,]+/u).filter(Boolean);
    const [a = '0', b] = v;
    if (fn === 'translate')
      steps.push(([x, y]) => [x - len(a, box.width), y - (b === undefined ? 0 : len(b, box.height))]);
    else if (fn === 'translateX') steps.push(([x, y]) => [x - len(a, box.width), y]);
    else if (fn === 'translateY') steps.push(([x, y]) => [x, y - len(a, box.height)]);
    else if (fn === 'scale') {
      const sx = Number(a);
      const sy = Number(b ?? a);
      steps.push(([x, y]) => [ox + (x - ox) / sx, oy + (y - oy) / sy]);
    } else if (fn === 'scaleX') steps.push(([x, y]) => [ox + (x - ox) / Number(a), y]);
    else if (fn === 'scaleY') steps.push(([x, y]) => [x, oy + (y - oy) / Number(a)]);
    else throw new Error(`a transform this model does not read: ${text}`);
  }
  return (x: number, y: number): [number, number] => steps.reduce<[number, number]>((p, f) => f(p), [x, y]);
}

export interface Layer {
  readonly name: string;
  /** A reading ground (a ground ink, not a kept decoration). */
  readonly ground: boolean;
  readonly op: number;
  readonly from: number;
  /** Its colour at a band point, or null where it draws nothing. */
  readonly colour: (x: number, y: number) => Vec | null;
  /** Where it hides what lies under it, whatever its clip (its own fill, at full opacity, in one solid colour). */
  readonly hides: Inside;
  /** Where it is drawn with its clips. */
  readonly drawn: Inside;
  /** Its own clip is none or an inset (one a cut can keep): the pass may cut it. */
  readonly cuttable: boolean;
  /** All it draws (fill and stroke), as a band box; null for none. */
  readonly box: { x0: number; y0: number; x1: number; y1: number } | null;
  /** A ground with a stroke (another colour) round it. */
  readonly stroked: boolean;
  /** Something this model does not draw (a path): what lies over it is never taken to be on the plate alone. */
  readonly unknown: boolean;
}

export const inRound = (lx: number, ly: number, w: number, h: number, r: number, inset = 0): boolean => {
  const x0 = inset;
  const y0 = inset;
  const x1 = w - inset;
  const y1 = h - inset;
  if (lx < x0 || lx > x1 || ly < y0 || ly > y1) return false;
  const rr = Math.max(0, Math.min(r - inset, (x1 - x0) / 2, (y1 - y0) / 2));
  const dx = Math.max(x0 + rr - lx, lx - (x1 - rr), 0);
  const dy = Math.max(y0 + rr - ly, ly - (y1 - rr), 0);
  return dx * dx + dy * dy <= rr * rr + 1e-9;
};

/** A native plate: the band's box (w x h) at `at`, posed (translate, scale, a fold back about its origin), in its look. */
export function plateLayer(
  name: string,
  pose: ReviewedPose,
  box: { width: number; height: number; px: number },
  at: { x: number; y: number },
  look: LookName,
  from: number,
  clips: readonly (string | undefined)[],
  opacity = 1,
): Layer {
  const { look: l, alpha } = LOOKS[look];
  const w = box.width;
  const h = box.height;
  const sx = (pose.s ?? 1) * (pose.sx ?? 1);
  const sy = (pose.s ?? 1) * (pose.sy ?? 1);
  const [ox = '50%', oy = '50%'] = (pose.org ?? '50% 50%').split(/\s+/u);
  const o = (v: string, size: number) => (v.endsWith('%') ? (parseFloat(v) / 100) * size : parseFloat(v));
  const cx = o(ox, w);
  const cy = o(oy, h);
  const tx = at.x + (pose.x ?? 0) * box.px + ((pose.xp ?? 0) / 100) * w;
  const ty = at.y + (pose.y ?? 0) * box.px + ((pose.yp ?? 0) / 100) * h;
  const own = { x: 0, y: 0, width: w, height: h };
  const cut = clips.map((c) => clipOf(c, own, box.px));
  // The fold (rx: perspective(1200px) rotateX), applied first: back from its picture, row by row.
  const a = ((pose.rx ?? 0) * Math.PI) / 180;
  const d = 1200;
  const unfold = (X: number, Y: number): readonly [number, number] => {
    if (!pose.rx) return [X, Y];
    const den = Math.cos(a) + (Y * Math.sin(a)) / d;
    if (den <= 1e-9) return [Number.NaN, Number.NaN];
    const y = Y / den;
    return [X * (1 - (y * Math.sin(a)) / d), y];
  };
  const local = (x: number, y: number) => {
    const [X, Y] = unfold((x - tx - cx) / sx, (y - ty - cy) / sy);
    return [X + cx, Y + cy] as const;
  };
  const colourAt = (lx: number, ly: number): Vec | null => {
    if (!inRound(lx, ly, w, h, l.radius)) return null;
    if (!inRound(lx, ly, w, h, l.radius, l.border)) return BORDER;
    return l.flat ? ink(from) : pattern(lx, ly);
  };
  const op = (pose.op ?? 1) * opacity;
  return {
    name,
    ground: true,
    op: op * alpha,
    from,
    colour: (x, y) => {
      const [lx, ly] = local(x, y);
      return cut.every((c) => c(lx, ly)) ? colourAt(lx, ly) : null;
    },
    hides: (x, y) => {
      if (op < 1 || !l.solid) return false;
      const [lx, ly] = local(x, y);
      return inRound(lx, ly, w, h, l.radius, l.border) && (cut[0] ?? (() => true))(lx, ly);
    },
    cuttable: /^(?:|inset\([^)]*\))$/u.test((clips[0] ?? '').trim()),
    box: null,
    stroked: false,
    unknown: false,
    drawn: (x, y) => {
      const [lx, ly] = local(x, y);
      return colourAt(lx, ly) !== null && cut.every((c) => c(lx, ly));
    },
  };
}

/**
 * A node: a rect (its rounded corners kept), or another shape as its box (the same in both pictures compared). A stroke
 * is drawn over its edge at its width in band px (non-scaling), half inside and half out, in another colour.
 */
export function nodeLayer(
  node: LtNode29,
  p: LtNodePaint29,
  kept: boolean,
  clip: string | undefined,
): Layer | null {
  const op = Math.max(0, p.opacity ?? 1);
  const isGround = node.fill === 'ground' || node.fill === 'fromGround';
  const from = p.fromInk ?? (node.fill === 'fromGround' ? 1 : 0);
  const colour = isGround ? ink(from) : OTHER;
  let r: LtRect29;
  let rx = 0;
  let shape: Inside | null = null;
  if (node.kind === 'path')
    return {
      name: node.id,
      ground: false,
      op,
      from,
      colour: () => null,
      hides: () => false,
      drawn: () => false,
      cuttable: false,
      box: null,
      stroked: false,
      unknown: true,
    };
  if (node.kind === 'polygon') {
    const v = [...(p.points ?? '').matchAll(/-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gu)].map((m) =>
      Number(m[0]),
    );
    const pts = Array.from(
      { length: Math.floor(v.length / 2) },
      (_, i) => [v[2 * i] ?? 0, v[2 * i + 1] ?? 0] as const,
    );
    if (pts.length < 3) return null;
    const xs = pts.map(([a]) => a);
    const ys = pts.map(([, b]) => b);
    const sw = node.stroke === undefined ? 0 : (node.strokeWidth ?? 1) / 2;
    r = {
      x: Math.min(...xs) - sw,
      y: Math.min(...ys) - sw,
      width: Math.max(...xs) - Math.min(...xs) + 2 * sw,
      height: Math.max(...ys) - Math.min(...ys) + 2 * sw,
    };
    // A stroke alone (no fill): its outline, sw either side of the edges.
    const outline = node.fill === undefined;
    const near = (x: number, y: number) =>
      pts.some(([ax, ay], i) => {
        const [bx, by] = pts[(i + 1) % pts.length] ?? [ax, ay];
        const dx = bx - ax;
        const dy = by - ay;
        const t = Math.max(
          0,
          Math.min(1, ((x - ax) * dx + (y - ay) * dy) / Math.max(1e-9, dx * dx + dy * dy)),
        );
        return Math.hypot(x - ax - t * dx, y - ay - t * dy) <= sw;
      });
    shape = (x, y) => {
      if (outline) return near(x, y);
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
        const [xi = 0, yi = 0] = pts[i] ?? [];
        const [xj = 0, yj = 0] = pts[j] ?? [];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
  } else if (node.kind === 'rect') {
    r = { x: p.x ?? 0, y: p.y ?? 0, width: p.width ?? 0, height: p.height ?? 0 };
    rx = Math.max(0, p.rx ?? 0);
  } else if (node.kind === 'ellipse') {
    r = {
      x: (p.cx ?? 0) - (p.rx ?? 0),
      y: (p.cy ?? 0) - (p.ry ?? 0),
      width: 2 * (p.rx ?? 0),
      height: 2 * (p.ry ?? 0),
    };
  } else if (node.kind === 'dot') {
    r = {
      x: (p.cx ?? 0) - (p.r ?? 0),
      y: (p.cy ?? 0) - (p.r ?? 0),
      width: 2 * (p.r ?? 0),
      height: 2 * (p.r ?? 0),
    };
  } else {
    const sw = (node.strokeWidth ?? 1) / 2;
    const x0 = Math.min(p.x1 ?? 0, p.x2 ?? 0) - sw;
    const y0 = Math.min(p.y1 ?? 0, p.y2 ?? 0) - sw;
    r = {
      x: x0,
      y: y0,
      width: Math.abs((p.x2 ?? 0) - (p.x1 ?? 0)) + 2 * sw,
      height: Math.abs((p.y2 ?? 0) - (p.y1 ?? 0)) + 2 * sw,
    };
  }
  if (!(r.width > 0 && r.height > 0)) return null;
  const back = backOf(p.transform, p.origin, r);
  const cut = clipOf(clip ?? p.clipPath, r);
  const ownCut = clipOf(p.clipPath, r);
  const within = (x: number, y: number) => {
    const [lx, ly] = back(x, y);
    return shape ? shape(lx, ly) : inRound(lx - r.x, ly - r.y, r.width, r.height, rx);
  };
  // Half a rect's stroke, in the node's own px along each side (a band px is this many of them). Other shapes are
  // drawn as their box, their stroke in it.
  const sw = node.stroke === undefined || node.kind !== 'rect' ? 0 : Math.max(0, node.strokeWidth ?? 1) / 2;
  const [ax, ay] = back(0, 0);
  const [bx, by] = back(1, 1);
  const hx = sw * Math.abs(bx - ax);
  const hy = sw * Math.abs(by - ay);
  const box = (lx: number, ly: number, grow: number, gx: number, gy: number) =>
    inRound(lx - r.x + gx, ly - r.y + gy, r.width + 2 * gx, r.height + 2 * gy, Math.max(0, rx + grow));
  const onStroke = (x: number, y: number) => {
    if (sw <= 0) return false;
    const [lx, ly] = back(x, y);
    return box(lx, ly, Math.min(hx, hy), hx, hy) && !box(lx, ly, -Math.min(hx, hy), -hx, -hy);
  };
  // Inside its stroke and clear of its corners (where a cut may reach).
  const inner = (x: number, y: number) => {
    const [lx, ly] = back(x, y);
    const u = lx - r.x;
    const v = ly - r.y;
    const cx = Math.max(rx, hx);
    const cy = Math.max(rx, hy);
    const across = (lo: number, hi: number, w: number, at: number) => at >= lo && at <= w - hi;
    return (
      (across(cx, cx, r.width, u) && across(hy, hy, r.height, v)) ||
      (across(hx, hx, r.width, u) && across(cy, cy, r.height, v))
    );
  };
  // Its band box: the local box forward (back is a translate and a scale), its stroke out past it.
  const kx = bx - ax;
  const ky = by - ay;
  const fx = (lx: number) => (lx - ax) / kx;
  const fy = (ly: number) => (ly - ay) / ky;
  const ex = sw;
  const bandBox = {
    x0: Math.min(fx(r.x), fx(r.x + r.width)) - ex,
    y0: Math.min(fy(r.y), fy(r.y + r.height)) - ex,
    x1: Math.max(fx(r.x), fx(r.x + r.width)) + ex,
    y1: Math.max(fy(r.y), fy(r.y + r.height)) + ex,
  };
  // A rect of ground, or a polygon of it with no stroke, is cut by the pass; either at full opacity hides what is
  // under it.
  const ground =
    isGround && !kept && (node.kind === 'rect' || (node.kind === 'polygon' && node.stroke === undefined));
  const hider = isGround && !kept && (node.kind === 'rect' || node.kind === 'polygon');
  return {
    name: node.id,
    ground: isGround && !kept,
    op,
    from,
    colour: (x, y) => {
      const [lx, ly] = back(x, y);
      if (!cut(lx, ly)) return null;
      if (onStroke(x, y)) return BORDER;
      return within(x, y) ? colour : null;
    },
    // Where its own clip (none, or an inset: an item's wipe) keeps it.
    hides: (x, y) => {
      if (!hider || op < 1 || !/^(?:|inset\([^)]*\))$/u.test((p.clipPath ?? '').trim()) || !within(x, y))
        return false;
      const [lx, ly] = back(x, y);
      return ownCut(lx, ly);
    },
    // None of its own, or an inset (an item's wipe): a cut stays in what that keeps.
    cuttable: ground && /^(?:|inset\([^)]*\))$/u.test((p.clipPath ?? '').trim()),
    // Its ground: inside its stroke (clear of its corners).
    drawn: (x, y) => {
      if (!within(x, y) || onStroke(x, y) || (sw > 0 && !inner(x, y))) return false;
      const [lx, ly] = back(x, y);
      return cut(lx, ly);
    },
    box: bandBox,
    stroked: sw > 0,
    unknown: false,
  };
}

export const composite = (layers: readonly Layer[], x: number, y: number): Vec => {
  let c: number[] = [0, 0, 0, 0, 0];
  for (const l of layers) {
    const v = l.colour(x, y);
    if (!v) continue;
    const a = Math.min(1, l.op);
    c = c.map((ch, i) => ch * (1 - a) + a * (v[i] ?? 0));
  }
  return c as unknown as Vec;
};

export const STEP = 4;
export const REACH = 40;
/** Pixel centres (half a pixel in), as the browser samples: never on a box's whole-pixel edge. */
export function* cells(box: { width: number; height: number }): Generator<readonly [number, number]> {
  for (let y = -REACH + STEP / 2 + 0.5; y < box.height + REACH; y += STEP)
    for (let x = -REACH + STEP / 2 + 0.5; x < box.width + REACH; x += STEP) yield [x, y];
}

export const motionOf = (id: string): LtMotion29 => {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(id);
  return motion;
};
export const ctxFor = (movement: 'bold' | 'calm', reduced = false): LtMotionContext29 => ({
  box: sampleLtBox29(),
  movement,
  reduced,
  from: sampleLtFromBox29(),
});
export const SAMPLES = 10;
export const lengthOf = (m: LtMotion29, phase: LtMotionPhase29) =>
  phase === 'in' ? m.inMs : phase === 'out' ? m.outMs : phase === 'takeover' ? m.takeoverMs : 4000;
export const times = (m: LtMotion29, phase: LtMotionPhase29) =>
  Array.from({ length: SAMPLES + 1 }, (_, k) => Math.round((k * lengthOf(m, phase)) / SAMPLES));

/** What the view draws for one frame in one look: with this pass or without (`once`). */
export interface Drawn {
  readonly layers: readonly Layer[];
  /** The incoming band's grounds alone (in a takeover, the outgoing plate is the first layer of `layers`). */
  readonly own: readonly Layer[];
}
export function drawFrame(
  motion: LtMotion29,
  phase: LtMotionPhase29,
  f: LtMotionFrame29,
  paints: ReadonlyMap<string, LtNodePaint29>,
  ctx: LtMotionContext29,
  look: LookName,
  once: boolean,
): Drawn {
  const landed = reviewedLowerThird(motion.id)?.pose(1);
  const plate = f.native?.panel ?? landed?.panel ?? {};
  const scene = motion.scene(ctx);
  const kept = ltGroundKept29(motion.id);
  const plateInk = phase === 'takeover' ? (f.nativeFromInk?.panel ?? 0) : 0;
  const pass = once
    ? ltGroundOnce29({
        box: ctx.box,
        scene,
        paint: (id) => paints.get(id),
        plate: { pose: reviewedPose(plate), ink: plateInk },
        look: LOOKS[look].look,
        kept,
        oneInk: phase !== 'takeover',
      })
    : null;
  const own: Layer[] = [
    plateLayer('native panel', plate, ctx.box, { x: 0, y: 0 }, look, plateInk, [plate.cl, pass?.plate]),
  ];
  for (const node of scene) {
    const p = paints.get(node.id) ?? node.rest;
    // Outside a takeover every ground is this look's own (the outgoing ink is this look's too).
    const layer = nodeLayer(
      node,
      phase === 'takeover' ? p : { ...p, fromInk: 0 },
      kept(node.id),
      pass?.nodes.get(node.id),
    );
    if (layer) own.push(layer);
  }
  if (phase !== 'takeover' || !ctx.from) return { layers: own, own };
  // The outgoing band's plate (its landed pose, an outline look), under the incoming one.
  const fromCut = once ? ltFromPlateCut29(pass?.covers ?? [], ctx.from, reviewedPose({})) : undefined;
  const out = plateLayer(
    'outgoing plate',
    {},
    ctx.from,
    { x: ctx.from.x ?? 0, y: ctx.from.y ?? 0 },
    'outline',
    1,
    [fromCut],
  );
  return { layers: [out, ...own], own };
}

/** Each sample of a phase with the node paints the view has so far (rest, then each frame's fields). */
export function* framesOf(motion: LtMotion29, phase: LtMotionPhase29, ctx: LtMotionContext29) {
  const scene = motion.scene(ctx);
  const paints = new Map<string, Record<string, unknown>>(scene.map((n) => [n.id, { ...n.rest }]));
  for (const ms of times(motion, phase)) {
    const f = motion.frame(phase, ms, ctx);
    for (const n of f.nodes ?? []) {
      const p = paints.get(n.id) ?? {};
      for (const [k, v] of Object.entries(n)) if (v !== undefined) p[k] = v;
      paints.set(n.id, p);
    }
    yield { ms, f, paints: paints as ReadonlyMap<string, LtNodePaint29> };
  }
}

export const VISIBLE = 0.02;
/** Deep inside: the point and the four at ±d all in it (along an edge is a seam). */
export const deep = (inside: Inside, x: number, y: number, d: number) =>
  inside(x, y) &&
  inside(x - d, y - d) &&
  inside(x + d, y - d) &&
  inside(x - d, y + d) &&
  inside(x + d, y + d);

/**
 * Band px² where a ground is laid twice and could be once: a visible ground drawn under one that hides it there, or a
 * part-way ground on the whole flat plate in its ink (with only that ink between) still drawn. Seams of `seam` px.
 */
export function laidTwice(
  layers: readonly Layer[],
  look: LookName,
  box: LtBox29,
  seam: number,
): { area: number; at: string } {
  const grounds = layers.filter((l) => l.ground && l.op > VISIBLE);
  let area = 0;
  let at = '';
  const plate = grounds.find((l) => l.name === 'native panel');
  for (const [x, y] of cells(box)) {
    let top = -1;
    grounds.forEach((l, i) => {
      if (deep(l.hides, x, y, seam)) top = i;
    });
    const under = top < 0 ? [] : grounds.slice(0, top).filter((l) => l.cuttable && deep(l.drawn, x, y, seam));
    const given: Layer[] = [];
    if (plate && LOOKS[look].look.flat && plate.op >= 1 && deep(plate.hides, x, y, seam)) {
      // A part-way ground in the plate's ink on it, with nothing under it here but ground in that ink (not near its
      // stroke) and nothing else near: the plate alone draws what it drew.
      const tenths = (n: number) => Math.round(n * 1000);
      const same = (l: Layer) => l.ground && tenths(l.from) === tenths(plate.from);
      const far = (l: Layer) =>
        l.box !== null &&
        (x < l.box.x0 - seam || x > l.box.x1 + seam || y < l.box.y0 - seam || y > l.box.y1 + seam);
      let clear = true;
      for (const l of layers.slice(layers.indexOf(plate) + 1)) {
        if (!clear) break;
        if (same(l) && l.op > VISIBLE && l.op < 1 && l.cuttable && deep(l.drawn, x, y, seam)) given.push(l);
        if (l.op <= 0.001) continue;
        if (l.unknown) clear = false;
        else if (same(l) && (!l.stroked || deep(l.drawn, x, y, seam) || far(l))) continue;
        else if (!far(l)) clear = false;
      }
    }
    if (under.length === 0 && given.length === 0) continue;
    area += STEP * STEP;
    at ||= `${String(x)},${String(y)}: ${[...under, ...given].map((l) => l.name).join(', ')} under/on ${grounds[top]?.name ?? 'the plate'}`;
  }
  return { area, at };
}

export const PHASES = ['in', 'out', 'takeover'] as const;
export const IDS = ltMotionIds29();
export const SEAM = LT_HANDOVER_OVERLAP_PX_29 + STEP;

/** Where a phase's frames draw a different picture with the pass than without, in these looks (cells, per frame). */
export function changedBy(
  id: string,
  ctx: LtMotionContext29,
  phases: readonly LtMotionPhase29[],
  looks: readonly LookName[],
): string[] {
  const motion = motionOf(id);
  const differ: string[] = [];
  for (const phase of phases) {
    if (!motion.owns.includes(phase)) continue;
    for (const { ms, f, paints } of framesOf(motion, phase, ctx))
      for (const look of looks) {
        const now = drawFrame(motion, phase, f, paints, ctx, look, true).layers;
        const before = drawFrame(motion, phase, f, paints, ctx, look, false).layers;
        let n = 0;
        for (const [x, y] of cells(ctx.box)) {
          const a = composite(now, x, y);
          const b = composite(before, x, y);
          if (a.some((v, i) => Math.abs(v - (b[i] ?? 0)) > 1e-9)) n += 1;
        }
        if (n > 0) differ.push(`${phase} ${String(ms)} ms ${look}: ${String(n)} cells`);
      }
  }
  return differ;
}

/** Where a phase's frames, drawn as the view draws them (`once` for a phase: the pass on), lay a ground twice that could be once. */
export function twiceIn(
  id: string,
  ctx: LtMotionContext29,
  phases: readonly LtMotionPhase29[],
  once: (phase: LtMotionPhase29) => boolean,
): string[] {
  const motion = motionOf(id);
  const twice: string[] = [];
  for (const phase of phases) {
    if (!motion.owns.includes(phase)) continue;
    for (const { ms, f, paints } of framesOf(motion, phase, ctx))
      for (const look of ['square', 'outline'] as const) {
        const { layers } = drawFrame(motion, phase, f, paints, ctx, look, once(phase));
        const t = laidTwice(layers, look, ctx.box, SEAM);
        if (t.area > 0) twice.push(`${phase} ${String(ms)} ms ${look}: ${String(t.area)} px² (${t.at})`);
      }
  }
  return twice;
}
