import type { Box, DrawShow, ShowFrame } from '../frame';
import {
  between,
  type Cell,
  cells,
  chance,
  clear,
  fontOf,
  glow,
  light,
  type Metal,
  metalFill,
  metalFor,
  mix,
  picture,
  put,
  settle,
  smooth,
  tone,
  unit,
} from '../kit';

/*
 * Flip board: a split-flap clock in a gold case with lamps round it, before a wall of small black flaps whose gold studs
 * travel outward, a row a second, as a slow light passes. The last ten seconds are one great flap; at zero the whole
 * wall turns over, from the middle out, into a golden sun.
 */

type Ctx = CanvasRenderingContext2D;
type Picture = HTMLCanvasElement;
type Line = [x0: number, y0: number, x1: number, y1: number];

/** The kit's store of pictures made once, under this drawing's own names. */
const card: typeof picture = (name, w, h, draw) => picture(`flaps|${name}`, w, h, draw);

/** Colours along a line, each at its place, 0 to 1. */
function ramp(ctx: Ctx, line: Line, ...inks: (readonly [at: number, ink: string])[]): CanvasGradient {
  const g = ctx.createLinearGradient(...line);
  for (const [at, ink] of inks) g.addColorStop(at, ink);
  return g;
}
const black = (a: number): string => clear('#000000', a);
const warm = (a: number): string => clear('#ffeec8', a);
const boxMix = (a: Box, b: Box, p: number): Box => ({
  x: mix(a.x, b.x, p),
  y: mix(a.y, b.y, p),
  w: mix(a.w, b.w, p),
  h: mix(a.h, b.h, p),
});
const grown = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + 2 * by, h: b.h + 2 * by });

// ---- the clock's flaps -----------------------------------------------------------------------------

/** A flap falls for this long, then bounces a little; every bounce is over at LANDED. */
const FALL = 180;
const LANDED = 440;
/** It leans this far before it is let go (radians), so what is to come shows a moment before. */
const LEAN = 0.13;

/** Where a flap stands `ms` after it was let go: 0 up, PI down. */
function fallen(ms: number, lean: number, weight = 1): number {
  if (ms <= 0) return lean * between(ms, -150, 0) ** 2;
  if (ms < FALL) return mix(lean, Math.PI, (ms / FALL) ** 1.7);
  const after = ms - FALL;
  return Math.PI - 0.3 * weight * Math.exp(-after / 62) * Math.abs(Math.sin((Math.PI * after) / 92));
}

/** One card of the clock: two black lacquer flaps, what is written on them cut at the hinge. */
function cardOf(f: ShowFrame, text: string, w: number, h: number): Picture {
  const c = f.warn ?? f.color;
  const ink = c
    ? [tone(c, 0.7), tone(c, 0.2), c, tone(c, -0.2)]
    : ['#fffdf4', '#ffe9b8', '#f8d78e', '#dba94c'];
  const name = `${text}|${String(Math.round(w))}|${String(Math.round(h))}|${String(c)}|${f.font}`;
  return card(name, w, h, (ctx, W, H) => {
    for (const up of [true, false]) cardHalf(ctx, f, text, W, H, up, up ? ink.slice(0, 2) : ink.slice(2));
  });
}
function cardHalf(
  ctx: Ctx,
  f: ShowFrame,
  text: string,
  W: number,
  H: number,
  up: boolean,
  ink: string[],
): void {
  const half = H / 2;
  const slit = Math.max(0.75, H * 0.004);
  const [y, tall, r] = [up ? 0 : half + slit, half - slit, H * 0.05];
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, y, W, tall, up ? [r, r, r * 0.3, r * 0.3] : [r * 0.3, r * 0.3, r, r]);
  ctx.clip();
  const lacquer = up ? ['#3a3740', '#211f26', '#121116'] : ['#24222a', '#151419', '#0b0a0e'];
  ctx.fillStyle = ramp(ctx, [0, y, 0, y + tall], ...lacquer.map((l, i) => [i / 2, l] as const));
  ctx.fillRect(0, y, W, tall);
  // The grain of the lacquer: fine strokes along the flap.
  for (let i = 0; i < 220; i++) {
    ctx.fillStyle = i % 2 === 0 ? warm(0.022) : black(0.09);
    const long = W * mix(0.15, 0.7, chance(i, 1));
    ctx.fillRect(W * chance(i, 2) - long / 2, y + tall * chance(i, 3), long, Math.max(0.6, H * 0.002));
  }
  // The numbers, a little deep in it. Wider than the flap they are drawn narrower; a clock's letters ("PM") smaller.
  ctx.font = fontOf(f, H);
  const letter = /\p{L}/u.test(text);
  const fit = Math.min(1, (W * 0.9) / Math.max(1, ctx.measureText(letter ? 'M' : text).width));
  ctx.translate(W / 2, half);
  ctx.scale(fit, letter ? fit : 1);
  const write = (style: string | CanvasGradient, down: number) => {
    ctx.fillStyle = style;
    put(ctx, text, { x: -W / 2, y: -half + down * H, w: W, h: H });
  };
  write(black(0.85), 0.009);
  write(clear('#ffffff', 0.55), -0.0035);
  const [from, to] = up ? [-0.36 * H, 0] : [0, 0.36 * H];
  write(ramp(ctx, [0, from, 0, to], [0, ink[0] ?? ''], [1, ink[1] ?? '']), 0);
  ctx.restore();
  // Its edge catches the light above, and turns from it below.
  ctx.fillStyle = warm(up ? 0.4 : 0.13);
  ctx.fillRect(r, y, W - 2 * r, Math.max(1, H * 0.003));
}

