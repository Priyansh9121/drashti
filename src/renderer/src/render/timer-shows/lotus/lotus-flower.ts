import type { ShowFrame } from '../frame';
import { between, land, mix, remembered, smooth, unit } from '../kit';
import { inkOf, inParts } from '../store';

/*
 * The lotus's flower (alpha.31), worked out in the round: each petal a curved leaf that leans from closed to open, seen
 * from a little above, its inside or its back towards us, whichever we would see. What rests is one picture, made as each
 * step of the opening is over; only what opens now is drawn anew in a frame.
 */

type Rgb = readonly [number, number, number];
type Point = [number, number];

/** How far above the water we stand: the sine and cosine of the angle. */
export const LIFT = 0.42;
const FLAT = Math.sqrt(1 - LIFT * LIFT);
const DEG = Math.PI / 180;

/** A ring of petals: how many, how long and wide, how far out its feet are, and its lean when open, foot and tip. */
interface Ring {
  n: number;
  long: number;
  wide: number;
  foot: number;
  lean: number;
  tip: number;
  turn: number;
}
/** Three rings that open one petal at a time, then ten that open with the last ten seconds. */
const EARLY = 3;
const RINGS: Ring[] = [
  { n: 10, long: 1, wide: 0.3, foot: 0.13, lean: 2, tip: 26, turn: 0.1 },
  { n: 10, long: 0.95, wide: 0.3, foot: 0.12, lean: 9, tip: 38, turn: 0.42 },
  { n: 9, long: 0.9, wide: 0.29, foot: 0.11, lean: 17, tip: 50, turn: 0.2 },
  ...Array.from({ length: 10 }, (_, i) => ({
    n: 6,
    long: 0.84 - i * 0.042,
    wide: 0.27 - i * 0.012,
    foot: 0.1 - i * 0.005,
    lean: 24 + i * 4.6,
    tip: 56 + i * 4.2,
    turn: i * 0.52 + 0.13,
  })),
];

interface Leaf {
  ring: number;
  /** Its place in its ring, and that round the heart: 0 to the right, a quarter turn towards us. */
  i: number;
  angle: number;
}
/** What opens at a time, in its order: the early petals one by one, here and there round their ring; then whole rings. */
const STEPS: Leaf[][] = RINGS.flatMap((ring, k) => {
  const leaves = Array.from({ length: ring.n }, (_, i) => ({
    ring: k,
    i,
    angle: ((i + ring.turn) / ring.n) * 2 * Math.PI,
  }));
  return k < EARLY ? leaves.map((_, i) => leaves.slice((i * 7) % ring.n).slice(0, 1)) : [leaves];
});
const ALL_OPEN = STEPS.length;
const SINGLY = ALL_OPEN - 10;

/** The step now opening, and how far it is; what came before it is open, what comes after it still closed. */
function opening(f: ShowFrame): { step: number; ms: number; long: number } {
  if (f.left === null || f.past !== null) return { step: ALL_OPEN, ms: 0, long: 1 };
  const early = Math.max(0, (f.share > 0 ? f.left / f.share : 0) - 10000) / (SINGLY + 1);
  // One of ten seconds or less has no time for the first of them: they are open as it stands ready.
  for (let step = early > 0 ? 0 : SINGLY; step < ALL_OPEN; step++) {
    const from = step < SINGLY ? 10000 + early * (SINGLY - step) : (ALL_OPEN - step) * 1000;
    const long = step < SINGLY ? Math.max(1, Math.min(early, 7000)) : 900;
    if (from - long < f.left) return { step, ms: Math.max(0, from - f.left), long };
  }
  return { step: ALL_OPEN, ms: 0, long: 1 };
}

/** Rows from foot to tip, closer together at the tip, and how wide a petal is at each: narrow, full, round to its tip. */
const ROWS = 11;
const ROW_AT = Array.from({ length: ROWS + 1 }, (_, i) => 1 - (1 - i / ROWS) ** 1.7);
const width = (s: number): number =>
  s < 0.44 ? mix(0.36, 1, Math.sin((s / 0.44) * (Math.PI / 2))) : (1 - ((s - 0.44) / 0.56) ** 1.7) ** 0.86;

