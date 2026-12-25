import type { DrawShow, ShowFrame } from '../frame';
import {
  bench,
  between,
  type Cell,
  cells,
  chance,
  clear,
  digitWidth,
  fontOf,
  fromUnderLabel,
  kept,
  lamp,
  type Metal,
  metalFill,
  metalFor,
  mix,
  numberAlone,
  picture,
  put,
  quiet,
  quietLabel,
  resting,
  settle,
  sheet,
  smooth,
  tone,
  underLabel,
  unit,
} from '../kit';
import { inParts } from '../store';

/*
 * Golden sparks: the numbers are gold dust. Thousands of grains lie in each digit's own shape and shimmer; when it
 * changes they swirl out of the old one into the new, before a galaxy of dust that turns slowly behind. In the last ten
 * seconds each number is blown apart and the next rushes together from all sides; at zero it all opens into a turning
 * flower of light.
 */

const TURN = 2 * Math.PI;
const LAST_MS = 10_000;
/** The grains that travel when a digit changes. */
const GRAINS = 620;

/** A grain of light in each tone, and last a star of four points, side by side. */
const DOT = 32;
const STAR = 5;
const dotSheets = new Map<string, HTMLCanvasElement>();
const dotsOf = (metal: Metal): HTMLCanvasElement =>
  kept(dotSheets, metal[1], 6, () => {
    const [c, ctx] = sheet(DOT * 6, DOT);
    if (!ctx) return c;
    const mid = DOT / 2;
    [metal[0], metal[2], metal[1], '#ff9a2e', '#86b2ff', '#fff6dc'].forEach((hex, i) => {
      const x = i * DOT + mid;
      const g = ctx.createRadialGradient(x, mid, 0, x, mid, mid);
      g.addColorStop(0, clear(tone(hex, 0.7), i === STAR ? 0.9 : 1));
      g.addColorStop(0.22, clear(hex, i === STAR ? 0.35 : 0.95));
      g.addColorStop(0.45, clear(hex, 0.22));
      g.addColorStop(1, clear(hex, 0));
      ctx.fillStyle = g;
      ctx.fillRect(i * DOT, 0, DOT, DOT);
    });
    ctx.fillStyle = '#ffffff';
    const x = STAR * DOT + mid;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const far = i % 2 === 0 ? mid : mid * 0.1;
      ctx.lineTo(x + Math.cos((i / 8) * TURN) * far, mid + Math.sin((i / 8) * TURN) * far);
    }
    ctx.fill();
    return c;
  });
type Dot = (kind: number, x: number, y: number, r: number) => void;
const dotter =
  (ctx: CanvasRenderingContext2D, dots: HTMLCanvasElement): Dot =>
  (kind, x, y, r) => {
    ctx.drawImage(dots, kind * DOT, 0, DOT, DOT, x - r, y - r, 2 * r, 2 * r);
  };

/** A digit of gold dust: its body, two sheets of grains that shimmer in turn, and where its grains lie. */
interface Glyph {
  pics: HTMLCanvasElement[];
  /** From the middle of its place, as shares of its height, from the top down. */
  at: [number, number][];
}
const glyphs = new Map<string, Glyph>();
/** The picture's size round a digit, as shares of its height. */
const [ROOM_W, ROOM_H] = [0.96, 1.16];

