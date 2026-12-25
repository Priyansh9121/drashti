/**
 * A reading ground laid once, as the view draws a frame (sweep A108, the lead's (B) and the owner's (A)). The native
 * plate, an item's ground-ink overlay parts and, in a takeover, the outgoing band's plate are one reading ground. Where
 * two of them lie on each other a translucent look's ground reads darker: laid twice. The view cuts them so each place
 * is grounded once:
 * - U: a ground part (a rect, or a polygon with no stroke), or the plate, under a whole ground (a rectangle at full
 *   opacity, its corners left out, or a convex polygon, row by row) is cut away there: it was hidden there already.
 * - L: a ground part on the whole plate, in the plate's own ink, gives way to it inside the plate's flat interior
 *   (inside its border, clear of its corners), away from anything under the part that is not ground in that same ink
 *   (its box kept): the plate there is exactly the colour the part laid over it. A folded plate (card-lift's out,
 *   perspective and rotateX) is read through its fold: it covers as the rows of its folded picture, and its cut is
 *   unfolded back onto it.
 * A part's stroke (another colour, half of it inside its edge) is never cut: a cut stays inside it, and its clip's
 * frame reaches out past the part's box to keep the stroke's outer half.
 * So an opaque look draws exactly what it drew. A cut stops LT_HANDOVER_OVERLAP_PX_29 short of the ground that stays,
 * which so reaches in under it and leaves no antialiased seam. Grounds that are both part-way faded (a crossfade) are
 * left as they are: no cut draws them once without changing an opaque look. So is a plate whose look is not one flat
 * fill (glass's light, a cut ribbon or slant, a moving background, a light or ornament drawn on it).
 *
 * Only the view knows the plate's look and pose, so this is the view's pass, never an item's frame: every item's
 * frames are exactly as before. Calm, Reduced and Standard draw as before (ltGroundOnceOn29), but for the items the
 * owner chose to ground once at rest (LT_REST_ONCE_29). The panel decorations stay as built (the owner, 16 Dec 11:27).
 */
import type { Movement } from '../../../controls/looks';
import type { LtBox29, LtMotionPhase29, LtNode29, LtNodePaint29, LtRect29 } from '../kit/contract';
import { LT_HANDOVER_OVERLAP_PX_29, ltDisjoint29, ltGroundCut29 } from './ground-handover';

// ---------------------------------------------------------------- what is drawn this way

/** The panel decorations, as built (the owner's call): ground-ink parts an item lays on its plate on purpose. */
const KEPT_29: Readonly<Record<string, RegExp>> = {
  'hairline-type': /^p1-\d+$/u,
  'letter-drop': /^p1-\d+$/u,
  'tab-stack': /^p1$/u,
  'ribbon-wave': /^p2$/u,
};
/** Whether an item's node is one of its panel decorations: never cut, and never cutting anything. */
export const ltGroundKept29 =
  (id: string) =>
  (node: string): boolean =>
    KEPT_29[id]?.test(node) === true;

/**
 * Items whose ground is laid once in every phase and movement: at rest, and in Calm and Reduced too (the owner's (A),
 * his yes on 16 Dec 11:27; the lead's ruling at 14:33: at rest and in their Calm/Reduced in/out). They are the sweep's
 * items whose rest lays a ground twice, but for hairline-type, letter-drop, tab-stack and ribbon-wave: what lies twice
 * at their rest is their panel decorations, which he kept as built (KEPT_29).
 */
export const LT_REST_ONCE_29: ReadonlySet<string> = new Set<string>([
  'glint-edge',
  'glint-twice',
  'type-both',
  'word-cascade-fade',
  'word-cascade-settle',
  'split-stagger',
  'sidebar-push',
  'plate-drop',
  'plate-slant',
  'swap-cross',
  'ribbon-gl',
]);

/** Whether the view lays this item's grounds once in this phase: Bold's in, out and takeover, and the (A) items. */
export function ltGroundOnceOn29(
  id: string,
  phase: LtMotionPhase29,
  movement: Movement,
  reduced: boolean,
): boolean {
  if (LT_REST_ONCE_29.has(id)) return true;
  return movement === 'bold' && !reduced && phase !== 'still';
}

// ---------------------------------------------------------------- the plate's look

/** The plate as its look draws it, where a cut needs to know it. */
export interface LtPlateLook29 {
  /** One opaque fill in the ground's own colour (at full opacity it hides what lies under it), no cut shape. */
  readonly solid: boolean;
  /** Its corners' radius (band px; a pill's is half its height). */
  readonly radius: number;
  /** Its border's width (band px; its colour is not the ground's). */
  readonly border: number;
  /** Nothing drawn on it under the overlay (a moving background, a light, an ornament): one flat colour inside. */
  readonly flat: boolean;
}
/** No plate of its own (a look drawn line by line, or words alone): it neither grounds nor is cut. */
export const LT_NO_PLATE_29: LtPlateLook29 = { solid: false, radius: 0, border: 0, flat: false };

const pxOf = (value: unknown): number => {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return 0;
  return Math.max(0, ...[...value.matchAll(/(-?[\d.]+)px/gu)].map((m) => Number(m[1] ?? 0)));
};

/**
 * A look's plate: `shape` is its panel's CSS as the view draws it (lower-third-styles.ts styleDrawing().shape, a sweep's
 * background made transparent), `fill` where its colour goes, `ground` the overlay's ground ink (lookFill29) and
 * `drawnOn` whether anything is drawn on the plate under the overlay (a moving background's pieces, a light, a live or
 * vector ornament).
 */
export function ltPlateLook29(
  fill: 'band' | 'lines' | 'none',
  shape: Readonly<Record<string, unknown>>,
  ground: string,
  drawnOn: boolean,
): LtPlateLook29 {
  if (fill !== 'band') return LT_NO_PLATE_29;
  const cut = typeof shape['clipPath'] === 'string' && shape['clipPath'] !== '';
  const solid = shape['background'] === ground && !cut;
  return {
    solid,
    radius: pxOf(shape['borderRadius']),
    border: pxOf(shape['border']),
    flat: solid && !drawnOn,
  };
}