/** A card in its place, a flap on its way from what was to what is: `angle` 0 to PI; `pin`, the hinge's gold pins. */
function drawCard(
  ctx: Ctx,
  from: Picture,
  to: Picture,
  b: Box,
  angle: number,
  gilt: string,
  pin: Picture,
): void {
  const half = b.h / 2;
  const hinge = b.y + half;
  const [W, H] = [to.width, to.height / 2];
  ctx.drawImage(to, 0, 0, W, H, b.x, b.y, b.w, half);
  ctx.drawImage(from, 0, H, W, H, b.x, hinge, b.w, half);
  const r = Math.max(1, b.h * 0.02);
  for (const x of [b.x, b.x + b.w]) ctx.drawImage(pin, x - r, hinge - r, 2 * r, 2 * r);
  if (angle <= 0) return;
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  // What it opens lies in its shade at first; what it falls towards darkens as it comes.
  ctx.fillStyle = black(0.55 * cos);
  ctx.fillRect(b.x, b.y, b.w, half * 0.99);
  const reach = half * unit(cos > 0 ? 0.12 + 0.8 * sin : 1);
  const depth = 0.8 * Math.min(1, 2 * sin);
  ctx.fillStyle = ramp(
    ctx,
    [0, hinge, 0, hinge + reach],
    [0, black(depth)],
    [0.82, black(0.62 * sin)],
    [1, black(0)],
  );
  ctx.fillRect(b.x, hinge, b.w, reach);
  // The flap itself, in thin slices: seen from a little above, what comes nearer is wider.
  const at = (along: number): [y: number, near: number] => {
    const near = 1 / (1 - (along * sin) / 4.4);
    return [hinge + half * (0.45 * (near - 1) - along * cos * near), near];
  };
  const [far, wide] = at(1);
  const front = far < hinge;
  const out = (b.w * (wide - 1)) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(b.x, hinge);
  ctx.lineTo(b.x + b.w, hinge);
  ctx.lineTo(b.x + b.w + out, far);
  ctx.lineTo(b.x - out, far);
  ctx.clip();
  const slices = Math.max(6, Math.min(30, Math.round(half / 11)));
  const tall = H / slices;
  for (let i = 0; i < slices; i++) {
    const [y0] = at(i / slices);
    const [y1, near] = at((i + 1) / slices);
    const [x, w] = [b.x - (b.w * (near - 1)) / 2, b.w * near];
    // A little of the next slice too, so no seam shows, at the same scale, so no edge steps.
    const high = Math.max(0.05, Math.abs(y1 - y0));
    const deep = tall * (1 + 0.6 / high);
    if (front) ctx.drawImage(from, 0, H - (i + 1) * tall, W, deep, x, y1, w, high + 0.6);
    else ctx.drawImage(to, 0, H + i * tall, W, deep, x, y0, w, high + 0.6);
  }
  // It darkens as it turns from the light, and gleams as its back comes up into it.
  const [near, end] = front ? [black(0.6 * sin), black(0.85 * sin)] : [warm(0), warm(0.5 * sin)];
  ctx.fillStyle = ramp(ctx, [0, hinge, 0, far], [0, near], [1, end]);
  ctx.fillRect(b.x - out, Math.min(hinge, far), b.w + 2 * out, Math.abs(far - hinge));
  ctx.restore();
  ctx.fillStyle = gilt;
  const thick = Math.max(1, half * 0.022 * wide * sin);
  ctx.fillRect(b.x - out, far - thick / 2, b.w + 2 * out, thick);
}