/** A petal's colours from foot to tip: by night, and with the light of the heart in it. */
type Shades = readonly (readonly [number, Rgb, Rgb])[];
const INSIDE: Shades = [
  [0, [74, 36, 10], [255, 164, 40]],
  [0.28, [132, 100, 74], [255, 208, 112]],
  [0.62, [196, 190, 186], [255, 244, 222]],
  [0.86, [196, 174, 142], [255, 232, 180]],
  [1, [196, 112, 30], [255, 160, 44]],
];
const OUTSIDE: Shades = [
  [0, [46, 28, 20], [196, 84, 8]],
  [0.3, [98, 88, 92], [244, 152, 48]],
  [0.65, [190, 184, 182], [255, 222, 160]],
  [0.88, [200, 168, 118], [255, 200, 110]],
  [1, [196, 104, 22], [240, 134, 28]],
];
function shade(shades: Shades, s: number, warm: number, k: number): string {
  const i = Math.max(
    1,
    shades.findIndex(([at]) => at >= s),
  );
  const [a, b] = [shades[i - 1], shades[i]];
  if (!a || !b) return '#fff';
  const p = between(s, a[0], b[0]);
  const one = (n: 0 | 1 | 2): string =>
    String(Math.round(Math.min(255, mix(mix(a[1][n], a[2][n], warm), mix(b[1][n], b[2][n], warm), p) * k)));
  return `rgb(${one(0)}, ${one(1)}, ${one(2)})`;
}

/** The light in the heart, and that over everything, 0 to 1. */
interface Light {
  heart: number;
  all: number;
}
/** Both grow with each step, and once more at zero. */
const lightAt = (step: number, bright: boolean): Light => {
  const [early, late] = [unit(step / SINGLY), unit((step - SINGLY) / 10)];
  return bright
    ? { heart: 1, all: 1 }
    : { heart: 0.42 + 0.2 * early + 0.32 * late, all: 0.52 + 0.2 * early + 0.26 * late };
};

/** A petal's lean when open, foot and tip: towards us the outer rings lie flat, so we look into them, and the inner ones
 * stand, so we see their backs. */
function leans(ring: Ring, leaf: Leaf): [number, number] {
  const near = unit(Math.sin(leaf.angle));
  return leaf.ring < EARLY
    ? [ring.lean, mix(ring.tip, 14 + 3 * leaf.ring, near)]
    : [ring.lean + 20 * near, ring.tip + 10 * near];
}

/** Lines along a petal from foot to tip, from one edge over its middle to the other, as we see them. */
function linesOf(leaf: Leaf, open: number, r: number): Point[][] {
  const ring = RINGS[leaf.ring];
  if (!ring) return [];
  const ca = Math.cos(leaf.angle);
  const sa = Math.sin(leaf.angle);
  // The petal's middle line, leaning more or less at each row, then its edges and the lines between them.
  let out = ring.foot * mix(0.55, 1, open);
  let up = 0;
  const across = [-1, -0.62, -0.3, 0, 0.3, 0.62, 1];
  const lines = across.map((): Point[] => []);
  const cup = mix(0.75, 0.42, open);
  const [lean, tipLean] = leans(ring, leaf);
  // A closed petal is not yet as long as it will be.
  const long = ring.long * mix(0.74, 1, open);
  for (let i = 0; i <= ROWS; i++) {
    const s = ROW_AT[i] ?? 0;
    const step = (ROW_AT[i + 1] ?? 1) - s;
    const shut = 22 + 112 * s ** 0.68;
    const wide = mix(shut, mix(lean, tipLean, s ** 1.5), open) * DEG;
    const half = ring.wide * width(s) * mix(0.86, 1, open);
    lines.forEach((line, j) => {
      const u = across[j] ?? 0;
      const lifted = cup * half * u * u;
      const outward = out - Math.sin(wide) * lifted;
      const side = u * half;
      const y = up + Math.cos(wide) * lifted;
      line.push([(outward * ca - side * sa) * r, ((outward * sa + side * ca) * LIFT - y * FLAT) * r]);
    });
    out += Math.cos(wide) * long * step;
    up += Math.sin(wide) * long * step;
  }
  return lines;
}

/** What of `a` is square to `b`: never nothing, for a leaf seen along its edge. */
function square(a: Readonly<Point>, b: Readonly<Point>): Point {
  const by = (a[0] * b[0] + a[1] * b[1]) / (b[0] * b[0] + b[1] * b[1] || 1);
  const [x, y] = [a[0] - by * b[0], a[1] - by * b[1]];
  return Math.abs(x) + Math.abs(y) < 0.5 ? [0.5, 0.5] : [x, y];
}