function glyphOf(f: ShowFrame, ch: string, h: number, metal: Metal, width: number): Glyph {
  const key = [ch, Math.round(h), metal[1], f.font, width].join('|');
  return kept(glyphs, key, 14, () => {
    // Its shape, small, read once: where a grain may lie, and which edges face the light.
    const S = 220;
    const [, small] = sheet(S * ROOM_W, S * ROOM_H);
    const all = [0, 1, 2].map(() => sheet(h * ROOM_W, h * ROOM_H));
    const glyph: Glyph = { pics: all.map(([c]) => c), at: [] };
    const [body, one, two] = all.map(([, ctx]) => ctx);
    if (!small || !body || !one || !two) return glyph;
    const place = (s: number) => ({
      x: ((ROOM_W - 0.62) / 2) * s,
      y: ((ROOM_H - 1) / 2) * s,
      w: 0.62 * s,
      h: s,
    });
    small.font = fontOf(f, S);
    put(small, ch, place(S));
    const {
      data,
      width: across,
      height: down,
    } = small.getImageData(0, 0, small.canvas.width, small.canvas.height);
    const inside = (x: number, y: number): boolean =>
      (data[(Math.min(down - 1, Math.max(0, Math.round(y))) * across + Math.round(x)) * 4 + 3] ?? 0) > 120;
    // The body: dark round it, then its own warm light, a deep side and gold in shade, solid from the back of the hall.
    const cell = place(h);
    body.font = fontOf(f, h);
    const soft = (ink: string, blur: number, times: number) => {
      body.shadowColor = ink;
      body.shadowBlur = blur * h;
      body.fillStyle = metal[4];
      for (let i = 0; i < times; i++) put(body, ch, cell);
      body.shadowColor = 'transparent';
    };
    soft('rgba(4, 4, 9, 0.95)', 0.11, 2);
    soft(clear(f.color === null && f.warn === null ? '#ff8a22' : metal[1], 0.75), 0.05, 1);
    for (let i = 10; i > 0; i--) {
      body.fillStyle = tone(metal[4], mix(-0.4, -0.75, i / 10));
      put(body, ch, { ...cell, x: cell.x + 0.0022 * h * i, y: cell.y + 0.0038 * h * i });
    }
    const [, gold, , deep, foot] = metal;
    body.fillStyle = metalFill(
      body,
      [gold, deep, tone(gold, -0.1), tone(deep, -0.2), foot],
      cell.y + 0.1 * h,
      0.8 * h,
    );
    put(body, ch, cell);
    // The grains, a little apart and never in rows. The digit is round: they are bright where it faces the light above
    // on the left, and dark where it turns away.
    const ramp = [
      tone(metal[4], -0.4),
      metal[4],
      metal[3],
      metal[3],
      metal[1],
      metal[2],
      tone(metal[0], 0.5),
    ];
    const steps = [2, 4, 6, 9, 12, 16];
    const rim = (x: number, y: number, way: number): number => {
      const out = steps.find((d) => !inside(x + way * 0.55 * d, y + way * 0.83 * d));
      return out === undefined ? 0 : 1 - out / 18;
    };
    const step = 2;
    const k = h / S;
    for (let row = 0, n = 0; row * step < down; row++)
      for (let col = 0; col * step < across; col++, n++) {
        const x = (col + chance(n, 1)) * step;
        const y = (row + chance(n, 2)) * step;
        if (!inside(x, y)) continue;
        const lit = rim(x, y, -1);
        const face =
          0.52 + 0.5 * lit - 0.5 * rim(x, y, 1) + 0.55 * (chance(n, 3) - 0.5) + 0.1 * (1 - (2 * y) / down);
        const on = lit > 0.6 || chance(n, 4) < 0.4 ? body : chance(n, 6) < 0.5 ? one : two;
        on.fillStyle = ramp[Math.floor(unit(face) * 6.99)] ?? metal[1];
        on.beginPath();
        on.arc(x * k, y * k, mix(0.6, 1.45, chance(n, 5) ** 2) * k, 0, TURN);
        on.fill();
        glyph.at.push([x / S - ROOM_W / 2, y / S - ROOM_H / 2]);
      }
    return glyph;
  });
}
/** Where grain `i` of the travelling ones lies in a digit. */
const lies = (g: Glyph, i: number, of: number): [number, number] =>
  g.at[Math.floor(((i + 0.5) / of) * g.at.length)] ?? [0, 0];