// ---------------------------------------------------------------- geometry (translate and scale only)

/** p' = (sx x + tx, sy y + ty). A turn or a skew has none. */
interface Axis {
  readonly sx: number;
  readonly sy: number;
  readonly tx: number;
  readonly ty: number;
}
const IDENTITY: Axis = { sx: 1, sy: 1, tx: 0, ty: 0 };
/** a, then b. */
const then = (a: Axis, b: Axis): Axis => ({
  sx: a.sx * b.sx,
  sy: a.sy * b.sy,
  tx: a.tx * b.sx + b.tx,
  ty: a.ty * b.sy + b.ty,
});
const moveBy = (tx: number, ty: number): Axis => ({ ...IDENTITY, tx, ty });
const mapRect = (m: Axis, r: LtRect29): LtRect29 => {
  const x0 = m.sx * r.x + m.tx;
  const x1 = m.sx * (r.x + r.width) + m.tx;
  const y0 = m.sy * r.y + m.ty;
  const y1 = m.sy * (r.y + r.height) + m.ty;
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) };
};
const invert = (m: Axis): Axis | null =>
  Math.abs(m.sx) < 1e-9 || Math.abs(m.sy) < 1e-9
    ? null
    : { sx: 1 / m.sx, sy: 1 / m.sy, tx: -m.tx / m.sx, ty: -m.ty / m.sy };
const meets = (a: LtRect29, b: LtRect29): boolean =>
  Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) &&
  Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);