function drawPetal(ctx: CanvasRenderingContext2D, leaf: Leaf, lines: Point[][], r: number, lit: Light): void {
  const [ca, sa] = [Math.cos(leaf.angle), Math.sin(leaf.angle)];
  const at = (j: number, i: number): Point => lines[j]?.[i] ?? [0, 0];
  // Which side of it we see, row by row: where that turns, the petal is drawn in two parts.
  const inside = (i: number): boolean => {
    const a = at(2, i);
    const b = at(4, i);
    const from = at(3, Math.max(0, i - 1));
    const to = at(3, Math.min(ROWS, i + 1));
    return (b[0] - a[0]) * (to[1] - from[1]) - (b[1] - a[1]) * (to[0] - from[0]) < 0;
  };
  const trace = (path: Path2D, j: number, a: number, b: number, start: boolean): void => {
    const step = a < b ? 1 : -1;
    const first = at(j, a);
    if (a === b) return;
    if (start) path.moveTo(...first);
    else path.lineTo(...first);
    for (let i = a + step; i !== b; i += step) {
      const here = at(j, i);
      const next = at(j, i + step);
      path.quadraticCurveTo(here[0], here[1], (here[0] + next[0]) / 2, (here[1] + next[1]) / 2);
    }
    path.lineTo(...at(j, b));
  };
  // Light from the upper left on what faces it; the heart's own light on every inside, more on the far ones.
  const facing = unit(0.62 - 0.3 * ca - 0.12 * sa);
  const k = mix(0.5, 1, lit.all) * mix(0.74, 1.1, facing);
  const paint = (a: number, b: number, seen: boolean): void => {
    const whole = new Path2D();
    trace(whole, 0, a, b, true);
    trace(whole, 6, b, a, false);
    whole.closePath();
    // Shaded along the leaf and across it: each shade a line on the leaf as we see it, not straight up or across.
    const mid = Math.round((a + b) / 2);
    const [x0, y0] = at(3, a);
    const along: Point = [at(3, b)[0] - x0, at(3, b)[1] - y0];
    const wide: Point = [at(6, mid)[0] - at(0, mid)[0], at(6, mid)[1] - at(0, mid)[1]];
    const [ax, ay] = square(along, wide);
    const far = ax * ax + ay * ay;
    const g = ctx.createLinearGradient(x0, y0, x0 + ax, y0 + ay);
    for (let i = a; i <= b; i++) {
      const [x, y] = at(3, i);
      const s = ROW_AT[i] ?? 1;
      const warm = lit.heart * (seen ? mix(1, 0.8, unit(sa)) : 0.8) * (1 - 0.35 * s);
      g.addColorStop(
        unit(((x - x0) * ax + (y - y0) * ay) / far),
        shade(seen ? INSIDE : OUTSIDE, s, warm, mix(k, 1, warm * 0.6)),
      );
    }
    // Its shadow, soft, on the petals under it alone; the leaf; then its saffron edges and the side that is turned from
    // the light, and the light that comes through it from the heart.
    ctx.globalCompositeOperation = 'source-atop';
    ctx.strokeStyle = 'rgba(58, 22, 4, 0.075)';
    for (const wider of [0.062, 0.045, 0.031, 0.019, 0.009]) {
      ctx.lineWidth = r * wider;
      ctx.stroke(whole);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = g;
    ctx.fill(whole);
    const [bx, by] = square(wide, along);
    const turned = seen === bx > 0 ? -0.5 : 0.5;
    const [mx, my] = [(at(0, mid)[0] + at(6, mid)[0]) / 2, (at(0, mid)[1] + at(6, mid)[1]) / 2];
    const over = ctx.createLinearGradient(
      mx - bx * turned,
      my - by * turned,
      mx + bx * turned,
      my + by * turned,
    );
    over.addColorStop(0, 'rgba(255, 158, 44, 0.42)');
    over.addColorStop(0.16, 'rgba(255, 250, 236, 0.16)');
    over.addColorStop(0.42, 'rgba(255, 250, 236, 0)');
    over.addColorStop(0.62, 'rgba(110, 54, 14, 0.1)');
    over.addColorStop(0.84, seen ? 'rgba(110, 54, 14, 0.18)' : 'rgba(64, 32, 18, 0.3)');
    over.addColorStop(1, 'rgba(222, 108, 16, 0.5)');
    ctx.fillStyle = over;
    ctx.fill(whole);
    const [gx, gy] = at(3, Math.round(mix(a, b, seen ? 0.42 : 0.5)));
    const through = ctx.createRadialGradient(gx, gy, 0, gx, gy, r * 0.34);
    through.addColorStop(0, `rgba(255, 226, 150, ${String((seen ? 0.3 : 0.6) * lit.heart)})`);
    through.addColorStop(0.5, `rgba(255, 206, 112, ${String((seen ? 0.12 : 0.26) * lit.heart)})`);
    through.addColorStop(1, 'rgba(255, 190, 90, 0)');
    ctx.fillStyle = through;
    ctx.fill(whole);
    const veins = new Path2D();
    for (const j of [1, 2, 3, 4, 5]) trace(veins, j, a, Math.min(b, ROWS - 1), true);
    ctx.strokeStyle = seen ? 'rgba(190, 108, 26, 0.3)' : 'rgba(150, 84, 26, 0.34)';
    ctx.lineWidth = Math.max(0.5, r * 0.0022);
    ctx.stroke(veins);
    ctx.strokeStyle = `rgba(255, 232, 186, ${String(mix(0.2, 0.42, lit.heart))})`;
    ctx.lineWidth = Math.max(0.6, r * 0.0026);
    ctx.stroke(whole);
  };
  let from = 0;
  let side = inside(1);
  for (let i = 2; i <= ROWS; i++) {
    const now = inside(i);
    if (now === side) continue;
    paint(from, i, side);
    from = i;
    side = now;
  }
  if (from < ROWS) paint(from, ROWS, side);
}

/** From here on in the order of drawing a petal is on our side of the heart. */
const NEAR = 1000;
/** How far a closed petal stands open. */
const REST = 0.05;
/** Where a petal comes in the drawing: the far ones from the outside in, then those lying flat towards us, then those
 * that stand towards us, from the inside out. */
function order(leaf: Leaf, open: number): number {
  const ring = RINGS[leaf.ring];
  const turn = Math.sin(leaf.angle);
  if (turn < 0 || !ring) return leaf.ring * 10 + turn + 1;
  const [foot, tip] = leans(ring, leaf);
  const flat = mix(75, mix(foot, tip, 0.35), open) < 25;
  return flat ? NEAR + leaf.ring * 10 + turn : 2 * NEAR + (20 - leaf.ring) * 10 + turn;
}

interface Picture {
  pic: HTMLCanvasElement;
  x: number;
  y: number;
}
/** The room for a picture of these petals, each of them still to be drawn: `petals` does it. */
function picture(
  leaves: { leaf: Leaf; open: number }[],
  r: number,
  lit: Light,
  petals: (() => CanvasRenderingContext2D)[],
): Picture | null {
  const all = leaves.map(({ leaf, open }) => ({ leaf, lines: linesOf(leaf, open, r) }));
  const points = all.flatMap(({ lines }) => lines.flat());
  if (points.length === 0) return null;
  const pad = Math.ceil(r * 0.02) + 2;
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const [x, y] = [Math.floor(Math.min(...xs)) - pad, Math.floor(Math.min(...ys)) - pad];
  const pic = document.createElement('canvas');
  pic.width = Math.ceil(Math.max(...xs)) + pad - x;
  pic.height = Math.ceil(Math.max(...ys)) + pad - y;
  const ctx = inkOf(pic);
  if (ctx) {
    ctx.translate(-x, -y);
    ctx.lineJoin = 'round';
    for (const { leaf, lines } of all)
      petals.push(() => {
        drawPetal(ctx, leaf, lines, r, lit);
        return ctx;
      });
  }
  return { pic, x, y };
}

/** What rests while a step opens, cut where its petals may come between: a picture for each cut. */
interface Rest {
  cuts: number[];
  parts: (Picture | null)[];
  /** All of it upside down, for the water: its own middle over the flower's. */
  mirror: HTMLCanvasElement;
}
const kept = remembered<Rest>(12);
const resting = (r: number, step: number, bright: boolean): Rest =>
  kept([r, step, bright].join(' '), () => rested(r, step, bright));
function rested(r: number, step: number, bright: boolean): Rest {
  const now = STEPS[step] ?? [];
  const ring = now.length > 1;
  const cuts = [0, NEAR];
  for (const leaf of now)
    for (const open of [REST, 1]) {
      const at = order(leaf, open);
      cuts.push(ring ? Math.floor(at / 10) * 10 : at);
    }
  const sorted = [...new Set(cuts)].sort((a, b) => a - b);
  const still = STEPS.flatMap((leaves, k) =>
    k === step
      ? []
      : leaves.map((leaf) => ({ leaf, open: k < step ? 1 : REST, at: order(leaf, k < step ? 1 : REST) })),
  ).sort((a, b) => a.at - b.at);
  const start = () => {
    const petals: (() => CanvasRenderingContext2D)[] = [];
    const parts = sorted.map((from, i) =>
      picture(
        still.filter(({ at }) => at >= from && at < (sorted[i + 1] ?? Infinity)),
        r,
        lightAt(step, bright),
        petals,
      ),
    );
    return { parts, petals };
  };
  const name = `lotus ${String(r)} ${String(step)} ${String(bright)}`;
  const { parts } = inParts(name, start, still.length, ({ petals }, i) => petals[i]?.());
  const mirror = document.createElement('canvas');
  mirror.width = Math.ceil(r * 2.3);
  mirror.height = Math.ceil(r * 0.72);
  const ctx = mirror.getContext('2d');
  if (ctx) {
    ctx.translate(mirror.width / 2, 0);
    ctx.scale(1, -1);
    for (const part of parts) if (part) ctx.drawImage(part.pic, part.x, part.y);
  }
  return { cuts: sorted, parts, mirror };
}

/**
 * The flower about (0, 0), its heart on the water: `inside` draws what is between the far petals and the near ones.
 * `end` is how far the light of zero has come.
 */
export function drawFlower(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  r: number,
  end: number,
  inside: () => void,
): void {
  const { step, ms, long } = opening(f);
  const lit = lightAt(step, false);
  const moving = (STEPS[step] ?? []).map((leaf) => {
    const singly = step < SINGLY;
    const p = singly ? smooth(unit(ms / long)) : land((ms - 25 * ((leaf.i * 5) % 6)) / (long - 125));
    const stir = singly || ms > 0 ? 0 : 0.012 * Math.sin(f.t / 700 + leaf.i);
    const open = mix(REST, 1, p) + stir;
    return { leaf, at: order(leaf, open), lines: linesOf(leaf, open, r) };
  });
  moving.sort((a, b) => a.at - b.at);
  const rest = resting(r, step, false);
  const bright = end > 0 ? resting(r, step, true) : null;
  rest.cuts.forEach((from, i) => {
    if (from === NEAR) inside();
    const to = rest.cuts[i + 1] ?? Infinity;
    // A petal that opens here lies under the resting ones that come after it.
    for (const m of moving) if (m.at >= from && m.at < to) drawPetal(ctx, m.leaf, m.lines, r, lit);
    const part = rest.parts[i];
    if (part) ctx.drawImage(part.pic, part.x, part.y);
    const over = bright?.parts[i];
    if (over) {
      ctx.globalAlpha = end;
      ctx.drawImage(over.pic, over.x, over.y);
      ctx.globalAlpha = 1;
    }
  });
}

/** The flower in the water below it, broken by it into strips that sway; as a step opens, over into how it is after. */
export function drawMirror(ctx: CanvasRenderingContext2D, f: ShowFrame, r: number, alpha: number): void {
  const { step, ms, long } = opening(f);
  const p = smooth(unit(ms / long));
  // Whole pixels, so that no line shows between two strips.
  const strip = Math.max(1, Math.round(r * 0.026));
  for (const [mirror, a] of [
    [resting(r, step, false).mirror, 1 - p],
    [resting(r, Math.min(ALL_OPEN, step + 1), step >= ALL_OPEN - 1).mirror, step < ALL_OPEN ? p : 0],
  ] as const) {
    if (a <= 0) continue;
    ctx.globalAlpha = alpha * a;
    for (let y = 0, i = 0; y < mirror.height; y += strip, i++) {
      const sway = Math.sin(f.t / 620 + i * 0.9) * r * 0.0016 * i;
      const tall = Math.min(strip, mirror.height - y);
      ctx.drawImage(mirror, 0, y, mirror.width, tall, sway - mirror.width / 2, y, mirror.width, tall);
    }
  }
  ctx.globalAlpha = 1;
}