/** The galaxy, seen from above: a sheet of dust and a sheet of stars, turned at their own pace. */
const galaxies = new Map<string, HTMLCanvasElement[]>();
const GALAXY = 1100;
const galaxyOf = (metal: Metal): HTMLCanvasElement[] =>
  kept(galaxies, metal[1], 3, () => {
    const dots = dotsOf(metal);
    return [0, 1].map((stars) => {
      const start = () => {
        const [c, ctx] = sheet(GALAXY, GALAXY);
        ctx?.translate(GALAXY / 2, GALAXY / 2);
        if (ctx) ctx.globalCompositeOperation = 'lighter';
        return { c, ctx };
      };
      const n = stars === 1 ? 1500 : 6000;
      const { c } = inParts(`galaxy ${metal[1]} ${String(stars)}`, start, n, ({ ctx }, i) => {
        if (!ctx) return null;
        const dot = dotter(ctx, dots);
        const r = mix(0.12, 1, chance(i, 10 + stars) ** 0.8);
        const off = (chance(i, 12 + stars) + chance(i, 14) + chance(i, 16) - 1.5) * mix(0.9, 0.5, r);
        const a = (i % 3) * (TURN / 3) + 3.1 * Math.log(r) + off;
        const [x, y] = [Math.cos(a) * r * GALAXY * 0.49, Math.sin(a) * r * GALAXY * 0.49];
        const edge = 1 - smooth(between(r, 0.62, 1));
        const heart = Math.exp(-((off / 0.3) ** 2));
        const c2 = chance(i, 18);
        if (stars === 1) {
          ctx.globalAlpha = edge * mix(0.5, 1, c2);
          dot(c2 < 0.2 && r > 0.4 ? 4 : c2 < 0.6 ? 0 : 1, x, y, mix(1.8, 6.5, chance(i, 19) ** 3));
        } else {
          ctx.globalAlpha = edge * mix(0.12, 0.5, heart);
          dot(r > 0.5 && c2 < 0.3 ? 4 : i % 4, x, y, mix(3, 13, c2 ** 2));
          // The glow of all the dust too fine to see.
          if (i % 8 === 0) {
            ctx.globalAlpha = edge * heart * 0.055;
            dot(r > 0.55 && c2 < 0.5 ? 4 : 3, x, y, mix(50, 120, c2));
          }
        }
        return i % 250 === 0 ? ctx : null;
      });
      return c;
    });
  });

/** The flower of light at zero, ring by ring: how many petals, from where to where, how wide. */
const RINGS = [
  { n: 12, from: 0.29, to: 0.5, wide: 0.92 },
  { n: 24, from: 0.44, to: 0.62, wide: 0.9 },
  { n: 16, from: 0.55, to: 0.83, wide: 0.94 },
  { n: 32, from: 0.76, to: 0.985, wide: 0.92 },
] as const;
type Ring = (typeof RINGS)[number];
/** A point `s` (0 to 1) round a petal's edge: up one side to its tip and down the other. */
function petal(ring: Ring, k: number, s: number, small = 1): [number, number] {
  const up = s < 0.5 ? s * 2 : 2 - s * 2;
  const half = ((TURN / ring.n) * ring.wide * small) / 2;
  const a = (k / ring.n) * TURN + (s < 0.5 ? -1 : 1) * half * Math.sin(Math.PI * up ** 0.72);
  const r = mix(ring.from, mix(ring.from, ring.to, mix(0.45, 1, small)), up);
  return [Math.cos(a) * r, Math.sin(a) * r];
}
const flowers = new Map<string, HTMLCanvasElement>();
const flowerSize = (f: ShowFrame): number => Math.round(Math.min(f.w, f.h) * 0.49);
const ringOf = (metal: Metal, size: number, ring: Ring, j: number): HTMLCanvasElement =>
  kept(flowers, `${metal[1]}|${String(size)}|${String(j)}`, 12, () => {
    const [c, ctx] = sheet(2 * size, 2 * size);
    if (!ctx) return c;
    const dot = dotter(ctx, dotsOf(metal));
    ctx.translate(size, size);
    ctx.globalCompositeOperation = 'lighter';
    const body = ctx.createRadialGradient(0, 0, ring.from * size, 0, 0, ring.to * size);
    body.addColorStop(0, clear(metal[4], 0.05));
    body.addColorStop(0.7, clear(metal[3], 0.3));
    body.addColorStop(1, clear(metal[2], 0.5));
    for (let k = 0; k < ring.n; k++) {
      for (const small of [1, 0.55]) {
        const edge = new Path2D();
        for (let i = 0; i <= 40; i++) {
          const [x, y] = petal(ring, k, i / 40, small);
          edge.lineTo(x * size, y * size);
        }
        ctx.fillStyle = body;
        if (small === 1) ctx.fill(edge);
        ctx.strokeStyle = clear('#ff9a2e', 0.22);
        ctx.lineWidth = size * 0.014;
        ctx.stroke(edge);
        ctx.strokeStyle = clear(metal[2], 0.85);
        ctx.lineWidth = size * 0.0032;
        ctx.stroke(edge);
        const grains = Math.round((ring.to - ring.from) * 260);
        for (let i = 0; i < grains; i++) {
          const m = k * 977 + i + j * 7919;
          const [x, y] = petal(ring, k, chance(m, 20), small);
          const jig = (chance(m, 21) - 0.5) * 0.016;
          dot(i % 3, (x + jig) * size, (y - jig) * size, mix(0.0025, 0.009, chance(m, 22) ** 2) * size);
        }
      }
      const [x, y] = petal(ring, k, 0.5);
      dot(0, x * size, y * size, 0.026 * size);
      const bead = ((k + 0.5) / ring.n) * TURN;
      dot(1, Math.cos(bead) * ring.to * 0.985 * size, Math.sin(bead) * ring.to * 0.985 * size, 0.016 * size);
    }
    return c;
  });