// ---- the gold case ---------------------------------------------------------------------------------

/** A closed path round a box with round corners, from the middle of its top, clockwise. */
function round(ctx: Ctx, b: Box, inset: number, r: number): void {
  const [x, y, X, Y] = [b.x + inset, b.y + inset, b.x + b.w - inset, b.y + b.h - inset];
  const c = Math.max(0, r - inset);
  ctx.beginPath();
  ctx.moveTo((x + X) / 2, y);
  ctx.arcTo(X, y, X, Y, c);
  ctx.arcTo(X, Y, x, Y, c);
  ctx.arcTo(x, Y, x, y, c);
  ctx.arcTo(x, y, X, y, c);
  ctx.closePath();
}

/** Lamps round the case: those alight are the time left. */
const LAMPS = 80;

/** The case round `b`, `p` wide, its polish sliding round it with `turn`, `lit` (0 to 1) of its lamps alight. */
function drawCase(ctx: Ctx, b: Box, p: number, metal: Metal, turn: number, lit: number): void {
  const o = grown(b, p);
  const r = p * 1.25;
  const polish = (from: number) => {
    const g = ctx.createConicGradient(from % (2 * Math.PI), o.x + o.w / 2, o.y + o.h / 2);
    const inks = [3, 1, 0, 2, 3, 4, 3, 1, 0, 1, 3, 4, 3];
    inks.forEach((m, i) => {
      g.addColorStop(i / 12, metal[m] ?? metal[1]);
    });
    return g;
  };
  round(ctx, o, 0, r);
  ctx.fillStyle = metalFill(ctx, metal, o.y, o.h);
  ctx.fill();
  // Two bevels, one falling outward and one inward, between them a satin band, and fine lines where they meet.
  const ring = (inset: number, w: number, ink: string | CanvasGradient) => {
    round(ctx, o, inset * p, r);
    ctx.lineWidth = Math.max(0.75, w * p);
    ctx.strokeStyle = ink;
    ctx.stroke();
  };
  ring(0.14, 0.28, polish(turn));
  ring(0.5, 0.44, clear(metal[4], 0.62));
  ring(0.3, 0.035, clear(metal[0], 0.9));
  ring(0.71, 0.035, clear(metal[4], 0.9));
  ring(0.86, 0.26, polish(turn + 2.4));
  ring(0.02, 0.04, clear(metal[0], 0.8));
  round(ctx, o, p, r);
  ctx.fillStyle = ramp(ctx, [0, b.y, 0, b.y + b.h], [0, '#020203'], [0.2, '#19171f'], [1, '#2c2421']);
  ctx.fill();
  // The lamps are the round ends of a dashed line.
  const step = (2 * (o.w + o.h - 2 * p) - (8 - 2 * Math.PI) * (r - 0.5 * p)) / LAMPS;
  const lamps = (n: number, w: number, ink: string, up = 0) => {
    if (n <= 0) return;
    ctx.save();
    ctx.translate(-up, -up);
    round(ctx, o, 0.5 * p, r);
    ctx.lineCap = 'round';
    ctx.setLineDash(Array.from({ length: n }, (_, i) => [0, i === n - 1 ? 2 * LAMPS * step : step]).flat());
    ctx.lineWidth = w * p;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.restore();
  };
  const n = Math.round(unit(lit) * LAMPS);
  lamps(LAMPS, 0.25, clear('#0a0603', 0.85));
  lamps(LAMPS, 0.18, metal[4]);
  lamps(n, 0.36, clear(metal[1], 0.28));
  lamps(n, 0.21, metal[1]);
  lamps(n, 0.1, '#fffbe8', 0.03 * p);
}

/** The turn of lamps: the time left, then the last minute alone, then the last ten seconds, each filling again. */
function lampsLit(f: ShowFrame): number {
  const { left } = f;
  if (left === null || left <= 0) return 1;
  const last = left <= 10_000 ? 10_000 : left <= 60_000 ? 60_000 : null;
  return last === null ? f.share : Math.min(left / last, Math.max(f.share, (last - left) / 700));
}

// ---- the wall of small flaps -----------------------------------------------------------------------

interface Tile extends Box {
  /** Which row round the middle it is in, and how much of it is seen: the wall fades before the picture's edge. */
  ring: number;
  a: number;
}