/** Top-level CSS functions: name and comma-separated arguments (nested calc() kept whole), or null if not only those. */
function functionsOf(text: string): { name: string; args: string[] }[] | null {
  const out: { name: string; args: string[] }[] = [];
  let k = 0;
  while (k < text.length) {
    while (k < text.length && /\s/u.test(text.charAt(k))) k += 1;
    if (k >= text.length) break;
    const head = /^([a-zA-Z]+)\(/u.exec(text.slice(k));
    if (!head) return null;
    const name = head[1] ?? '';
    k += head[0].length;
    const args: string[] = [];
    let depth = 0;
    let arg = '';
    for (; k < text.length; k += 1) {
      const c = text.charAt(k);
      if (c === ')' && depth === 0) break;
      if (c === '(') depth += 1;
      if (c === ')') depth -= 1;
      if (c === ',' && depth === 0) {
        args.push(arg.trim());
        arg = '';
      } else arg += c;
    }
    if (k >= text.length) return null;
    k += 1;
    args.push(arg.trim());
    out.push({ name, args });
  }
  return out;
}

const NUMBER = '-?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?';
const PIXEL = new RegExp(`^calc\\(var\\(--lt29-pixel(?:,\\s*1px)?\\)\\s*\\*\\s*(${NUMBER})\\)$`, 'u');
const PERCENT = new RegExp(`^(${NUMBER})%$`, 'u');
const PX = new RegExp(`^(${NUMBER})(?:px)?$`, 'u');

/** A length along a side of `size`: px, %, a bare number, or the stage's pixel (calc(var(--lt29-pixel, 1px) * n)). */
function lengthOf(text: string | undefined, size: number, px: number): number | null {
  if (text === undefined) return null;
  const pixel = PIXEL.exec(text);
  if (pixel) return Number(pixel[1]) * px;
  const percent = PERCENT.exec(text);
  if (percent) return (Number(percent[1]) / 100) * size;
  const plain = PX.exec(text);
  return plain ? Number(plain[1]) : null;
}

/** A transform-origin over `box`: its point, or null where this cannot read it. */
function originOf(origin: string, box: LtRect29, px: number): readonly [number, number] | null {
  const words = origin.trim().split(/\s+/u).filter(Boolean);
  const [a = 'center', b = 'center'] =
    words.length === 1 && (words[0] === 'top' || words[0] === 'bottom') ? ['center', words[0]] : words;
  const along = (w: string, size: number): number | null =>
    w === 'center'
      ? size / 2
      : w === 'left' || w === 'top'
        ? 0
        : w === 'right' || w === 'bottom'
          ? size
          : lengthOf(w, size, px);
  const x = along(a, box.width);
  const y = along(b, box.height);
  return x === null || y === null ? null : [box.x + x, box.y + y];
}

/** A CSS transform (translate and scale only) about `origin` over `box`, or null for anything else. */
function axisOf(transform: string, origin: string, box: LtRect29, px: number): Axis | null {
  const text = transform.trim();
  if (text === '' || text === 'none') return IDENTITY;
  const fns = functionsOf(text);
  const at = originOf(origin, box, px);
  if (!fns || !at) return null;
  return axisBy(fns, at, box, px);
}

/** Translate and scale functions about the point `at`, or null for anything else. */
function axisBy(
  fns: readonly { name: string; args: string[] }[],
  at: readonly [number, number],
  box: LtRect29,
  px: number,
): Axis | null {
  let m = IDENTITY;
  for (const { name, args } of fns) {
    const len = (i: number, size: number) => lengthOf(args[i], size, px);
    const num = (i: number): number | null => {
      const v = args[i] === undefined ? Number.NaN : Number(args[i]);
      return Number.isFinite(v) ? v : null;
    };
    let f: Axis | null = null;
    if (name === 'translate') {
      const x = len(0, box.width);
      const y = args.length > 1 ? len(1, box.height) : 0;
      if (x !== null && y !== null) f = moveBy(x, y);
    } else if (name === 'translateX' || name === 'translateY') {
      const v = len(0, name === 'translateX' ? box.width : box.height);
      if (v !== null) f = name === 'translateX' ? moveBy(v, 0) : moveBy(0, v);
    } else if (name === 'scale') {
      const sx = num(0);
      const sy = args.length > 1 ? num(1) : sx;
      if (sx !== null && sy !== null) f = { ...IDENTITY, sx, sy };
    } else if (name === 'scaleX' || name === 'scaleY') {
      const s = num(0);
      if (s !== null) f = name === 'scaleX' ? { ...IDENTITY, sx: s } : { ...IDENTITY, sy: s };
    }
    if (!f) return null;
    // A list applies right to left to a point: each function read goes on before those read already.
    m = then(f, m);
  }
  const [ox, oy] = at;
  return then(then(moveBy(-ox, -oy), m), moveBy(ox, oy));
}

/**
 * A fold back about a horizontal hinge (the reviewed pose's rx: `perspective(d) rotateX(a)`, last in its list, so
 * applied first): a point (x, y) from the origin goes to (x, y cos a) / w, w = 1 - y sin a / d. Rows stay rows.
 */
interface Fold {
  readonly ox: number;
  readonly oy: number;
  readonly cos: number;
  readonly sin: number;
  readonly d: number;
}

/** A plate's transform: its translate and scale, and the fold it may end with; null for anything else. */
function shapeOf(
  transform: string,
  origin: string,
  box: LtRect29,
  px: number,
): { readonly axis: Axis; readonly fold: Fold | null } | null {
  const text = transform.trim();
  if (text === '' || text === 'none') return { axis: IDENTITY, fold: null };
  const fns = functionsOf(text);
  const at = originOf(origin, box, px);
  if (!fns || !at) return null;
  const [p, r] = fns.slice(-2);
  let fold: Fold | null = null;
  let flat = fns;
  if (p?.name === 'perspective' && r?.name === 'rotateX' && p.args.length === 1 && r.args.length === 1) {
    const d = lengthOf(p.args[0], 0, px);
    const deg = /^(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)deg$/u.exec(r.args[0] ?? '');
    if (d === null || !(d > 0) || !deg) return null;
    const a = (Number(deg[1]) * Math.PI) / 180;
    fold = { ox: at[0], oy: at[1], cos: Math.cos(a), sin: Math.sin(a), d };
    flat = fns.slice(0, -2);
  }
  const axis = axisBy(flat, at, box, px);
  return axis ? { axis, fold } : null;
}

const EDGE_ON = 1e-6;
/** The rectangle `r` lies on as folded: the largest upright one inside its picture (a trapezoid); null if edge-on. */
function foldRect(f: Fold, r: LtRect29): LtRect29 | null {
  if (f.cos <= EDGE_ON) return null;
  const ya = r.y - f.oy;
  const yb = r.y + r.height - f.oy;
  const wa = 1 - (ya * f.sin) / f.d;
  const wb = 1 - (yb * f.sin) / f.d;
  if (wa <= EDGE_ON || wb <= EDGE_ON) return null;
  const xa = r.x - f.ox;
  const xb = r.x + r.width - f.ox;
  const x0 = f.ox + Math.max(xa / wa, xa / wb);
  const x1 = f.ox + Math.min(xb / wa, xb / wb);
  const y0 = f.oy + (ya * f.cos) / wa;
  const y1 = f.oy + (yb * f.cos) / wb;
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
}
type Pt = readonly [number, number];
/** A rectangle's corners as folded (a trapezoid), or null where any of it is edge-on or behind. */
function foldQuad(f: Fold, r: LtRect29): Pt[] | null {
  if (f.cos <= EDGE_ON) return null;
  const at = (x: number, y: number): Pt | null => {
    const Y = y - f.oy;
    const w = 1 - (Y * f.sin) / f.d;
    return w > EDGE_ON ? [f.ox + (x - f.ox) / w, f.oy + (Y * f.cos) / w] : null;
  };
  const quad = [
    at(r.x, r.y),
    at(r.x + r.width, r.y),
    at(r.x + r.width, r.y + r.height),
    at(r.x, r.y + r.height),
  ];
  return quad.every((q): q is Pt => q !== null) ? quad : null;
}

/** A strip's height (band px), and the most strips one polygon is laid in. */
const STRIP_PX = 2;
const STRIPS_MAX = 96;
const turnOf = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
/**
 * Upright rectangles inside a convex polygon, row by row: the widest one inside it over each strip of rows, so they
 * follow a slanted edge in steps of a strip. Neighbouring strips overlap by `seam`: the cuts under them, each stopped
 * `seam` short of its edges, still meet. [] for a polygon that is not convex.
 */
function stripsOf(points: readonly Pt[], seam: number): LtRect29[] {
  const n = points.length;
  if (n < 3) return [];
  const turns = points.map((o, i) => turnOf(o, points[(i + 1) % n] ?? o, points[(i + 2) % n] ?? o));
  const sign = turns.some((t) => t > 1e-9) ? 1 : -1;
  if (turns.some((t) => t * sign < -1e-9)) return [];
  const top = Math.min(...points.map((q) => q[1]));
  const bottom = Math.max(...points.map((q) => q[1]));
  if (!(bottom - top > 1e-6)) return [];
  // The polygon's row at y: where its edges cross it.
  const across = (y: number): readonly [number, number] | null => {
    let lo = Infinity;
    let hi = -Infinity;
    points.forEach((a, i) => {
      const b = points[(i + 1) % n] ?? a;
      if (y < Math.min(a[1], b[1]) - 1e-9 || y > Math.max(a[1], b[1]) + 1e-9) return;
      const xs =
        Math.abs(b[1] - a[1]) < 1e-9 ? [a[0], b[0]] : [a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])];
      lo = Math.min(lo, ...xs);
      hi = Math.max(hi, ...xs);
    });
    return hi > lo ? [lo, hi] : null;
  };
  const count = Math.min(STRIPS_MAX, Math.max(1, Math.ceil((bottom - top) / STRIP_PX)));
  const h = (bottom - top) / count;
  const out: LtRect29[] = [];
  for (let k = 0; k < count; k += 1) {
    const ya = Math.max(top, top + k * h - (k > 0 ? seam : 0));
    const yb = Math.min(bottom, top + (k + 1) * h + (k < count - 1 ? seam : 0));
    const a = across(ya);
    const b = across(yb);
    if (!a || !b) continue;
    // Convex: its row's ends at the strip's edges bound it over all the rows between.
    const x0 = Math.max(a[0], b[0]);
    const x1 = Math.min(a[1], b[1]);
    if (x1 > x0) out.push({ x: x0, y: ya, width: x1 - x0, height: yb - ya });
  }
  return out;
}