export const sparks: DrawShow = (ctx, f) => {
  const { t, left, past, numbers: box } = f;
  const u = Math.min(f.h, f.w * 0.7) / 1080;
  const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
  const alone = left !== null && left > 0 && left <= LAST_MS;
  const near = left === null ? 0 : 1 - between(left, LAST_MS, 60_000);
  const moving = Number.isFinite(f.since);
  const own = metalFor({ ...f, warn: null });
  const dots = dotsOf(own);
  const dot = dotter(ctx, dots);

  // The galaxy turns; in the last minute faster, and in the last ten seconds every second gives it a push.
  const beats = alone ? (LAST_MS - left) / 1000 : left !== null && left <= 0 ? 10 : 0;
  const push = 0.2 * (Math.floor(beats) + settle((beats % 1) * 1.4));
  const spin = t / 21_000 + 1.1 * near ** 2 + push;
  const beat = alone && moving ? 1 - settle(f.since / 900) : 0;
  const wide = Math.max(box.w * 0.66, box.h * 0.95);
  const lens = Math.min(0.46, (f.h * 0.5) / wide);
  const dimmed = past === null ? 1 : mix(1, 0.6, unit(past / 800));
  // Turned on a sheet of half the size: its dust is finer than its picture anyway, and turning is dear without a chip.
  const turned = bench('galaxy', Math.ceil(f.w / 2), Math.ceil(f.h / 2));
  ctx.globalCompositeOperation = 'lighter';
  if (turned) {
    galaxyOf(own).forEach((pic, i) => {
      turned.setTransform(0.5, 0, 0, 0.5, cx / 2, cy / 2);
      turned.rotate(-0.2);
      turned.scale(1, lens);
      turned.rotate((spin * (i === 0 ? 1 : 1.35)) % (2 * Math.PI));
      turned.globalCompositeOperation = 'lighter';
      turned.globalAlpha = Math.min(1, (i === 0 ? 0.72 : 0.9) * mix(1, 1.25, near) + 0.25 * beat) * dimmed;
      turned.drawImage(pic, -wide, -wide, 2 * wide, 2 * wide);
    });
    ctx.drawImage(turned.canvas, 0, 0, 2 * turned.canvas.width, 2 * turned.canvas.height);
  }
  // Dust of the galaxy near enough to be seen as grains: it winds in towards the numbers, more of it near the end.
  const winding = Math.round(mix(90, 330, near));
  const winds = past === null ? 1 : 1 - unit(past / 300);
  for (let i = 0; i < winding && winds > 0; i++) {
    const run = t / mix(5200, 9000, chance(i, 30)) + chance(i, 31);
    const p = run % 1;
    const k = Math.floor(run) * 401 + i;
    const r = mix(1.12, 0.3, p ** 1.4) * wide * mix(0.85, 1.1, chance(k, 32));
    const a = chance(k, 33) * TURN + spin * 1.35 + 2.4 * p * p;
    const [x, y] = [Math.cos(a) * r, Math.sin(a) * r * lens];
    ctx.globalAlpha = winds * Math.sin(Math.PI * p) * mix(0.5, 1, chance(k, 34));
    dot(
      k % 9 === 0 ? 4 : k % 3,
      cx + x * 0.98 + y * 0.2,
      cy + y * 0.98 - x * 0.2,
      mix(2, 6.5, chance(k, 35) ** 2) * u,
    );
  }
  ctx.globalAlpha = 1;
  if (past !== null) flower(ctx, f, u, cx, own, dot, past);
  ctx.globalCompositeOperation = 'source-over';
  if (past !== null && f.message) quiet(ctx, f, 0.6 * smooth(unit(past / 450)));
  if (f.text !== '' || (past !== null && past < 1000)) numbers(ctx, f, u, alone, beat);
  // What is thrown up behind the label stays quiet.
  quietLabel(ctx, f, past === null ? 0.5 * near ** 2 : mix(0.5, 0.8, smooth(between(past, 400, 1000))));

  // In front of it all, out of focus, a few grains go by above and below the numbers.
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 22; i++) {
    const p = (t / mix(16_000, 30_000, chance(i, 40)) + chance(i, 41)) % 1;
    const low = i % 2 === 0;
    const y = low ? mix(0.8, 0.98, chance(i, 42)) : mix(0.03, 0.17, chance(i, 42));
    const r = mix(7, 26, chance(i, 43)) * u;
    const ink = clear(i % 5 === 0 ? '#5f8fe8' : '#ffa63a', 0.13 * Math.sin(Math.PI * p));
    lamp(ctx, ink, f.w * mix(-0.02, 1.02, low ? p : 1 - p), f.h * y + 20 * u * Math.sin(p * 9 + i), r);
  }
  ctx.globalCompositeOperation = 'source-over';
};