/** The small flaps, about 430 of them. */
function tilesOf(f: ShowFrame, cx: number, cy: number): Tile[] {
  const h = Math.max(6, Math.round(Math.sqrt((f.w * f.h) / 430 / 0.78)));
  const w = Math.max(5, Math.round(h * 0.78));
  const [I, J] = [Math.ceil(f.w / 2 / w), Math.ceil(Math.max(cy, f.h - cy) / h)];
  const all: Tile[] = [];
  for (let j = -J; j <= J; j++)
    for (let i = -I; i <= I; i++) {
      const [x, y] = [Math.round(cx + (i - 0.5) * w), Math.round(cy + (j - 0.5) * h)];
      const [dx, dy] = [(2 * x + w) / f.w - 1, (2 * y + h) / f.h - 1];
      const a = 1 - smooth(between((dx ** 4 + dy ** 4) ** 0.25, 0.42, 1));
      if (a > 0.02) all.push({ x, y, w, h, ring: Math.abs(i) + Math.abs(j), a });
    }
  return all;
}

/** The wall with one face up on every flap: black lacquer, a gold stud, or its piece of the sun. */
function wallOf(
  f: ShowFrame,
  tiles: Tile[],
  metal: Metal,
  face: 'night' | 'gold' | 'sun',
  cy: number,
): Picture {
  const name = `${String(f.w)}|${String(f.h)}|${String(cy)}|${metal[1]}`;
  return card(`wall|${face}|${name}`, f.w, f.h, (ctx, W, H) => {
    const art =
      face === 'sun'
        ? card(`wall|art|${name}`, W, H, (c) => {
            drawSun(c, W, H, cy, metal);
          })
        : null;
    for (const t of tiles) {
      const b = grown(t, -Math.max(0.5, t.h * 0.014));
      const mid = t.y + t.h / 2;
      ctx.globalAlpha = t.a;
      if (art) ctx.drawImage(art, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h);
      else drawStud(ctx, b, metal, face === 'gold');
      // The upper flap leans to the light, the lower one away; the hinge is between them.
      ctx.fillStyle = warm(0.14);
      ctx.fillRect(b.x, b.y, b.w, Math.max(0.6, t.h * 0.014));
      ctx.fillStyle = black(0.18);
      ctx.fillRect(b.x, mid, b.w, b.h / 2);
      ctx.fillStyle = black(0.75);
      ctx.fillRect(b.x, mid - Math.max(0.4, t.h * 0.01), b.w, Math.max(0.8, t.h * 0.02));
    }
  });
}

/** Black lacquer with a lozenge: a fine gold line let into it, or a stud with four faces, lit from the top left. */
function drawStud(ctx: Ctx, b: Box, metal: Metal, gold: boolean): void {
  const inks = ['#2b272c', '#131116', '#1a171c', '#070609'];
  ctx.fillStyle = ramp(
    ctx,
    [0, b.y, 0, b.y + b.h],
    ...inks.map((ink, i) => [[0, 0.5, 0.5, 1][i] ?? 1, ink] as const),
  );
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, b.h * 0.06);
  ctx.fill();
  const [mx, my] = [b.x + b.w / 2, b.y + b.h / 2];
  [metal[0], metal[1], metal[4], metal[3]].forEach((ink, i) => {
    ctx.beginPath();
    ctx.moveTo(mx + b.w * (i % 3 === 0 ? -0.43 : 0.43), my);
    ctx.lineTo(mx, my + b.h * (i < 2 ? -0.43 : 0.43));
    if (gold) ctx.lineTo(mx, my);
    ctx.fillStyle = ink;
    ctx.strokeStyle = clear(metal[3], 0.34);
    ctx.lineWidth = Math.max(0.5, b.h * 0.012);
    if (gold) ctx.fill();
    else ctx.stroke();
  });
}