/** Back: the largest upright rectangle of the plate whose fold lies inside `h`; null if none. */
function unfoldRect(f: Fold, h: LtRect29): LtRect29 | null {
  if (f.cos <= EDGE_ON) return null;
  const back = (Y: number) => {
    const den = f.cos + (Y * f.sin) / f.d;
    return den > EDGE_ON ? Y / den : null;
  };
  const ya = back(h.y - f.oy);
  const yb = back(h.y + h.height - f.oy);
  if (ya === null || yb === null) return null;
  const wa = 1 - (ya * f.sin) / f.d;
  const wb = 1 - (yb * f.sin) / f.d;
  if (wa <= EDGE_ON || wb <= EDGE_ON) return null;
  const Xa = h.x - f.ox;
  const Xb = h.x + h.width - f.ox;
  const x0 = f.ox + Math.max(Xa * wa, Xa * wb);
  const x1 = f.ox + Math.min(Xb * wa, Xb * wb);
  const y0 = f.oy + ya;
  const y1 = f.oy + yb;
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
}

/** A box clear of its rounded corners (and inset by `edge`): two rectangles whose union is that inside. */
function within(r: LtRect29, corner: number, edge: number): LtRect29[] {
  const e = Math.min(Math.max(0, edge), r.width / 2, r.height / 2);
  const c = Math.min(Math.max(corner, e), r.width / 2, r.height / 2);
  return [
    { x: r.x + c, y: r.y + e, width: r.width - 2 * c, height: r.height - 2 * e },
    { x: r.x + e, y: r.y + c, width: r.width - 2 * e, height: r.height - 2 * c },
  ].filter((p) => p.width > 1e-6 && p.height > 1e-6);
}

/**
 * What a node's own clip leaves of its box: the holes it cuts out of it (box px), [] for none; null for a clip this
 * does not read (only '', an inset, and ltGroundCut29's own: inset(50%) and its even-odd polygon of holes).
 */
function holesBy(clip: string, box: LtRect29, px: number): LtRect29[] | null {
  const text = clip.trim();
  if (text === '' || text === 'none') return [];
  if (text === 'inset(50%)') return [box];
  // An inset (an item's wipe): all of the box but the rectangle it keeps.
  if (text.startsWith('inset(')) {
    const kept = insetOf(text, box, px);
    return kept ? without([box], [kept]) : null;
  }
  const poly = /^polygon\(evenodd,([^)]*)\)$/u.exec(text);
  if (!poly) return null;
  const pts = (poly[1] ?? '').split(',').map((p) => p.trim());
  const frame = ['0% 0%', '100% 0%', '100% 100%', '0% 100%', '0% 0%'];
  if (pts.length < 5 || frame.some((f, i) => pts[i] !== f) || (pts.length - 5) % 6 !== 0) return null;
  const at = (p: string | undefined) => {
    const [a = '', b = ''] = (p ?? '').split(/\s+/u);
    const x = PERCENT.exec(a);
    const y = PERCENT.exec(b);
    return x && y
      ? [box.x + (Number(x[1]) / 100) * box.width, box.y + (Number(y[1]) / 100) * box.height]
      : null;
  };
  const holes: LtRect29[] = [];
  for (let k = 5; k < pts.length; k += 6) {
    const a = at(pts[k]);
    const c = at(pts[k + 2]);
    if (!a || !c || pts[k + 5] !== '0% 0%') return null;
    const [x0 = 0, y0 = 0] = a;
    const [x1 = 0, y1 = 0] = c;
    holes.push({
      x: Math.min(x0, x1),
      y: Math.min(y0, y1),
      width: Math.abs(x1 - x0),
      height: Math.abs(y1 - y0),
    });
  }
  return holes;
}

/** Rectangles with `holes` taken out of them: what is left, as rectangles. */
function without(rects: readonly LtRect29[], holes: readonly LtRect29[]): LtRect29[] {
  let out = [...rects];
  for (const h of holes) {
    const next: LtRect29[] = [];
    for (const r of out) {
      const x0 = Math.max(r.x, h.x);
      const y0 = Math.max(r.y, h.y);
      const x1 = Math.min(r.x + r.width, h.x + h.width);
      const y1 = Math.min(r.y + r.height, h.y + h.height);
      if (x1 <= x0 || y1 <= y0) {
        next.push(r);
        continue;
      }
      const piece = (x: number, y: number, w: number, hh: number) => {
        if (w > 1e-6 && hh > 1e-6) next.push({ x, y, width: w, height: hh });
      };
      piece(r.x, r.y, r.width, y0 - r.y);
      piece(r.x, y1, r.width, r.y + r.height - y1);
      piece(r.x, y0, x0 - r.x, y1 - y0);
      piece(x1, y0, r.x + r.width - x1, y1 - y0);
    }
    out = next;
  }
  return out;
}