/** A warm light over the dust: a picture of the canvas's own size, for a new gradient in every frame is dear. */
const warmthOf = (f: ShowFrame, x: number, y: number, r: number): HTMLCanvasElement =>
  picture(`sparks ${[f.w, f.h, x, y, r].map(String).join(' ')}`, f.w, f.h, (ctx) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, '#e8791a');
    g.addColorStop(0.45, clear('#b4520f', 0.42));
    g.addColorStop(1, clear('#8a3a0a', 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, f.w, f.h);
  });
/** The one the flower opens in. */
const flowerWarmth = (f: ShowFrame): HTMLCanvasElement =>
  warmthOf(f, f.numbers.x + f.numbers.w / 2, f.h / 2, flowerSize(f) * 1.7);
function warmth(ctx: CanvasRenderingContext2D, pic: HTMLCanvasElement, a: number): void {
  ctx.globalAlpha = unit(a);
  ctx.drawImage(pic, 0, 0);
  ctx.globalAlpha = 1;
}

/** One number alone, as large as the picture bears. */
const bigOf = (f: ShowFrame): number => Math.min(f.numbers.h * 1.42, f.h * 0.88, f.numbers.w * 0.72);
/** How much one breathes out in its second, and how much larger it is as it comes. */
const [BREATH, COMES] = [0.03, 0.16];
function large(ctx: CanvasRenderingContext2D, f: ShowFrame, n: number): Cell[] {
  const middle = f.numbers.y + f.numbers.h / 2;
  const { y, h } = underLabel(ctx, f, { y: middle, h: bigOf(f) }, 0, 1 + BREATH);
  return numberAlone(f, n, h, middle - y);
}