/** The sun the wall turns into: rays cut like gems, each with a light side and a dark one. */
function drawSun(ctx: Ctx, W: number, H: number, cy: number, metal: Metal): void {
  const S = Math.min(W, H);
  const sky = ctx.createRadialGradient(W / 2, cy, S * 0.1, W / 2, cy, Math.max(W, H) * 0.56);
  sky.addColorStop(0, '#7a4a10');
  sky.addColorStop(0.45, '#3a2510');
  sky.addColorStop(1, '#120d0a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  /** `n` rays from the middle to `long`, widest (`w`) at `belly`, shares of the picture's height. */
  const rays = (
    n: number,
    off: number,
    belly: number,
    long: number,
    w: number,
    on: string,
    shade: string,
  ) => {
    for (let i = 0; i < 2 * n; i++) {
      const [a, side] = [((Math.floor(i / 2) + off) / n) * 2 * Math.PI, i % 2 === 0 ? w : -w];
      const [cos, sin] = [Math.cos(a) * S, Math.sin(a) * S];
      const lit = side * (cos + 0.6 * sin) < 0;
      const ink = lit ? on : shade;
      const end: Line = [W / 2 + 0.1 * cos, cy + 0.1 * sin, W / 2 + long * cos, cy + long * sin];
      ctx.fillStyle = ramp(ctx, end, [0, ink], [1, tone(ink, lit ? -0.12 : -0.3)]);
      ctx.beginPath();
      ctx.moveTo(end[0], end[1]);
      ctx.lineTo(W / 2 + belly * cos - side * sin, cy + belly * sin + side * cos);
      ctx.lineTo(end[2], end[3]);
      ctx.fill();
    }
  };
  rays(48, 0.5, 0.5, 1.15, 0.018, metal[3], metal[4]);
  rays(24, 0.5, 0.42, 0.78, 0.036, metal[1], metal[4]);
  rays(24, 0, 0.4, 1, 0.032, metal[0], metal[3]);
  rays(12, 0, 0.3, 0.62, 0.05, tone(metal[0], 0.2), metal[1]);
}

/** A face of the wall, as strongly as it shows on a flap. */
interface Face {
  of: Picture;
  a: number;
}
function drawTile(ctx: Ctx, t: Tile, s: Face): void {
  ctx.globalAlpha = s.a;
  ctx.drawImage(s.of, t.x, t.y, t.w, t.h, t.x, t.y, t.w, t.h);
}
/** A small flap turning from one face to another, `p` 0 to 1. */
function turnTile(ctx: Ctx, t: Tile, from: Face, to: Face, p: number): void {
  const half = t.h / 2;
  const mid = t.y + half;
  const cos = Math.cos(Math.PI * p ** 1.5);
  const part = (s: Face, up: boolean, tall: number) => {
    ctx.globalAlpha = s.a;
    ctx.drawImage(s.of, t.x, up ? t.y : mid, t.w, half, t.x, up ? mid - tall : mid, t.w, tall);
  };
  const [up, tall] = [cos > 0, half * Math.abs(cos)];
  part(to, true, half);
  part(from, false, half);
  part(up ? from : to, up, tall);
  // Dark as it turns away, a gleam as its back comes up.
  ctx.globalAlpha = t.a * (up ? 0.6 : 0.35) * (1 - Math.abs(cos));
  ctx.fillStyle = up ? '#000000' : '#fff0cc';
  ctx.fillRect(t.x, up ? mid - tall : mid, t.w, tall);
}

/** One row in four is gold, one in three in the last ten seconds. */
const isGold = (ring: number, second: number): boolean => (ring + second) % (second > 10 ? 4 : 3) === 0;

function drawWall(ctx: Ctx, f: ShowFrame, metal: Metal, cx: number, cy: number): void {
  const { left, past, t: time } = f;
  const tiles = tilesOf(f, cx, cy);
  const night: Face = { of: wallOf(f, tiles, metal, 'night', cy), a: 1 };
  const gold: Face = { of: wallOf(f, tiles, metal, 'gold', cy), a: 1 };
  // A slow light passes over the wall: gold wakes as it comes and sleeps behind it.
  const passes = ((time / 9000 + 0.5) % 1) * 2.1 - 0.7;
  const near = left === null ? 0 : 0.12 * between(left, 60_000, 0) + 0.1 * between(left, 10_000, 0);
  const goldOn = (t: Tile): Face => {
    const away = ((t.x + 0.45 * t.y) / f.w - passes) / 0.17;
    return { of: gold.of, a: 0.3 + near + 0.5 * Math.exp(-(away ** 2)) };
  };
  ctx.drawImage(night.of, 0, 0);
  if (past === null) {
    // The second that stands, and for how long it has: a clock's rows walk on by themselves, slower.
    const slow = left === null ? 2 : 1;
    const second = left === null ? 1e6 - Math.floor(time / 2000) : Math.ceil(left / 1000);
    const stood = left === null ? time % 2000 : second * 1000 - left;
    const ms = left === null || Number.isFinite(f.since) ? stood / slow : Infinity;
    for (const t of tiles) {
      const [was, is] = [isGold(t.ring, second + 1), isGold(t.ring, second)];
      const p = (ms - t.ring * (second <= 10 ? 23 : 30)) / 330;
      if (was !== is && p > 0 && p < 1) turnTile(ctx, t, was ? goldOn(t) : night, is ? goldOn(t) : night, p);
      else if (p <= 0 ? was : is) drawTile(ctx, t, goldOn(t));
    }
  } else if (past > 1700) ctx.drawImage(wallOf(f, tiles, metal, 'sun', cy), 0, 0);
  else {
    // Each runs through three faces, the sun the last: a wave from the middle out.
    const sun = { of: wallOf(f, tiles, metal, 'sun', cy), a: 1 };
    for (const t of tiles) {
      const faces = [isGold(t.ring, 1) ? goldOn(t) : night, night, { of: gold.of, a: 0.95 }, sun];
      const at = (past - FALL - t.ring * 36) / 165;
      const n = Math.floor(at);
      const [from, to] = [faces[Math.max(0, n)] ?? sun, faces[n + 1] ?? sun];
      if (at > 0 && n < 3) turnTile(ctx, t, from, to, at - n);
      else if (from !== night) drawTile(ctx, t, from);
    }
  }
  // The same light on the lacquer, and at zero beams going slowly round the sun: on the flaps only.
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-atop';
  const shown = past === null ? 0 : smooth(between(past, 1100, 2000));
  const band: Line = [(passes - 0.24) * f.w, 0, (passes + 0.17) * f.w, 0.18 * f.w];
  ctx.fillStyle = ramp(ctx, band, [0, warm(0)], [0.5, warm(0.12 * (1 - shown))], [1, warm(0)]);
  ctx.fillRect(0, 0, f.w, f.h);
  if (shown > 0) {
    const beams = ctx.createConicGradient((time / 5200) % (2 * Math.PI), cx, cy);
    for (let i = 0; i <= 10; i++) beams.addColorStop(i / 10, warm(i % 2 === 0 ? 0 : 0.3 * shown));
    ctx.fillStyle = beams;
    ctx.fillRect(0, 0, f.w, f.h);
  }
  ctx.globalCompositeOperation = 'source-over';
  // Glints on the rays, each opening and closing in its own time.
  for (let i = 0; i < 14 && shown > 0; i++) {
    const [a, far] = [((Math.floor(i * 1.72) % 24) / 12) * Math.PI, mix(0.27, 0.42, chance(i, 5))];
    ctx.globalAlpha = shown * Math.sin(time / mix(700, 1300, chance(i, 6)) + 9 * chance(i, 7)) ** 2;
    const r = Math.min(f.w, f.h) * 0.055 * ctx.globalAlpha;
    const [x, y] = [cx + f.w * far * Math.cos(a), cy + f.h * far * Math.sin(a)];
    ctx.drawImage(glintOf(), x - r, y - r, 2 * r, 2 * r);
  }
  ctx.globalAlpha = 1;
}

// ---- small things made once ------------------------------------------------------------------------

/** A round gold stud: the pins of the hinges and the colon. */
const studOf = (metal: Metal): Picture =>
  card(`stud|${metal[1]}`, 96, 96, (ctx) => {
    const g = ctx.createRadialGradient(36, 30, 2, 48, 48, 46);
    [metal[0], metal[1], metal[3], metal[4], '#1a0f04'].forEach((ink, i) => {
      g.addColorStop([0, 0.3, 0.62, 0.9, 1][i] ?? 1, ink);
    });
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(48, 48, 46, 0, 2 * Math.PI);
    ctx.fill();
  });
/** A star of light with four points. */
const glintOf = (): Picture =>
  card('glint', 128, 128, (ctx) => {
    ctx.fillStyle = '#fffbea';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const [r, a] = [i % 2 === 0 ? 62 : 7, (i * Math.PI) / 4];
      ctx.lineTo(64 + r * Math.cos(a), 64 + r * Math.sin(a));
    }
    ctx.fill();
    ctx.drawImage(light('#ffe9b0'), 24, 24, 80, 80);
  });