/** The parts of `self` under `covers`, each `overlap` short of a cover's edges inside `self`. */
function holesIn(self: LtRect29, covers: readonly LtRect29[], overlap: number): LtRect29[] {
  const right = self.x + self.width;
  const bottom = self.y + self.height;
  const out: LtRect29[] = [];
  for (const c of covers) {
    const x0 = c.x > self.x ? c.x + overlap : self.x;
    const y0 = c.y > self.y ? c.y + overlap : self.y;
    const x1 = c.x + c.width < right ? c.x + c.width - overlap : right;
    const y1 = c.y + c.height < bottom ? c.y + c.height - overlap : bottom;
    if (x1 > x0 && y1 > y0) out.push({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
  }
  return out;
}

/** The words of a CSS value, split at spaces outside parentheses. */
function wordsOf(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let word = '';
  for (const c of text) {
    if (c === '(') depth += 1;
    if (c === ')') depth -= 1;
    if (depth === 0 && /\s/u.test(c)) {
      if (word !== '') out.push(word);
      word = '';
    } else word += c;
  }
  if (word !== '') out.push(word);
  return out;
}

/** A plate's own clip and what it keeps of its box: `ring`, a polygon's own points where it keeps all of the box. */
interface Kept29 {
  readonly rect: LtRect29;
  readonly ring: readonly string[] | null;
}

/**
 * A plate's own clip as the part of its box it keeps: all of it for none, an inset()'s rectangle, all of it for a
 * convex polygon round the whole box (corner-fill's landed plate); else null.
 */
function keptOf(clip: string, box: LtRect29, px: number): Kept29 | null {
  const text = clip.trim();
  if (text.startsWith('polygon(')) {
    const [fn, ...more] = functionsOf(text) ?? [];
    if (!fn || more.length > 0 || fn.name !== 'polygon') return null;
    const args = fn.args[0] === 'nonzero' ? fn.args.slice(1) : fn.args;
    const pts: (readonly [number, number])[] = [];
    for (const a of args) {
      const [u, v, ...rest] = wordsOf(a);
      const x = lengthOf(u, box.width, px);
      const y = lengthOf(v, box.height, px);
      if (x === null || y === null || rest.length > 0) return null;
      pts.push([box.x + x, box.y + y]);
    }
    if (pts.length < 3) return null;
    // Convex, and every corner of the box inside it or on its edge.
    const turn = (o: readonly [number, number], a: readonly [number, number], b: readonly [number, number]) =>
      (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const edges = pts.map((q, i) => [q, pts[(i + 1) % pts.length] ?? q] as const);
    const turns = edges.map(([a, b], i) => turn(a, b, pts[(i + 2) % pts.length] ?? b));
    const sign = turns.some((t) => t > 1e-9) ? 1 : -1;
    if (turns.some((t) => t * sign < -1e-9)) return null;
    const corners = [
      [box.x, box.y],
      [box.x + box.width, box.y],
      [box.x + box.width, box.y + box.height],
      [box.x, box.y + box.height],
    ] as const;
    const round = corners.every((c) => edges.every(([a, b]) => turn(a, b, c) * sign >= -1e-6));
    return round ? { rect: box, ring: args } : null;
  }
  const rect = insetOf(text, box, px);
  return rect ? { rect, ring: null } : null;
}

/** A plate's own clip as the part of its box it keeps: all of it for none, an inset()'s rectangle; else null. */
function insetOf(clip: string, box: LtRect29, px: number): LtRect29 | null {
  const text = clip.trim();
  if (text === '' || text === 'none') return box;
  const inset = /^inset\(([^)]*)\)$/u.exec(text);
  if (!inset) return null;
  const v = (inset[1] ?? '').trim().split(/\s+/u);
  if (v.length > 4) return null;
  const [t = '0', r = t, b = t, l = r] = v;
  const top = lengthOf(t, box.height, px);
  const right = lengthOf(r, box.width, px);
  const bottom = lengthOf(b, box.height, px);
  const left = lengthOf(l, box.width, px);
  if (top === null || right === null || bottom === null || left === null) return null;
  return {
    x: box.x + left,
    y: box.y + top,
    width: Math.max(0, box.width - left - right),
    height: Math.max(0, box.height - top - bottom),
  };
}
const meetOf = (a: LtRect29, b: LtRect29): LtRect29 | null => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const r = Math.min(a.x + a.width, b.x + b.width);
  const d = Math.min(a.y + a.height, b.y + b.height);
  return r > x && d > y ? { x, y, width: r - x, height: d - y } : null;
};

/**
 * The clip, on a box, that keeps what its own clip kept of it (`kept`) with `holes` taken out (box px): an even-odd
 * polygon in % of the box (round the own polygon's own points where it had one). `own` where nothing is taken out
 * (the clip it had); an empty inset where all of an inset is.
 */
function keptWithout(box: LtRect29, kept: Kept29, holes: readonly LtRect29[], own: string): string {
  const outer = kept.rect;
  const inside = holes.map((h) => meetOf(h, outer)).filter((h): h is LtRect29 => h !== null);
  if (inside.length === 0) return own;
  const parts = ltDisjoint29(inside);
  const [only] = parts;
  if (
    kept.ring === null &&
    parts.length === 1 &&
    only !== undefined &&
    only.x <= outer.x &&
    only.y <= outer.y &&
    only.x + only.width >= outer.x + outer.width &&
    only.y + only.height >= outer.y + outer.height
  )
    return 'inset(50%)';
  const pc = (v: number) => {
    const n = Math.min(100, Math.max(0, 100 * v));
    const text = n.toFixed(3).replace(/\.?0+$/u, '');
    return `${text === '-0' ? '0' : text}%`;
  };
  const fx = (x: number) => pc((x - box.x) / box.width);
  const fy = (y: number) => pc((y - box.y) / box.height);
  const [x0, y0, x1, y1] = [fx(outer.x), fy(outer.y), fx(outer.x + outer.width), fy(outer.y + outer.height)];
  const ring = kept.ring ?? [`${x0} ${y0}`, `${x1} ${y0}`, `${x1} ${y1}`, `${x0} ${y1}`];
  const start = ring[0] ?? `${x0} ${y0}`;
  const points = [...ring, start];
  for (const h of parts) {
    const [a, b, c, d] = [fx(h.x), fy(h.y), fx(h.x + h.width), fy(h.y + h.height)];
    // Into the hole and round it, then back out the same way: the bridge has no area.
    points.push(`${a} ${b}`, `${a} ${d}`, `${c} ${d}`, `${c} ${b}`, `${a} ${b}`, start);
  }
  return `polygon(evenodd, ${points.join(', ')})`;
}

/**
 * The clip, on a part's own box, that leaves out `holes` (band px) of it as drawn by `axis`. With a stroke, the clip's
 * frame reaches `pad` (its own px) out past the box, so the stroke's outer half is kept (a clip on the fill box would
 * cut it).
 */
function clipOf(local: LtRect29, axis: Axis, holes: readonly LtRect29[], pad: number): string {
  const back = invert(axis);
  if (!back || holes.length === 0) return '';
  const own = holes.map((h) => mapRect(back, h));
  if (pad <= 0) return ltGroundCut29(local, own, 0);
  const parts = ltDisjoint29(own.map((h) => meetOf(h, local)).filter((h): h is LtRect29 => h !== null));
  if (parts.length === 0) return '';
  const pc = (v: number) => {
    const text = (100 * v).toFixed(3).replace(/\.?0+$/u, '');
    return `${text === '-0' ? '0' : text}%`;
  };
  const fx = (x: number) => pc((x - local.x) / local.width);
  const fy = (y: number) => pc((y - local.y) / local.height);
  const [x0, y0] = [fx(local.x - pad), fy(local.y - pad)];
  const [x1, y1] = [fx(local.x + local.width + pad), fy(local.y + local.height + pad)];
  const start = `${x0} ${y0}`;
  const points = [start, `${x1} ${y0}`, `${x1} ${y1}`, `${x0} ${y1}`, start];
  for (const h of parts) {
    const [a, b, c, d] = [fx(h.x), fy(h.y), fx(h.x + h.width), fy(h.y + h.height)];
    points.push(`${a} ${b}`, `${a} ${d}`, `${c} ${d}`, `${c} ${b}`, `${a} ${b}`, start);
  }
  return `polygon(evenodd, ${points.join(', ')})`;
}

/**
 * The clip, on a part's own box, that keeps what its own inset kept of it (`kept`, its own px) with `holes` (band px)
 * taken out: its own clip where nothing is.
 */
function wipedWithout(
  local: LtRect29,
  axis: Axis,
  kept: LtRect29,
  holes: readonly LtRect29[],
  own: string,
): string {
  const back = invert(axis);
  if (!back) return own;
  return keptWithout(
    local,
    { rect: kept, ring: null },
    holes.map((h) => mapRect(back, h)),
    own,
  );
}

// ---------------------------------------------------------------- the pass

/** A CSS pose as the view paints the native panel (lower-third-animations.ts Pose). */
export interface LtCssPose29 {
  readonly opacity: number;
  readonly transform: string;
  readonly clip: string;
  readonly origin: string;
}

export interface LtGroundOnceInput29 {
  readonly box: LtBox29;
  readonly scene: readonly LtNode29[];
  /** Each node's paint as the item has drawn it so far this phase (its rest, then each frame's fields). */
  readonly paint: (id: string) => LtNodePaint29 | undefined;
  /** The native plate: its pose (its own clip included) and the share of its fill that is the outgoing look's. */
  readonly plate?: { readonly pose: LtCssPose29; readonly ink: number } | undefined;
  readonly look: LtPlateLook29;
  /** Nodes left as built: never cut and never cutting. */
  readonly kept?: ((id: string) => boolean) | undefined;
  /** Outside a takeover every ground ink is this look's own (the outgoing ink is this look's too). */
  readonly oneInk?: boolean | undefined;
}

export interface LtGroundOnce29 {
  /** Each ground node's clip from this pass ('' for none): nodes with no clip of their own, and one with its own inset where something cuts it. */
  readonly nodes: ReadonlyMap<string, string>;
  /** The plate's clip ('' for none), or undefined where the plate keeps its own pose. */
  readonly plate: string | undefined;
  /** Where this band's grounds hide what lies under the band at full opacity (band px). */
  readonly covers: readonly LtRect29[];
}

interface Layer {
  readonly id: string;
  readonly op: number;
  /** The share of the outgoing look's ink, in tenths of a percent (as the view mixes it). */
  readonly ink: number;
  readonly ground: boolean;
  /** Its own box, and how it is drawn over the band; drawn is null where this cannot read it. */
  readonly local: LtRect29 | null;
  readonly axis: Axis | null;
  readonly drawn: LtRect29 | null;
  /** What it hides: a ground rectangle at full opacity, where its own clip leaves it, its corners left out. */
  readonly covers: readonly LtRect29[];
  /** A ground part this pass may cut: no clip of its own but an inset, a shape and transform it reads. */
  readonly cuttable: boolean;
  /** Its own clip ('' for none), and what of its box an inset of it keeps (its own px; null for no inset). */
  readonly clip: string;
  readonly kept: LtRect29 | null;
  /** Where a cut may reach (band px): inside its stroke, which a clip would cut too; null for all of it. */
  readonly room: readonly LtRect29[] | null;
  /** How far its stroke reaches out past its box (its own px), which its clip keeps. */
  readonly pad: number;
  /** All it draws over the band (fill and stroke) as one box; null where this cannot tell (a path, a turn). */
  readonly box: LtRect29 | null;
}

/** SVG polygon points ("x,y x,y ..."), [] where they are not pairs of numbers. */
function pointsOf(points: string | undefined): Pt[] {
  const v = [...(points ?? '').matchAll(new RegExp(NUMBER, 'gu'))].map((m) => Number(m[0]));
  if (v.length < 2 || v.length % 2 !== 0) return [];
  return Array.from({ length: v.length / 2 }, (_, i) => [v[2 * i] ?? 0, v[2 * i + 1] ?? 0] as const);
}

/** A node's box in its own px, before its transform: its shape's (a stroke not counted); null for a path. */
function shapeBox(node: LtNode29, p: LtNodePaint29): LtRect29 | null {
  const span = (a: number, b: number, c: number, d: number): LtRect29 => ({
    x: Math.min(a, c),
    y: Math.min(b, d),
    width: Math.abs(c - a),
    height: Math.abs(d - b),
  });
  switch (node.kind) {
    case 'rect':
      return {
        x: p.x ?? 0,
        y: p.y ?? 0,
        width: Math.max(0, p.width ?? 0),
        height: Math.max(0, p.height ?? 0),
      };
    case 'ellipse':
      return span(
        (p.cx ?? 0) - (p.rx ?? 0),
        (p.cy ?? 0) - (p.ry ?? 0),
        (p.cx ?? 0) + (p.rx ?? 0),
        (p.cy ?? 0) + (p.ry ?? 0),
      );
    case 'dot':
      return span(
        (p.cx ?? 0) - (p.r ?? 0),
        (p.cy ?? 0) - (p.r ?? 0),
        (p.cx ?? 0) + (p.r ?? 0),
        (p.cy ?? 0) + (p.r ?? 0),
      );
    case 'line':
      return span(p.x1 ?? 0, p.y1 ?? 0, p.x2 ?? 0, p.y2 ?? 0);
    case 'polygon': {
      const pts = pointsOf(p.points);
      if (pts.length === 0) return null;
      const xs = pts.map((q) => q[0]);
      const ys = pts.map((q) => q[1]);
      return span(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
    }
    default:
      return null;
  }
}
const grow = (r: LtRect29, by: number): LtRect29 => ({
  x: r.x - by,
  y: r.y - by,
  width: r.width + 2 * by,
  height: r.height + 2 * by,
});

const VISIBLE = 0.001;
const tenths = (n: number): number => Math.round(Math.min(1, Math.max(0, n)) * 1000);

function layersOf(input: LtGroundOnceInput29): Layer[] {
  const kept = input.kept ?? (() => false);
  const px = input.box.px;
  return input.scene.map((node) => {
    const p = input.paint(node.id) ?? node.rest;
    const op = Math.max(0, p.opacity ?? 1);
    const ground = (node.fill === 'ground' || node.fill === 'fromGround') && !kept(node.id);
    // A rect of ground, or a polygon of it with no stroke, is cut on its own box (a polygon's: its points' box).
    const rect = node.kind === 'rect';
    const local: LtRect29 | null = !ground
      ? null
      : rect
        ? { x: p.x ?? 0, y: p.y ?? 0, width: p.width ?? 0, height: p.height ?? 0 }
        : node.kind === 'polygon' && node.stroke === undefined
          ? shapeBox(node, p)
          : null;
    const sized = local !== null && local.width > 0 && local.height > 0;
    const axis = local && sized ? axisOf(p.transform ?? '', p.origin ?? 'center', local, px) : null;
    const drawn = local && axis ? mapRect(axis, local) : null;
    const clip = (p.clipPath ?? '').trim();
    const own = clip !== '';
    // Its own inset (an item's wipe; on its fill box, so its stroke's outer half is cut already): a cut stays in it.
    const wiped = own && local !== null && clip.startsWith('inset(') ? insetOf(clip, local, px) : null;
    const keeps = wiped && wiped.width > 0 && wiped.height > 0 ? wiped : null;
    // A stroke (drawn at its own width whatever the scale, half of it inside the edge) is kept whole.
    const stroke = node.stroke === undefined ? 0 : Math.max(0, node.strokeWidth ?? 1);
    const scale = axis ? Math.max(Math.abs(axis.sx), Math.abs(axis.sy)) : 1;
    // Its transform is on its own fill box (transform-box: fill-box), its stroke the same width whatever the scale.
    const shaped = shapeBox(node, p);
    const boxAxis = shaped ? axisOf(p.transform ?? '', p.origin ?? 'center', shaped, px) : null;
    const box = shaped && boxAxis ? grow(mapRect(boxAxis, shaped), stroke / 2) : null;
    // Whole: at full opacity, where its own clip (if any) leaves it (a ground handed over by the item itself).
    const holes =
      rect && local !== null && axis !== null && op >= 1 ? holesBy(p.clipPath ?? '', local, px) : null;
    // A whole convex polygon of ground (no clip of its own) covers the strips inside it.
    const polygon =
      ground && node.kind === 'polygon' && op >= 1 && !own && shaped && boxAxis
        ? stripsOf(
            pointsOf(p.points).map(([x, y]) => {
              const m = mapRect(boxAxis, { x, y, width: 0, height: 0 });
              return [m.x, m.y] as const;
            }),
            2 * LT_HANDOVER_OVERLAP_PX_29,
          )
        : [];
    return {
      id: node.id,
      op,
      ink: tenths(p.fromInk ?? (node.fill === 'fromGround' ? 1 : 0)),
      ground,
      local,
      axis,
      drawn,
      covers: !rect
        ? polygon
        : holes && local && axis
          ? without(within(local, Math.max(0, p.rx ?? 0), 0), holes).map((r) => mapRect(axis, r))
          : [],
      cuttable: drawn !== null && (!own || keeps !== null),
      clip: own ? clip : '',
      kept: own ? keeps : null,
      room: stroke > 0 && drawn ? within(drawn, Math.max(0, p.rx ?? 0) * scale, stroke / 2) : null,
      pad:
        stroke > 0 && axis
          ? stroke / 2 / Math.max(1e-6, Math.min(Math.abs(axis.sx), Math.abs(axis.sy))) + 1
          : 0,
      box,
    };
  });
}

/** This frame's grounds laid once: each ground node's clip, the plate's, and what the band covers. */
export function ltGroundOnce29(input: LtGroundOnceInput29): LtGroundOnce29 {
  const { box, look } = input;
  const layers = layersOf(input);
  const band: LtRect29 = { x: 0, y: 0, width: box.width, height: box.height };
  const pose = input.plate?.pose;
  // Its place is read whatever its look: under a whole part it is hidden at full opacity, whatever it looks like.
  // A fold (card-lift's out) is read too: the plate lies on the upright rectangle inside its folded picture.
  const shape = pose ? shapeOf(pose.transform, pose.origin || '50% 50%', band, box.px) : null;
  const plateAxis = shape?.axis ?? null;
  const fold = shape?.fold ?? null;
  const ahead = (r: LtRect29): LtRect29 | null => {
    const f = fold ? foldRect(fold, r) : r;
    return f && plateAxis ? mapRect(plateAxis, f) : null;
  };
  // Folded, a rectangle of it lies on a trapezoid: the strips inside that.
  const aheadAll = (r: LtRect29): LtRect29[] => {
    if (!fold) {
      const one = ahead(r);
      return one ? [one] : [];
    }
    const quad = foldQuad(fold, r);
    return quad && plateAxis
      ? stripsOf(quad, 2 * LT_HANDOVER_OVERLAP_PX_29).map((s) => mapRect(plateAxis, s))
      : [];
  };
  // Its own clip (an item's wipe): an inset keeps a rectangle of it, which a cut keeps too, and so does a polygon round
  // all of it; any other, it keeps alone.
  const kept = pose ? keptOf(pose.clip, band, box.px) : null;
  const plateKept = kept?.rect ?? null;
  const plateWhole = plateAxis !== null && plateKept !== null && (pose?.opacity ?? 0) >= 1;
  const plateInk = tenths(input.plate?.ink ?? 0);
  const inPlateInk = (ink: number) => input.oneInk === true || ink === plateInk;
  const plateCovers =
    plateWhole && look.solid
      ? within(band, look.radius, look.border)
          .map((r) => meetOf(r, plateKept))
          .flatMap((r) => (r ? aheadAll(r) : []))
      : [];
  const flat = look.flat ? plateCovers : [];
  const overlap = LT_HANDOVER_OVERLAP_PX_29;
  const nodes = new Map<string, string>();
  const plateHoles: LtRect29[] = [];
  const covers: LtRect29[] = [...plateCovers];
  layers.forEach((x, z) => {
    covers.push(...x.covers);
    // Whole, it grounds the plate under it (and never gives way: what it covers stays covered).
    plateHoles.push(...x.covers);
    if (!x.cuttable || !x.drawn || !x.local || !x.axis) return;
    if (x.op <= VISIBLE) {
      // Nothing to cut: one with a clip of its own (an inset) keeps it, so the pass writes none for it.
      if (x.clip === '') nodes.set(x.id, '');
      return;
    }
    const self = x.drawn;
    // L, for a part not whole (a whole one grounds what lies under it, the plate too): only where all under it in
    // the overlay is ground in the plate's own ink (ink over that ink is that ink). Anything else under it keeps it
    // over that thing's box (and a stroke's ring); anything whose box this cannot tell keeps all of it.
    let gives = x.op < 1 && flat.length > 0 && inPlateInk(x.ink);
    const keep: LtRect29[] = [];
    for (const y of gives ? layers.slice(0, z) : []) {
      if (y.op <= VISIBLE) continue;
      if (!y.box) {
        gives = false;
        break;
      }
      if (!meets(y.box, self)) continue;
      const ring = y.ground && inPlateInk(y.ink) ? (y.room ? without([y.box], y.room) : []) : [y.box];
      keep.push(...ring.map((r) => grow(r, overlap + 1)));
    }
    // U: under the whole rectangles above it.
    const above = layers.slice(z + 1).flatMap((y) => y.covers);
    const holes = [
      ...holesIn(self, above, overlap),
      ...(gives ? without(holesIn(self, flat, overlap), keep) : []),
    ];
    const room = x.room;
    const inRoom = room
      ? holes.flatMap((h) => room.map((r) => meetOf(h, r)).filter((r): r is LtRect29 => r !== null))
      : holes;
    if (!x.kept) {
      nodes.set(x.id, clipOf(x.local, x.axis, inRoom, x.pad));
      return;
    }
    // Its own inset: a clip is written only where something cuts what that keeps; else its own stays as the item drew it.
    const wiped = wipedWithout(x.local, x.axis, x.kept, inRoom, x.clip);
    if (wiped !== x.clip) nodes.set(x.id, wiped);
  });
  const back = plateAxis ? invert(plateAxis) : null;
  const behind = (h: LtRect29): LtRect29 | null => {
    if (!back) return null;
    const b = mapRect(back, h);
    return fold ? unfoldRect(fold, b) : b;
  };
  const drawnAt = ahead(band);
  const plate =
    pose && plateAxis && kept && back && drawnAt
      ? keptWithout(
          band,
          kept,
          holesIn(drawnAt, plateHoles, overlap)
            .map(behind)
            .filter((h): h is LtRect29 => h !== null),
          pose.clip,
        )
      : undefined;
  return { nodes, plate, covers };
}

/**
 * The outgoing band's plate in a takeover its successor draws: cut away under the successor's covers (U). `covers` are
 * in the incoming band's px; `from` is the outgoing band there (ctx.from: its place and size); `pose` the outgoing
 * plate's own pose. '' where nothing covers it; undefined where its pose or its own clip cannot be read.
 */
export function ltFromPlateCut29(
  covers: readonly LtRect29[],
  from: LtBox29,
  pose: LtCssPose29,
): string | undefined {
  if (from.width <= 0 || from.height <= 0) return undefined;
  const local: LtRect29 = { x: 0, y: 0, width: from.width, height: from.height };
  const own = axisOf(pose.transform, pose.origin || '50% 50%', local, from.px);
  const kept = keptOf(pose.clip, local, from.px);
  if (!own || !kept) return undefined;
  const axis = then(own, moveBy(from.x ?? 0, from.y ?? 0));
  const back = invert(axis);
  if (!back) return undefined;
  const holes = holesIn(mapRect(axis, local), covers, LT_HANDOVER_OVERLAP_PX_29).map((h) => mapRect(back, h));
  return keptWithout(local, kept, holes, pose.clip);
}