/** The numbers, each lying still and shimmering, or on its way from one to the next. */
function numbers(ctx: CanvasRenderingContext2D, f: ShowFrame, u: number, alone: boolean, beat: number): void {
  const metal = metalFor(f);
  const { since, t, numbers: box } = f;
  const moving = Number.isFinite(since);
  const dot = dotter(ctx, dotsOf(metal));
  const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
  const big = bigOf(f);
  const width = digitWidth(ctx, f);
  const said = Math.ceil((f.left ?? 0) / 1000);
  // From the time to one large number, from second to second, and at zero back: the whole number changes.
  const all = alone || (f.past !== null && f.past < 1000 && since < 1000);
  const shown = alone ? large(ctx, f, said) : cells(f);
  if (moving && since > 500 && f.left !== null && f.left > 0 && f.left <= LAST_MS + 1000) {
    // The next number, and the flower a ring at a time, are made in the quiet half of a second: no beat waits for them.
    for (const cell of said > 1 ? large(ctx, f, said - 1) : cells(f))
      glyphOf(f, cell.ch, cell.h, metal, width);
    const ring = RINGS[said % RINGS.length];
    if (ring) ringOf(metalFor({ ...f, warn: null }), flowerSize(f), ring, said % RINGS.length);
    flowerWarmth(f);
  }

  const still = (cell: Cell, a: number, size: number) => {
    if (a <= 0) return;
    const { pics } = glyphOf(f, cell.ch, cell.h, metal, width);
    const [mx, my] = [cell.x + cell.w / 2, cell.y + cell.h / 2];
    // One that stands lies pixel on pixel: ten times as quick without a chip as one drawn a hair larger.
    const stands = Math.abs(size - 1) < 1e-6;
    const [w, h] = [ROOM_W * cell.h * size, ROOM_H * cell.h * size];
    pics.forEach((pic, i) => {
      // The two sheets of grains brighten in turn, and stir a little against each other while it moves.
      const wave = Math.sin(t / 620 + mx / (170 * u) + i * 2.6);
      ctx.globalAlpha = i === 0 ? a : a * (0.68 + 0.32 * wave);
      if (stands) {
        ctx.drawImage(pic, Math.round(mx - w / 2), Math.round(my - h / 2));
        return;
      }
      const stir = i === 0 ? 0 : 0.0016 * cell.h;
      const [ox, oy] = [Math.cos(t / 900 + i * 3) * stir, Math.sin(t / 700 + i * 3) * stir];
      ctx.drawImage(pic, mx - w / 2 + ox, my - h / 2 + oy, w, h);
    });
    ctx.globalAlpha = 1;
  };
  // One stands before the other has faded: two numbers over each other are none.
  const comes = (p: number): number => smooth(unit(p / 55));
  const goes = (p: number): number => 1 - unit(p / 55);
  if (!all) {
    for (const cell of shown) {
      const p = cell.changed ? since : Infinity;
      still(cell, comes(p), 1);
      if (cell.was !== '') still({ ...cell, ch: cell.was }, goes(p), 1);
      ctx.globalCompositeOperation = 'lighter';
      const g = glyphOf(f, cell.ch, cell.h, metal, width);
      const [mx, my] = [cell.x + cell.w / 2, cell.y + cell.h / 2];
      if (p < 450) {
        const before = cell.was === '' ? null : glyphOf(f, cell.was, cell.h, metal, width);
        for (let i = 0; i < GRAINS; i++) {
          const q = unit((p - 130 * chance(i, 50)) / 310);
          if (q >= 1) continue;
          const [bx, by] = lies(g, i, GRAINS);
          const [ax, ay] = before ? lies(before, i, GRAINS) : [bx * 2, by * 2];
          const e = smooth(q);
          const out = Math.sin(Math.PI * q) * mix(0.05, 0.3, chance(i, 51));
          const turn = chance(i, 52) * TURN + 3.4 * q;
          ctx.globalAlpha = unit(p / 40) * (1 - q ** 6);
          dot(
            i % 3,
            mx + (mix(ax, bx, e) + Math.cos(turn) * out) * cell.h,
            my + (mix(ay, by, e) + Math.sin(turn) * out) * cell.h,
            mix(3, 7.5, chance(i, 53) ** 2) * u,
          );
        }
      }
      ctx.globalAlpha = between(p, 60, 200);
      alive(dot, g, cell, t, u);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    return;
  }
  // Blown apart and gathered again. Every number stands solid within 150 ms; its grains are still coming home.
  const before = alone && said === LAST_MS / 1000 ? cells({ ...f, text: f.was }) : large(ctx, f, said + 1);
  const p = moving ? since : 1e9;
  const breath = alone ? 1 + BREATH * unit(p / 1000) - BREATH * smooth(between(p, 860, 1000)) : 1;
  ctx.globalCompositeOperation = 'lighter';
  if (beat > 0) {
    warmth(ctx, warmthOf(f, cx, cy, big * 1.2), 0.4 * beat);
    // The wave it sends through the dust of the galaxy.
    const wave = settle(p / 900);
    for (let i = 0; i < 260; i++) {
      const a = (i / 260) * TURN;
      const far = mix(0.35, 1.5, wave) * mix(0.86, 1.06, chance(i, 62)) * big;
      const [x, y] = [Math.cos(a) * far, Math.sin(a) * far * 0.46];
      ctx.globalAlpha = (1 - wave) * mix(0.5, 1, chance(i, 63));
      dot(i % 4, cx + x * 0.98 + y * 0.2, cy + y * 0.98 - x * 0.2, mix(4, 12, chance(i, 64) ** 2) * u);
    }
    ctx.globalAlpha = 1;
  }
  ctx.globalCompositeOperation = 'source-over';
  const laid = () => {
    for (const cell of shown) still(cell, comes(p), mix(1 + COMES, breath, settle(p / 240)));
    for (const cell of before) still(cell, goes(p), 1 + 0.12 * settle(p / 200));
  };
  if (p < 240) fromUnderLabel(ctx, f, laid);
  else laid();
  ctx.globalCompositeOperation = 'lighter';
  for (const cell of shown) {
    const g = glyphOf(f, cell.ch, cell.h, metal, width);
    const [mx, my] = [cell.x + cell.w / 2, cell.y + cell.h / 2];
    const n = Math.round(1100 / shown.length);
    for (let i = 0; i < n && p < 470; i++) {
      const q = unit((p - 110 * chance(i, 54)) / 340);
      if (q >= 1) continue;
      const [bx, by] = lies(g, i, n);
      const home = settle(q);
      const far = (1 - home) * mix(0.55, 1.7, chance(i, 55));
      const a = chance(i, 56) * TURN + 2.2 * home;
      ctx.globalAlpha = Math.min(1, q * 5) * (1 - q ** 6);
      dot(
        i % 3,
        mx + (bx + Math.cos(a) * far) * cell.h,
        my + (by + Math.sin(a) * far) * cell.h,
        mix(3, 8.5, chance(i, 57) ** 2) * u,
      );
    }
    ctx.globalAlpha = between(p, 60, 200);
    alive(dot, g, cell, t, u, alone ? 1.5 : 1);
  }
  for (const cell of before) {
    const g = glyphOf(f, cell.ch, cell.h, metal, width);
    const [mx, my] = [cell.x + cell.w / 2, cell.y + cell.h / 2];
    const n = Math.round(800 / before.length);
    for (let i = 0; i < n && p < 760; i++) {
      const q = unit(p / mix(380, 760, chance(i, 58)));
      if (q >= 1) continue;
      const [ax, ay] = lies(g, i, n);
      const a =
        Math.atan2(ay * cell.h + my - cy, ax * cell.h + mx - cx) + 0.7 * q + (chance(i, 59) - 0.5) * 0.5;
      const far = settle(q) * mix(0.25, 1.35, chance(i, 60)) * big;
      ctx.globalAlpha = 1 - q * q;
      dot(
        i % 4,
        mx + ax * cell.h + Math.cos(a) * far,
        my + ay * cell.h + Math.sin(a) * far + 60 * u * q * q,
        mix(3, 8, chance(i, 61) ** 2) * u * (1 - 0.5 * q),
      );
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** What makes a digit live between two seconds: stars that wink on it, and dust that the air takes from its edges. */
function alive(dot: Dot, g: Glyph, cell: Cell, t: number, u: number, more = 1): void {
  const [mx, my] = [cell.x + cell.w / 2, cell.y + cell.h / 2];
  const seed = Math.round(cell.x);
  for (let i = 0; i < 9 * more; i++) {
    const run = t / mix(700, 1500, chance(i, 70)) + chance(i + seed, 71);
    const k = Math.floor(run) * 61 + i + seed;
    const [x, y] = lies(g, Math.floor(chance(k, 72) * 1000), 1000);
    const bright = Math.sin(Math.PI * (run % 1)) ** 3;
    dot(STAR, mx + x * cell.h, my + y * cell.h, mix(12, 34, chance(k, 73)) * u * bright);
  }
  for (let i = 0; i < 34 * more; i++) {
    const run = t / mix(1500, 3200, chance(i, 74)) + chance(i + seed, 75);
    const p = run % 1;
    const k = Math.floor(run) * 67 + i + seed;
    const [x, y] = lies(g, Math.floor(chance(k, 76) * 1000), 1000);
    const drift = p * p * mix(40, 150, chance(k, 77)) * u;
    const r = mix(2, 5.5, chance(k, 78)) * u * Math.sin(Math.PI * p);
    dot(
      k % 3,
      mx + x * cell.h + drift + Math.sin(p * 6 + k) * 14 * u * p,
      my + y * cell.h - drift * 0.55 + Math.cos(p * 5 + k) * 12 * u * p,
      r,
    );
  }
}

/** Zero: the last number opens into a turning flower of light, ring after ring, which then sheds its dust. */
function flower(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  u: number,
  cx: number,
  metal: Metal,
  dot: Dot,
  past: number,
): void {
  const size = flowerSize(f);
  const my = f.h / 2;
  const turn = resting(past) / 5200;
  const calm = f.message ? 0.62 : 0.8;
  const strength = mix(1, calm, smooth(between(past, 1300, 2900)));
  warmth(ctx, flowerWarmth(f), 0.5 * settle(past / 260) * mix(1, 0.45, smooth(between(past, 400, 2600))));
  RINGS.forEach((ring, i) => {
    const p = between(past, 60 + i * 110, 760 + i * 130);
    if (p <= 0) return;
    ctx.save();
    ctx.translate(cx, my);
    ctx.rotate((i % 2 === 0 ? 1 : -1) * (turn + 1.5 * (1 - settle(p))));
    const open = mix(0.35, 1, settle(p));
    ctx.scale(open, open);
    // Light goes out through the rings, wave after wave.
    ctx.globalAlpha = smooth(p) * strength * (0.86 + 0.14 * Math.sin(f.t / 420 - i * 1.3));
    ctx.drawImage(ringOf(metal, size, ring, i), -size, -size);
    ctx.restore();
  });
  // The grains of the last number, on their way into the petals.
  const one = past < 1100 ? large(ctx, f, 1)[0] : undefined;
  const last = one && glyphOf(f, '1', one.h, metal, digitWidth(ctx, f));
  for (let i = 0; i < 1700 && one && last; i++) {
    const j = i % RINGS.length;
    const ring = RINGS[j];
    if (!ring) continue;
    const q = unit((past - j * 50 - 110 * chance(i, 80)) / mix(420, 800, chance(i, 81)));
    if (q >= 1) continue;
    const [x, y] = petal(ring, Math.floor(chance(i, 82) * ring.n), chance(i, 83));
    const e = settle(q);
    const a = (j % 2 === 0 ? 1 : -1) * (turn - 1.9 * (1 - e));
    const [ox, oy] = lies(last, i, 1700);
    const [tx, ty] = [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
    ctx.globalAlpha = 1 - q ** 4;
    dot(
      i % 3,
      mix(cx + ox * one.h, cx + tx * size, e),
      mix(one.y + one.h * (0.5 + oy), my + ty * size, e),
      mix(4, 13, chance(i, 85) ** 2) * u,
    );
  }
  // Dust, sinking from it.
  const fallen = resting(past);
  for (let i = 0; i < 560; i++) {
    const age = fallen - mix(700, 2300, chance(i, 86));
    if (age <= 0) continue;
    const a = chance(i, 87) * TURN;
    const r = size * mix(0.4, 1.5, chance(i, 88));
    const s = age / 1000;
    const x = cx + Math.cos(a) * r * 1.25 + Math.sin(s * 2 + i) * 22 * u;
    const y = my + Math.sin(a) * r * 0.8 + s * mix(50, 150, chance(i, 89)) * u;
    ctx.globalAlpha = Math.min(1, s * 2.5) * (0.55 + 0.45 * Math.sin(f.t / 260 + i * 2.1));
    dot(i % 7 === 0 ? STAR : i % 4, x, y, mix(4, i % 7 === 0 ? 22 : 11, chance(i, 90) ** 2) * u);
  }
  ctx.globalAlpha = 1;
}