/** A soft round shadow. */
const shadeOf = (): Picture =>
  card('shade', 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 20, 64, 64, 64);
    g.addColorStop(0, clear('#020308', 0.95));
    g.addColorStop(0.55, clear('#020308', 0.7));
    g.addColorStop(1, clear('#020308', 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });

/** Gold dust breathed out at both ends of a hinge, `ms` after the flap landed. */
function dust(ctx: Ctx, b: Box, ms: number, n: number, salt: number, ink: string): void {
  if (ms <= 0 || ms > 1100) return;
  const s = ms / 1000;
  for (let i = 0; i < n; i++) {
    const out = (1 - Math.exp(-3.2 * s)) * b.h * mix(0.1, 0.62, chance(i, salt) ** 1.6);
    const x = i % 2 === 0 ? b.x - out : b.x + b.w + out;
    const y = b.y + b.h * (0.5 + mix(-0.34, 0.12, chance(i, salt + 1)) * s + 0.22 * s * s);
    const r = b.h * mix(0.008, 0.034, chance(i, salt + 3) ** 2);
    glow(ctx, ink, x, y, r, 1.2 * (1 - s / mix(0.45, 1.05, chance(i, salt + 2))));
  }
}

// ---- the show --------------------------------------------------------------------------------------

/** The case takes this long to its new width when the time has a card fewer or more. */
const GLIDE = 380;
/** Room between the cards, a share of their height. */
const GAP = 0.1;

/** The box round these cards. */
function around(cards: Cell[]): Box | null {
  const [a, z] = [cards[0], cards[cards.length - 1]];
  return a && z ? { x: a.x, y: a.y, w: z.x + z.w - a.x, h: a.h } : null;
}

/**
 * The cards of the time and the box the case goes round. As 10:00 turns to 9:59 the cards glide to their new places,
 * and the one no longer needed turns to an empty card and goes under the edge of the case: "0:00" never stands there.
 * A card more comes the same way.
 */
export const flapsTime = (f: ShowFrame): Cell[] => cells(f, f.numbers, GAP);
function cardsOf(f: ShowFrame): { cards: Cell[]; about: Box; full: number } {
  const now = flapsTime(f);
  const old = f.since < GLIDE ? flapsTime({ ...f, text: f.was }) : [];
  const [is, was] = [around(now), around(old)];
  const full = is?.h ?? f.numbers.h;
  if (!is || !was || old.length === now.length) return { cards: now, about: is ?? f.numbers, full };
  const fewer = old.length > now.length;
  const [long, short] = fewer ? [old, now] : [now, old];
  const [more, r] = [long.length - short.length, fewer ? is.h / was.h : was.h / is.h];
  const [edge, from] = [fewer ? is : was, long[more]?.x ?? 0];
  // Not before the cards have turned: else what leaves would be gone while the old time still stands.
  const p = smooth(between(f.since, 80, GLIDE));
  const cards = long.map((c, i): Cell => {
    // Where it stands among the fewer cards; the one they do not have, beside their first.
    const at = short[i - more] ?? { x: edge.x - (from - c.x) * r, y: edge.y, w: c.w * r, h: c.h * r };
    const [ch, before] = [now[i - long.length + now.length]?.ch, old[i - long.length + old.length]?.ch];
    const box = boxMix(c, at, fewer ? p : 1 - p);
    return { ...box, ch: ch ?? ' ', was: before ?? ' ', changed: ch !== before };
  });
  return { cards, about: boxMix(was, is, p), full };
}

export const flaps: DrawShow = (ctx, f) => {
  const { left, past } = f;
  const metal = metalFor(f);
  const [cx, cy] = [f.w / 2, f.numbers.y + f.numbers.h / 2];
  const runs = Number.isFinite(f.since);
  drawWall(ctx, f, metal, cx, cy);
  const shade = shadeOf();
  if (past !== null && cy / f.h > 0.525) {
    // A label stands above: the sun is quiet behind its words.
    ctx.globalAlpha = 0.72 * smooth(between(past, 700, 1300));
    ctx.drawImage(shade, 0.12 * f.w, -0.05 * f.h, 0.76 * f.w, 0.31 * f.h);
    ctx.globalAlpha = 1;
  }

  // The clock: a card for each character, and the case round them. The last ten seconds stand on one great card; so
  // does 0:00, smaller, in the middle of the sun.
  const { cards: cs, about, full } = cardsOf(f);
  const h = cs[0]?.h ?? f.numbers.h;
  const zero = past !== null && !/[1-9]/u.test(f.text);
  const alone = zero ? 0 : left !== null && left > 0 && left <= 10_000 ? Math.ceil(left / 1000) : null;
  const tall = Math.min(f.numbers.h * 1.3, f.numbers.w / 1.36, 1.5 * Math.min(cy, f.h - cy));
  const great = tall * (past === null ? 1 : 1 - 0.4 * smooth(between(past, 500, 1500)));
  const plate: Box = { x: cx - 0.6 * great, y: cy - great / 2, w: 1.2 * great, h: great };
  let opened = 0;
  if (alone !== null) opened = zero || !runs || left === null ? 1 : settle((10_000 - left) / 460);
  else if (past !== null) opened = 1 - settle((past - 1000) / 450);
  const b = boxMix(grown(about, 0.08 * h), grown(plate, 0.035 * great), opened);
  const p = 0.1 * mix(h, great, opened);
  // At a message the case leaves the middle: its last flap falls, and it goes back into the wall, clear of the label.
  const gone = f.text === '' ? between(past ?? Infinity, 120, 440) : 0;

  // Each landing is felt: the case gives, and the warm light behind it breathes.
  const turned = zero && runs ? past : f.since;
  const landed = turned - FALL;
  const beat = landed < 0 ? between(landed, -60, 0) : Math.exp(-landed / 300);
  const jolt = landed > 0 && landed < 400 ? Math.exp(-landed / 70) * Math.sin(landed / 16) : 0;
  const near = left === null ? 0 : between(left, 60_000, 0);
  const strong = 0.3 + 0.25 * near + (alone === null ? 0 : 0.2 * beat);
  if (f.message) {
    // The message's place: calm and dark, the sun shining round it.
    ctx.globalAlpha = 0.5 + 0.5 * gone;
    ctx.drawImage(shade, 0, cy - f.h * 0.36, f.w, f.h * 0.72);
  }
  if (gone >= 1) return;
  ctx.globalAlpha = 1 - gone;
  glow(ctx, metal[3], cx, cy, b.h * (1.15 + 0.3 * near), strong);
  ctx.drawImage(shade, b.x - 0.32 * b.w, b.y - 0.28 * b.h, b.w * 1.64, b.h * 1.72);
  const size = (1 + (alone === null ? 0.004 : 0.018) * beat) * (1 - 0.24 * gone ** 1.5);
  ctx.translate(cx, cy + jolt * (alone === null ? 0.004 : 0.012) * b.h);
  ctx.scale(size, size);
  ctx.translate(-cx, -cy);
  drawCase(ctx, b, p, metal, f.t / 4000, lampsLit(f));

  const pin = studOf(metal);
  const weight = alone === null ? 1 : 1.6 - 0.05 * alone;
  const lean = left === null ? 0 : LEAN;
  const toNext = left === null || left <= 0 || !runs ? Infinity : ((left - 1) % 1000) + 1;
  /** A card (made at `w` by `h`) of what stands, on its way from what stood, or leaning towards what comes. */
  const show = (
    box: Box,
    was: string,
    is: string,
    next: string | null,
    ms: number,
    w = box.w,
    tallness = box.h,
  ) => {
    const at = (text: string) => cardOf(f, text, w, tallness);
    // (Going, it would let what lies under a landed flap through.)
    if (was !== is && ms < (gone > 0 ? FALL : LANDED))
      drawCard(ctx, at(was), at(is), box, fallen(ms, lean, weight), metal[1], pin);
    else if (next !== null && toNext < 150)
      drawCard(ctx, at(is), at(next), box, fallen(-toNext, lean), metal[1], pin);
    else drawCard(ctx, at(is), at(is), box, 0, metal[1], pin);
  };
  if (opened < 1) {
    ctx.save();
    round(ctx, b, 0, 0.3 * p);
    ctx.clip();
    if (alone !== null) ctx.globalAlpha *= 1 - unit(opened * 1.6);
    cs.forEach((cell, i) => {
      const end = cs.length - 1 - i;
      if (cell.ch === ':' || cell.was === ':')
        for (const side of [-0.17, 0.17]) {
          const r = 0.052 * h;
          ctx.drawImage(pin, cell.x + cell.w / 2 - r, cy + side * h - r, 2 * r, 2 * r);
        }
      else if ((cell.ch.trim() !== '' || cell.changed) && (alone === null || end > 1)) {
        const box = { x: cell.x - 0.04 * h, y: cell.y, w: cell.w + 0.08 * h, h };
        const next = end === 0 && toNext < 150 ? String((Number(cell.ch) + 9) % 10) : null;
        // The tens and the minutes a moment after the seconds.
        show(
          box,
          cell.changed ? cell.was : cell.ch,
          cell.ch,
          next,
          f.since - end * 14,
          (box.w * full) / h,
          full,
        );
      }
    });
    ctx.restore();
  }
  if (alone !== null) {
    const box = boxMix(around(cs.slice(-2)) ?? f.numbers, plate, opened);
    const text = f.text === '' ? '' : String(alone);
    show(box, String(alone + 1), text, zero ? null : String(alone - 1), turned, 1.2 * tall, tall);
    dust(ctx, box, landed, zero ? 90 : 64 - 3 * alone, alone * 7, metal[1]);
  }
};
