import type { DrawShow, ShowFrame } from '../frame';
import {
  between,
  type Cell,
  cells,
  chance,
  clear,
  digitWidth,
  fontOf,
  glow,
  kept,
  labelled,
  lamp,
  land,
  light,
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
  unit,
} from '../kit';
import { inParts } from '../store';

/*
 * Fuse and fireworks: Diwali night. A twisted golden rope lies in one long curl around the numbers, and a spark burns
 * along it as the time goes. It keeps its last coil for the last ten seconds, runs into a golden fountain at zero, and
 * the sky opens; the burnt rope comes back as a line of gold, a frame for the message.
 */

const TURN = 2 * Math.PI;
const FIRE = { white: '#fff3d6', gold: '#ffb640', saffron: '#ff8a22', ember: '#ff5210' };
/** The rope's own last coil, and what it is kept for. */
const LAST_MS = 10_000;

/** The great bursts: where (shares of the picture), when (ms from zero), how large, their colour and droop. */
const BURSTS = [
  { x: 0.5, y: 0.25, at: 40, r: 0.4, hex: '#ffc24a', rays: 110, droop: 1 },
  { x: 0.19, y: 0.33, at: 430, r: 0.31, hex: '#ff8f2a', rays: 84, droop: 0.9 },
  { x: 0.81, y: 0.3, at: 800, r: 0.32, hex: '#4d86ff', rays: 84, droop: 0.9 },
  { x: 0.73, y: 0.17, at: 1180, r: 0.24, hex: '#f3f6ff', rays: 64, droop: 0.8 },
  { x: 0.27, y: 0.18, at: 1480, r: 0.27, hex: '#ffd06a', rays: 64, droop: 1.5 },
] as const;
/** Where the four rockets stand beside the fountain, and their colours: one for each burst after the first. */
const ROCKETS = [-166, 166, 98, -98] as const;
const CLIMB_MS = 620;

interface Way {
  /** The middle of each strand along the rope, and which way the rope runs there. */
  x: number[];
  y: number[];
  /** Strands lying over an earlier part of the rope: they throw a shadow on it. */
  over: boolean[];
  /** The strand the last coil begins with. */
  last: number;
  /** Each strand drawn once in every state it comes to: gold, then ash, then gold in the light of the fire. */
  strands: HTMLCanvasElement;
  /** The rope as it lies now, kept until the fire has eaten another strand of it. */
  laid: HTMLCanvasElement;
  laidAs: string;
  size: number;
  across: number;
  foot: HTMLCanvasElement;
  rockets: HTMLCanvasElement[];
  u: number;
  cx: number;
  floor: number;
}

const ways = new Map<string, Way>();
const digits = new Map<string, HTMLCanvasElement>();

/** The rope's course, clockwise from a coil on the floor at the left to the fountain's tip, as points to pass. */
function course(
  f: ShowFrame,
  half: number,
  top: number,
  floor: number,
  u: number,
): { at: number[][]; last: number } {
  const at: number[][] = [];
  const cx = f.numbers.x + f.numbers.w / 2;
  // A curl outside each upper corner, as large as there is room for.
  const q = Math.min(62 * u, Math.max(34 * u, (f.w / 2 - half - 84 * u) / 2.4));
  const side = Math.min(half + 88 * u, f.w / 2 - 2 * q - 26 * u);
  const [l, r] = [cx - side, cx + side];
  const loop = (x: number, y: number, rx: number, ry: number, from: number, turns: number, dx = 0) => {
    const n = Math.round(Math.abs(turns) * 10);
    for (let i = 0; i <= n; i++) {
      const a = (from + (turns * i) / n) * TURN;
      at.push([x + (dx * i) / n + rx * Math.cos(a), y + ry * Math.sin(a)]);
    }
  };
  for (let i = 0; i <= 14; i++) {
    const a = (i / 8 - 0.25) * TURN;
    const far = mix(46, 140, i / 14) * u;
    at.push([l + 120 * u + far * Math.cos(a), floor - 80 * u + 0.54 * far * Math.sin(a)]);
  }
  const mid = (top + floor) / 2;
  at.push([l - 40 * u, mid + 60 * u], [l - 14 * u, mid - 110 * u]);
  loop(l - q, top - q, q, q, 0, -0.75);
  at.push([l + side * 0.42, top - 26 * u], [cx, top - 44 * u], [r - side * 0.42, top - 26 * u]);
  loop(r + q, top - q, q, q, 0.25, -0.75);
  at.push([r + 14 * u, mid - 110 * u], [r + 40 * u, mid + 60 * u]);
  const last = at.length;
  at.push([r + 6 * u, floor - 84 * u]);
  const [from, to] = [r - 92 * u, cx + 276 * u];
  const turns = Math.min(6, Math.max(1, Math.round((from - to) / (112 * u))));
  loop(from, floor - 60 * u, 66 * u, 38 * u, 0.25, turns, to - from);
  at.push([cx + 182 * u, floor - 44 * u], [cx + 96 * u, floor - 124 * u], [cx + 38 * u, floor - 172 * u]);
  at.push([cx + 7 * u, floor - 158 * u], [cx, floor - 126 * u], [cx, floor - 100 * u]);
  return { at, last };
}

/** One strand of the twist, drawn round the rope's body at `s` strands along it, lit from above on the left. */
function strand(
  ctx: CanvasRenderingContext2D,
  way: (s: number) => [number, number, number, number],
  s: number,
  r: number,
  gap: number,
  ramp: readonly string[],
  thin: number,
): void {
  const body = r * thin;
  // Seen from the front a strand runs half way round the rope: over it, leaning, and under the next.
  const on = (turn: number, aside: number): [number, number] => {
    const [x, y, tx, ty] = way(s + ((turn - 0.5) * 2 * r + aside) / gap);
    const v = -Math.cos(turn * Math.PI) * body;
    return [x - ty * v, y + tx * v];
  };
  const wide = gap * 0.66;
  const shape = new Path2D();
  const line = (aside: number): Path2D => {
    const p = new Path2D();
    for (let i = 0; i <= 8; i++) p.lineTo(...on(i / 8, aside));
    return p;
  };
  for (let i = 0; i <= 10; i++) shape.lineTo(...on(i / 10, -wide * Math.sin((Math.PI * (i + 1.5)) / 13)));
  for (let i = 10; i >= 0; i--) shape.lineTo(...on(i / 10, wide * Math.sin((Math.PI * (i + 1.5)) / 13)));
  shape.closePath();
  const [x, y, tx, ty] = way(s);
  const g = ctx.createLinearGradient(x + ty * body, y - tx * body, x - ty * body, y + tx * body);
  for (let i = 0; i <= 6; i++) {
    const v = (i / 6) * 2 - 1;
    // The rope is round: how squarely each part of it faces the light.
    const face = unit(0.5 * ty * v + -0.72 * tx * v + 0.62 * Math.sqrt(1 - v * v));
    const step = Math.min(ramp.length - 1, face * ramp.length);
    g.addColorStop(i / 6, ramp[Math.floor(step)] ?? '#000000');
  }
  ctx.save();
  ctx.clip(shape);
  ctx.fillStyle = g;
  ctx.fill(shape);
  // Its threads, the dark where it dives under its neighbours, and the light along its back.
  ctx.lineWidth = Math.max(0.5, r * 0.06);
  ctx.strokeStyle = clear(ramp[0] ?? '#000000', 0.55);
  for (const aside of [-0.3, 0, 0.28]) ctx.stroke(line(aside * wide));
  ctx.strokeStyle = clear(ramp[4] ?? '#ffffff', 0.5);
  for (const aside of [-0.16, 0.13]) ctx.stroke(line(aside * wide));
  ctx.strokeStyle = clear(ramp[0] ?? '#000000', 0.7);
  ctx.lineWidth = r * 0.42;
  ctx.stroke(shape);
  ctx.lineCap = 'round';
  ctx.strokeStyle = clear(ramp[5] ?? '#ffffff', 0.55);
  ctx.lineWidth = r * 0.14;
  const back = new Path2D();
  const lit = 0.5 * ty - 0.72 * tx < 0 ? 0.36 : 0.64;
  for (let i = -2; i <= 2; i++) back.lineTo(...on(lit + i * 0.06, -0.05 * wide));
  ctx.stroke(back);
  ctx.restore();
}

const rampOf = (m: Metal): string[] => [tone(m[4], -0.7), m[4], m[3], m[1], m[2], m[0]];
const ASH = ['#0b0908', '#1c1817', '#332d2b', '#4d4542', '#6f6662', '#a59c96'];
const LIT = ['#7a3a0a', '#cf7a1e', '#ffb84e', '#ffd88a', '#ffedc0', '#ffffff'];

/** A body of revolution (a rocket, the fountain's cone): light on its left, dark at its right. */
function round(ctx: CanvasRenderingContext2D, x: number, half: number, hex: string): CanvasGradient {
  const g = ctx.createLinearGradient(x - half, 0, x + half, 0);
  [-0.35, 0.25, 0.7, 0.1, -0.35, -0.7].forEach((by, i) => {
    g.addColorStop([0, 0.16, 0.28, 0.48, 0.76, 1][i] ?? 1, tone(hex, by));
  });
  return g;
}

/** A rocket of paper and gold on its stick, in a box 60 by 150. */
function rocketOf(hex: string, metal: Metal, u: number): HTMLCanvasElement {
  const [c, ctx] = sheet(72 * u, 180 * u);
  if (!ctx) return c;
  ctx.scale(1.2 * u, 1.2 * u);
  ctx.fillStyle = round(ctx, 40, 2.5, '#9a6a2c');
  ctx.fillRect(37.5, 60, 5, 90);
  ctx.fillStyle = round(ctx, 27, 15, hex);
  ctx.fillRect(12, 38, 30, 66);
  ctx.fillStyle = round(ctx, 27, 15, metal[1]);
  for (const [y, h] of [
    [38, 8],
    [66, 5],
    [75, 5],
    [94, 10],
  ] as const)
    ctx.fillRect(12, y, 30, h);
  ctx.fillStyle = round(ctx, 27, 19, metal[1]);
  ctx.beginPath();
  ctx.moveTo(27, 2);
  ctx.quadraticCurveTo(38, 20, 46, 40);
  ctx.quadraticCurveTo(27, 46, 8, 40);
  ctx.quadraticCurveTo(16, 20, 27, 2);
  ctx.fill();
  return c;
}

/** The golden tray at the foot and the fountain on it, in a box 480 by 170 whose floor is 20 above its end. */
function footOf(metal: Metal, u: number): HTMLCanvasElement {
  const [c, ctx] = sheet(480 * u, 170 * u);
  if (!ctx) return c;
  ctx.scale(u, u);
  const plate = (y: number, rx: number, ry: number, fill: string | CanvasGradient) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(240, y, rx, ry, 0, 0, TURN);
    ctx.fill();
  };
  const rim = ctx.createLinearGradient(10, 0, 470, 0);
  [metal[4], metal[1], metal[0], metal[3], metal[1], metal[4]].forEach((hex, i) => {
    rim.addColorStop(i / 5, hex);
  });
  plate(151, 226, 17, tone(metal[4], -0.5));
  plate(146, 230, 17, rim);
  plate(145, 220, 14, tone(metal[4], -0.62));
  plate(147, 214, 11, tone(metal[4], -0.3));
  // The fountain: a cone in rings of gold and paper.
  const half = (y: number) => mix(6, 48, (y - 50) / 98);
  const ring = (y: number, to: number, hex: string) => {
    ctx.fillStyle = round(ctx, 240, half(to), hex);
    ctx.beginPath();
    ctx.moveTo(240 - half(y), y);
    ctx.lineTo(240 + half(y), y);
    ctx.lineTo(240 + half(to), to);
    ctx.quadraticCurveTo(240, to + half(to) * 0.24, 240 - half(to), to);
    ctx.fill();
  };
  ring(120, 148, metal[1]);
  ring(96, 124, '#c8371b');
  ring(78, 98, metal[1]);
  ring(60, 80, '#e8821e');
  ring(50, 62, metal[1]);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = metal[0];
    ctx.beginPath();
    ctx.arc(240 + (i - 2) * 13, 111 - Math.abs(i - 2) * 0.9, 3, 0, TURN);
    ctx.fill();
  }
  return c;
}

/** Everything that stands for one size, laid out once: the rope and all its strands, and what waits at the foot. */
function wayFor(f: ShowFrame): Way {
  const long = Math.max(f.text.length, f.was.length) > 5;
  const own = metalFor({ ...f, warn: null });
  const box = f.numbers;
  const key = [f.w, f.h, box.x, box.y, box.w, box.h, long, own[1]].map(String).join('|');
  return kept(ways, key, 5, () => {
    const u = Math.min(f.h, f.w * 0.7) / 1080;
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    // Room for 10:00 as it is wide and for 5:00 as it is tall, so the rope lies still as one turns to the other.
    const tall = Math.min(box.h, box.w / (long ? 3.7 : 2.16));
    const half = Math.min(box.w, box.h * (long ? 3.7 : 2.78)) / 2;
    const floor = Math.min(f.h - 34 * u, cy + 0.4 * tall + 290 * u);
    const { at, last } = course(f, half, cy - 0.4 * tall - 76 * u, floor, u);
    // A smooth line through the points, then strands an even way apart along it.
    const r = 20 * u;
    const gap = r * 1.3;
    const [x, y]: [number[], number[]] = [[], []];
    let lastFrom = 0;
    let rest = 0;
    at.slice(0, -1).forEach((b, i) => {
      if (i === last) lastFrom = x.length;
      const [a, c] = [at[i - 1] ?? b, at[i + 1] ?? b];
      const d = at[i + 2] ?? c;
      let [px, py] = [b[0] ?? 0, b[1] ?? 0];
      for (let k = 1; k <= 60; k++) {
        const p = k / 60;
        const spline = (j: number): number => {
          const [A, B, C, D] = [a[j] ?? 0, b[j] ?? 0, c[j] ?? 0, d[j] ?? 0];
          return B + 0.5 * p * (C - A + p * (2 * A - 5 * B + 4 * C - D + p * (3 * (B - C) + D - A)));
        };
        const [nx, ny] = [spline(0), spline(1)];
        rest += Math.hypot(nx - px, ny - py);
        if (rest >= gap) {
          rest -= gap;
          x.push(nx);
          y.push(ny);
        }
        [px, py] = [nx, ny];
      }
    });
    const n = x.length;
    const way = (s: number): [number, number, number, number] => {
      const i = Math.min(n - 2, Math.max(0, Math.floor(s)));
      const [x0, y0, x1, y1] = [x[i] ?? 0, y[i] ?? 0, x[i + 1] ?? 0, y[i + 1] ?? 0];
      const before = [x[i - 1] ?? x0, y[i - 1] ?? y0] as const;
      const p = s - i;
      const long = Math.hypot(x1 - x0, y1 - y0) || 1;
      const [tx, ty] = [
        mix((x1 - before[0]) / 2, x1 - x0, unit(p)) / long,
        mix((y1 - before[1]) / 2, y1 - y0, unit(p)) / long,
      ];
      return [x0 + (x1 - x0) * p, y0 + (y1 - y0) * p, tx, ty];
    };
    const size = Math.ceil(r * 4.6);
    const row = Math.floor(2048 / size);
    const ramp = rampOf(own);
    const start = () => sheet(row * size, Math.ceil((3 * n) / row) * size);
    const [strands] = inParts(`rope ${key}`, start, 3 * n, ([, ctx], i) => {
      if (!ctx) return null;
      const s = i % n;
      ctx.save();
      ctx.translate(((i % row) + 0.5) * size - (x[s] ?? 0), (Math.floor(i / row) + 0.5) * size - (y[s] ?? 0));
      if (i < n) strand(ctx, way, s, r, gap, ramp, 1);
      else if (i < 2 * n) strand(ctx, way, s, r, gap, ASH, mix(0.5, 0.72, chance(s, 3)));
      else strand(ctx, way, s, r, gap, LIT, 1);
      ctx.restore();
      return i % 8 === 0 ? ctx : null;
    });
    // The lights of the bursts too: each would be made as its burst opens.
    for (const b of BURSTS) light(b.hex);
    const over = x.map((_, i) => {
      for (let j = 0; j < i - 7; j++)
        if (Math.hypot((x[i] ?? 0) - (x[j] ?? 0), (y[i] ?? 0) - (y[j] ?? 0)) < 3.4 * r) return true;
      return false;
    });
    return {
      x,
      y,
      over,
      last: lastFrom,
      strands,
      laid: sheet(f.w, f.h)[0],
      laidAs: '',
      size,
      across: row,
      foot: footOf(own, u),
      rockets: BURSTS.slice(1).map((b) => rocketOf(b.hex, own, u)),
      u,
      cx,
      floor,
    };
  });
}

/** How far the fire has come along the rope, 0 to 1, with `left` ms to go of `whole`. */
function burnt(way: Way, left: number, whole: number): number {
  const kept = way.last / way.x.length;
  // Past zero nothing says how long it was: all of it is burnt.
  if (left <= 0 || whole <= 0) return 1;
  if (whole <= LAST_MS) return 1 - left / whole;
  if (left > LAST_MS) return kept * (1 - (left - LAST_MS) / (whole - LAST_MS));
  // The last coil: a rush at every second, a breath before the next; at the fountain half a second early.
  const s = Math.min(LAST_MS, (LAST_MS - left) * 1.05) / 1000;
  const beat = s % 1;
  return mix(kept, 1, Math.min(1, (Math.floor(s) + mix(beat, settle(beat), 0.7)) / 10));
}

/** A digit in solid gold: a deep side, a bevel lit from above on the left, a polished face. Made once. */
function digitOf(f: ShowFrame, ch: string, h: number, metal: Metal, width: number): HTMLCanvasElement {
  const key = `${ch}|${String(Math.round(h))}|${metal[1]}|${f.font}|${String(width)}`;
  return kept(digits, key, 24, () => {
    const [c, ctx] = sheet(h * 1.1, h * 1.2);
    const [part, edge] = sheet(c.width, c.height);
    if (!ctx || !edge) return c;
    const cell = { x: h * 0.24, y: h * 0.08, w: h * 0.62, h };
    const deep = h * 0.045;
    for (const on of [ctx, edge]) on.font = fontOf(f, h);
    for (let i = 14; i > 0; i--) {
      ctx.fillStyle = i > 13 ? tone(metal[4], -0.85) : tone(metal[4], mix(-0.35, -0.7, i / 14));
      put(ctx, ch, { ...cell, x: cell.x + (deep * 0.55 * i) / 14, y: cell.y + (deep * i) / 14 });
    }
    ctx.fillStyle = metalFill(ctx, metal, cell.y + h * 0.1, h * 0.8);
    put(ctx, ch, cell);
    // The bevel: the digit less itself moved a little, light one way and dark the other.
    for (const [by, ink] of [
      [0.013, clear(tone(metal[0], 0.7), 0.95)],
      [-0.013, clear(tone(metal[4], -0.3), 0.75)],
    ] as const) {
      edge.globalCompositeOperation = 'source-over';
      edge.clearRect(0, 0, part.width, part.height);
      edge.fillStyle = ink;
      put(edge, ch, cell);
      edge.globalCompositeOperation = 'destination-out';
      edge.fillStyle = '#000000';
      put(edge, ch, { ...cell, x: cell.x + by * h, y: cell.y + by * h });
      ctx.drawImage(part, 0, 0);
    }
    return c;
  });
}

/** Short bright strokes, all of a brightness in one path. */
class Streaks {
  private readonly paths = [new Path2D(), new Path2D(), new Path2D()];
  add(level: number, x: number, y: number, toX: number, toY: number): void {
    const p = this.paths[Math.min(2, Math.max(0, level))];
    p?.moveTo(x, y);
    p?.lineTo(toX, toY);
  }
  draw(ctx: CanvasRenderingContext2D, wide: number, a = 1): void {
    ctx.lineCap = 'round';
    ctx.globalAlpha = a;
    [FIRE.white, FIRE.gold, FIRE.saffron].forEach((ink, i) => {
      ctx.strokeStyle = ink;
      ctx.lineWidth = wide * (1 - i * 0.2);
      const p = this.paths[i];
      if (p) ctx.stroke(p);
    });
    ctx.globalAlpha = 1;
  }
}

/** The burning end, and the light, smoke and sparks that leave it. `from(age)` is where it burnt `age` ms ago. */
function burningEnd(
  ctx: CanvasRenderingContext2D,
  t: number,
  u: number,
  heat: number,
  from: (age: number) => readonly [number, number],
): void {
  const [x, y] = from(0);
  // Going out at zero, its smoke and its white heart go with it.
  const full = Math.min(1, heat * 2);
  for (let i = 0; i < 9; i++) {
    const p = (t / 3400 + i / 9) % 1;
    const n = Math.floor(t / 3400 + i / 9) * 9 + i;
    const [sx, sy] = from(p * 3400);
    const drift = Math.sin(p * 5 + chance(n, 1) * TURN) * 26 * u + (chance(n, 2) - 0.3) * 90 * u * p;
    glow(
      ctx,
      '#8d7f78',
      sx + drift,
      sy - 230 * u * p,
      mix(30, 130, p) * u,
      0.16 * full * Math.sin(Math.PI * p),
    );
  }
  ctx.globalCompositeOperation = 'lighter';
  const breath = 1 + 0.06 * Math.sin(t / 170) + 0.04 * Math.sin(t / 61);
  glow(ctx, FIRE.saffron, x, y, 290 * u * heat * breath, 0.55);
  const out = new Streaks();
  const stars = new Path2D();
  const n = Math.round(110 * heat);
  for (let i = 0; i < n; i++) {
    const life = mix(240, 1050, chance(i, 4) ** 1.8);
    const run = t / life + chance(i, 5);
    const age = (run % 1) * life;
    const k = Math.floor(run) * 131 + i;
    const angle = chance(k, 6) * TURN;
    const speed = mix(150, 820, chance(k, 7)) * u * Math.sqrt(heat);
    const [ox, oy] = from(age);
    const place = (ms: number): [number, number] => {
      const s = Math.max(0, ms) / 1000;
      const slow = s * (1 - 0.42 * s);
      return [
        ox + Math.cos(angle) * speed * slow,
        oy + (Math.sin(angle) * speed - 190 * u) * slow + 760 * u * s * s,
      ];
    };
    const [hx, hy] = place(age);
    out.add(Math.floor((age / life) * 3), ...place(age - mix(58, 26, age / life)), hx, hy);
    if (age / life > 0.86 && i % 3 === 0)
      for (let j = 0; j < 3; j++) {
        const a = chance(k, 8) * 3 + (j * Math.PI) / 3;
        const far = 9 * u * (0.5 + chance(k, 9));
        stars.moveTo(hx - Math.cos(a) * far, hy - Math.sin(a) * far);
        stars.lineTo(hx + Math.cos(a) * far, hy + Math.sin(a) * far);
      }
  }
  out.draw(ctx, 3.4 * u);
  ctx.strokeStyle = FIRE.gold;
  ctx.lineWidth = 1.5 * u;
  ctx.stroke(stars);
  // Needles of light round the fire itself, each a tenth of a second.
  const needles = new Path2D();
  for (let i = 0; i < 20; i++) {
    const run = t / 130 + i / 20;
    const k = Math.floor(run) * 20 + i;
    const a = chance(k, 10) * TURN;
    const far = mix(44, 150, chance(k, 11)) * u * heat * Math.sin(Math.PI * mix(0.25, 1, run % 1));
    needles.moveTo(x + Math.cos(a) * 9 * u, y + Math.sin(a) * 9 * u);
    needles.lineTo(x + Math.cos(a) * far, y + Math.sin(a) * far);
  }
  ctx.strokeStyle = '#ffdc94';
  ctx.lineWidth = 2 * u;
  ctx.globalAlpha = 0.8;
  ctx.stroke(needles);
  ctx.globalAlpha = 1;
  glow(ctx, FIRE.gold, x, y, 100 * u * heat * breath, 0.95);
  glow(ctx, FIRE.white, x, y, 46 * u * breath * full, 1);
  const lens = light(FIRE.gold);
  const long = 280 * u * heat * breath;
  ctx.drawImage(lens, x - long, y - 5 * u, 2 * long, 10 * u);
  ctx.drawImage(lens, x - 4 * u, y - long * 0.6, 8 * u, 1.2 * long);
  ctx.globalCompositeOperation = 'source-over';
}

/** The fountain on the tray: a sheaf of golden sparks, as high as `power`. */
function fountain(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  u: number,
  power: number,
): void {
  if (power <= 0) return;
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, FIRE.saffron, x, y - 70 * u * power, 300 * u * power, 0.6);
  const out = new Streaks();
  for (let i = 0; i < 150; i++) {
    const life = mix(480, 1080, chance(i, 20));
    const run = t / life + chance(i, 21);
    const s = ((run % 1) * life) / 1000;
    const k = Math.floor(run) * 173 + i;
    const vx = (chance(k, 22) + chance(k, 23) - 1) * 520 * u * power;
    const vy = -mix(700, 1360, chance(k, 24)) * u * power;
    const place = (q: number): [number, number] => [x + vx * q, y + vy * q + 900 * u * power * q * q];
    out.add(Math.floor((run % 1) * 3), ...place(Math.max(0, s - 0.05)), ...place(s));
  }
  out.draw(ctx, 3.6 * u, Math.min(1, power * 1.6));
  glow(ctx, FIRE.white, x, y, 50 * u * Math.sqrt(power), 1);
  ctx.globalCompositeOperation = 'source-over';
}

interface Burst {
  hex: string;
  rays: number;
  droop: number;
}
/**
 * One chrysanthemum `since` ms after it opens: rays thrown as a ball of light, trailing gold, drooping as they fade.
 * `moved`: how long it has moved by then, less than that where it comes to rest.
 */
function burst(
  ctx: CanvasRenderingContext2D,
  b: Burst,
  since: number,
  t: number,
  x: number,
  y: number,
  far: number,
  u: number,
  strong = 1,
  moved = since,
): number {
  // Once open it hangs: its time runs slower and slower.
  const a = moved < 900 ? moved : 900 + (moved - 900) * 0.42;
  const strength = strong * settle(since / 110) * mix(1, 0.42, smooth(between(since, 900, 2600)));
  const place = (i: number, ms: number): [number, number] => {
    const z = 1 - (2 * (i + 0.5)) / b.rays;
    const reach = Math.sqrt(1 - z * z) * far * mix(0.88, 1.06, chance(i, 30)) * (1 - Math.exp(-ms / 360));
    const s = Math.max(0, ms) / 1000;
    const fall = 0.42 * far * b.droop * (s - 1 + Math.exp(-s));
    return [x + Math.cos(i * 2.39996) * reach, y + Math.sin(i * 2.39996) * reach + fall];
  };
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, b.hex, x, y, far * 1.3, 0.4 * strength * mix(1, 0.5, between(since, 200, 1600)));
  const step = Math.min(a / 6.2, 165 * b.droop);
  const inks = [tone(b.hex, 0.75), tone(b.hex, 0.35), b.hex, FIRE.saffron, FIRE.saffron, FIRE.ember];
  ctx.lineCap = 'butt';
  for (let j = 5; j >= 0; j--) {
    const path = new Path2D();
    for (let i = 0; i < b.rays; i++) {
      path.moveTo(...place(i, a - j * step));
      path.lineTo(...place(i, a - (j + 1) * step));
    }
    ctx.globalAlpha = strength * (1 - j / 6.5);
    ctx.strokeStyle = inks[j] ?? b.hex;
    ctx.lineWidth = Math.max(0.6, (4.4 - j * 0.5) * u);
    ctx.stroke(path);
  }
  // The burning grains at their ends.
  for (let i = 0; i < b.rays; i++) glow(ctx, b.hex, ...place(i, a), mix(10, 17, chance(i, 35)) * u, 0.9);
  // Glitter: left behind by the rays, it hangs, twinkles and sinks.
  const dust = [new Path2D(), new Path2D()];
  for (let i = 0; i < b.rays * 3; i++) {
    const [px, py] = place(i % b.rays, a * mix(0.12, 0.85, chance(i, 31)));
    const d = mix(1.2, 5, (0.5 + 0.5 * Math.sin(t / 95 + chance(i, 32) * TURN * 4)) ** 2) * u;
    dust[i % 2]?.rect(px + (chance(i, 33) - 0.5) * 0.14 * far, py + chance(i, 34) * 0.14 * far, d, d);
  }
  ctx.globalAlpha = between(since, 350, 900) * strength;
  dust.forEach((path, i) => {
    ctx.fillStyle = i === 0 ? FIRE.white : tone(b.hex, 0.35);
    ctx.fill(path);
  });
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  return strength;
}

/** Where burst `i`'s rocket is, `q` (0 to 1) of its way up. */
function climb(f: ShowFrame, way: Way, i: number, q: number): [number, number] {
  const b = BURSTS[i] ?? BURSTS[0];
  const up = 1 - (1 - unit(q)) ** 1.8;
  const from = way.cx + (ROCKETS[i - 1] ?? 0) * way.u;
  return [mix(from, f.w * b.x, up * up), mix(way.floor - 90 * way.u, f.h * b.y, up)];
}

/** The sky at zero: comets climb, open one after another, and hang there. */
function sky(ctx: CanvasRenderingContext2D, f: ShowFrame, way: Way, past: number): void {
  const { u, floor } = way;
  const reach = Math.min(f.h, f.w * 0.66);
  BURSTS.forEach((b, i) => {
    const [x, y] = [f.w * b.x, f.h * b.y];
    const since = past - b.at;
    if (since >= 0) {
      const far = b.r * reach;
      const strength = burst(ctx, b, since, f.t, x, y, far, u, 1, resting(past) - b.at);
      // Its light on the floor.
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.6 * strength;
      ctx.drawImage(light(b.hex), x - far * 1.1, floor - 34 * u, far * 2.2, 68 * u);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    // The comet: its tail still runs in, and its head goes out, while the burst opens.
    if (since > -CLIMB_MS && since < 0.4 * CLIMB_MS) {
      const p = 1 + since / CLIMB_MS;
      const stays = 1 - unit(since / (0.4 * CLIMB_MS));
      const at = (q: number): [number, number] => climb(f, way, i, q);
      const [hx, hy] = at(p);
      const [ex, ey] = at(p - 0.34);
      const tail = ctx.createLinearGradient(hx, hy, ex, ey);
      tail.addColorStop(0, FIRE.white);
      tail.addColorStop(0.3, clear(FIRE.gold, 0.8));
      tail.addColorStop(1, clear(FIRE.ember, 0));
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = tail;
      ctx.lineCap = 'round';
      ctx.lineWidth = 6 * u;
      ctx.beginPath();
      for (let k = 0; k <= 8; k++) ctx.lineTo(...at(p - 0.04 * k));
      // All of it in at the burst, there is nothing left to draw: asked for, it is a kind of drawing of its own.
      if (hy !== ey) ctx.stroke();
      const out = new Streaks();
      for (let k = 0; k < 44; k++) {
        const back = 0.42 * chance(k, 40);
        const [sx, sy] = at(p - back);
        const aside = back * 150 * u * (chance(k, 41) - 0.5);
        out.add(
          Math.floor(back * 7),
          sx + aside,
          sy + back * 90 * u,
          sx + aside * 1.2,
          sy + back * 90 * u + 13 * u,
        );
      }
      out.draw(ctx, 3 * u, stays);
      glow(ctx, FIRE.gold, hx, hy, 64 * u, stays);
      ctx.globalCompositeOperation = 'source-over';
    }
  });
}

/** Nothing of the sky is cut off hard at the picture's edges. */
function softEdges(ctx: CanvasRenderingContext2D, w: number, h: number, soft: number): void {
  ctx.globalCompositeOperation = 'destination-out';
  for (const [x0, y0, x1, y1] of [
    [0, 0, 0, soft],
    [0, h, 0, h - soft],
    [0, 0, soft, 0],
    [w, 0, w - soft, 0],
  ] as const) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, '#000000');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) || w, Math.abs(y1 - y0) || h);
  }
  ctx.globalCompositeOperation = 'source-over';
}

/** Lays strand `i` as it is in `state`: 0 gold, 1 ash, 2 gold in the fire's light. */
function lay(ctx: CanvasRenderingContext2D, way: Way, i: number, state: 0 | 1 | 2): void {
  const { size: s, across } = way;
  const k = i + state * way.x.length;
  const [x, y] = [(way.x[i] ?? 0) - s / 2, (way.y[i] ?? 0) - s / 2];
  ctx.drawImage(way.strands, (k % across) * s, Math.floor(k / across) * s, s, s, x, y, s, s);
}

/** The whole rope: ash and faint embers from `from` to `to`, gold before and after. */
function ropeOf(way: Way, from: number, to: number): HTMLCanvasElement {
  const as = `${String(from)}|${String(to)}`;
  const ctx = way.laidAs === as ? null : way.laid.getContext('2d');
  if (!ctx) return way.laid;
  way.laidAs = as;
  const { x, y, u } = way;
  ctx.clearRect(0, 0, way.laid.width, way.laid.height);
  for (let i = 0; i < x.length; i++) {
    if (way.over[i + 4] === true) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      for (const far of [34, 25]) {
        ctx.beginPath();
        ctx.arc((x[i + 4] ?? 0) + 5 * u, (y[i + 4] ?? 0) + 9 * u, far * u, 0, TURN);
        ctx.fill();
      }
    }
    const ash = i >= from && i < to;
    lay(ctx, way, i, ash ? 1 : 0);
    if (ash) glow(ctx, FIRE.ember, x[i] ?? 0, y[i] ?? 0, 15 * u, 0.34 * chance(i, 52));
  }
  return way.laid;
}

/** The warmth the numbers stand in: a picture of the canvas's own size, for a new gradient in every frame is dear. */
const warmth = (f: ShowFrame, x: number, y: number): HTMLCanvasElement =>
  picture(`fuse ${[f.w, f.h, x, y, f.numbers.w].map(String).join(' ')}`, f.w, f.h, (ctx) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, f.numbers.w * 0.56);
    g.addColorStop(0, clear('#b4520f', 0.6));
    g.addColorStop(0.5, clear('#8a3a0a', 0.216));
    g.addColorStop(1, clear('#8a3a0a', 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, f.w, f.h);
  });

export const fuse: DrawShow = (ctx, f) => {
  const { t, left, past } = f;
  const whole = left === null || f.share <= 0 ? 0 : left / f.share;
  const way = wayFor(f);
  const { x, y, u, cx, floor } = way;
  const n = x.length;
  const alone = left !== null && left > 0 && left <= LAST_MS;
  const near = left === null ? 0 : 1 - between(left, LAST_MS, 60_000);
  const heat = left === null ? 0.8 : mix(0.85, 1.15, near) + 0.2 * unit((LAST_MS - left) / 400);

  // Behind everything: lamps far off, out of focus, small fireworks beyond them, and the warmth the numbers stand in.
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 18; i++) {
    const hex = [FIRE.saffron, '#ff9c3a', FIRE.saffron, '#3f6fd8'][i % 4] ?? FIRE.gold;
    const px = f.w * (0.5 + 0.45 * Math.sin(i * 2.4 + t / 41_000)) + 18 * u * Math.sin(t / 5200 + i);
    const py = f.h * (0.5 + 0.4 * Math.cos(i * 1.7 + 0.6)) + 14 * u * Math.cos(t / 6100 + i * 2);
    lamp(ctx, clear(hex, 0.1 + 0.05 * Math.sin(t / 2300 + i * 1.9)), px, py, mix(12, 46, chance(i, 50)) * u);
  }
  const beat = alone && Number.isFinite(f.since) ? 1 - settle(f.since / 900) : 0;
  const box = f.numbers;
  const mid = box.y + box.h / 2;
  const lit = past === null ? 1 : 1 - unit(past / 700);
  if (lit > 0) {
    ctx.globalAlpha = (lit * (0.34 + 0.04 * Math.sin(t / 1900) + 0.2 * beat)) / 0.6;
    ctx.drawImage(warmth(f, cx, mid), 0, 0);
    ctx.globalAlpha = 1;
  }
  if (past === null) {
    for (let i = 0; i < 2; i++) {
      const run = (left === null ? t : 1e7 - left) / 4600 + i / 2;
      const k = Math.floor(run) * 2 + i;
      const since = (run % 1) * 4600;
      const hex = [FIRE.gold, '#6f9bff', FIRE.saffron, '#f3f6ff'][Math.floor(chance(k, 70) * 4)] ?? FIRE.gold;
      const px = f.w * (chance(k, 71) < 0.5 ? mix(0.07, 0.3, chance(k, 72)) : mix(0.7, 0.93, chance(k, 72)));
      const fade = 1 - between(since, 1300, 2900);
      if (fade > 0)
        burst(
          ctx,
          { hex, rays: 34, droop: 1 },
          since,
          t,
          px,
          f.h * mix(0.08, 0.3, chance(k, 73)),
          mix(70, 130, near) * u,
          u * 0.7,
          fade * mix(0.3, 0.6, near),
        );
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  const nearly = past ?? (left !== null && left < 700 ? -left : null);
  if (nearly !== null) sky(ctx, f, way, nearly);
  if (past !== null) {
    quietLabel(ctx, f, 0.65 * smooth(unit(past / 300)));
    if (f.message) quiet(ctx, f, 0.5 * smooth(unit(past / 450)));
  }
  softEdges(ctx, f.w, f.h, 70 * u);

  // Where the fire is: for a clock it goes round for ever and burns nothing.
  const round = (0.43 + t / 90_000) % 1;
  const at = (age: number): number => (left === null ? round - age / 90_000 : burnt(way, left + age, whole));
  const now = at(0) * (n - 1);
  const from = (age: number): readonly [number, number] => {
    const s = Math.max(0, at(age) * (n - 1));
    const i = Math.min(n - 2, Math.floor(s));
    return [mix(x[i] ?? 0, x[i + 1] ?? 0, s - i), mix(y[i] ?? 0, y[i + 1] ?? 0, s - i)];
  };
  const [fx, fy] = from(0);
  const alive =
    left === null ? Math.min(1, round * 40, (1 - round) * 40) : past === null ? 1 : 1 - unit(past / 260);
  // At zero the fire runs back along the burnt rope and leaves it gold.
  const relit = past === null ? n : mix(n, -70, smooth(unit(past / 1600)));

  // The fountain waits on its tray, the rope comes down to it, the rockets stand before them.
  ctx.drawImage(way.foot, cx - 240 * u, floor - 150 * u);
  ctx.drawImage(ropeOf(way, 0, left === null ? 0 : Math.max(0, Math.ceil(Math.min(now, relit)))), 0, 0);
  const shine = mix(n + 14, past === null && left !== null ? now - 14 : -14, (t / 5600) % 1);
  for (let i = 0; i < n; i++) {
    const [px, py] = [x[i] ?? 0, y[i] ?? 0];
    const d2 = ((px - fx) ** 2 + (py - fy) ** 2) / (150 * u) ** 2;
    const front = past === null ? 9 : Math.abs(i - relit) / 12;
    if (left === null || i >= Math.min(now, relit)) {
      const a =
        (d2 < 3 ? alive * heat * Math.exp(-d2) : 0) +
        Math.exp(-front) +
        0.75 * Math.exp(-(((i - shine) / 6) ** 2));
      if (a > 0.04) {
        ctx.globalAlpha = unit(a);
        lay(ctx, way, i, 2);
      }
    } else {
      // The ember line: hot behind the fire, then breathing here and there under the ash.
      const fresh = past === null ? Math.exp((i - now) / 9) : Math.exp(-front);
      const live = i % 5 === 0 ? 0.3 * (0.5 + 0.5 * Math.sin(t / 700 + chance(i, 51) * TURN)) : 0;
      if (fresh + live < 0.04) continue;
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, FIRE.ember, px, py, mix(14, 28, fresh) * u, 0.9 * fresh + live);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  ctx.globalAlpha = 1;
  ROCKETS.forEach((_, i) => {
    // It goes up with its comet, and is soon only a light.
    const up = nearly === null ? 0 : Math.max(0, nearly - ((BURSTS[i + 1]?.at ?? 0) - CLIMB_MS));
    const rocket = way.rockets[i];
    if (up > 150 || !rocket) return;
    const [toX, toY] = climb(f, way, i + 1, up / CLIMB_MS);
    ctx.globalAlpha = 1 - smooth(up / 150);
    ctx.drawImage(rocket, toX - 32 * u, toY + 90 * u - (i < 2 ? 168 : 182) * u);
    ctx.globalAlpha = 1;
  });

  if (nearly !== null) {
    const high = f.message ? 0.62 : 0.85;
    const power =
      nearly < 0
        ? 0.16 * between(nearly, -480, -200)
        : mix(0.16, high, settle(nearly / 420)) * mix(1, 0.5, smooth(between(nearly, 1500, 3000)));
    fountain(ctx, cx, floor - 104 * u, t, u, power);
  }
  if (alive > 0) burningEnd(ctx, t, u, heat * alive, from);
  if (f.text !== '') numbers(ctx, f, u, alone, beat, [fx, fy, alive * heat]);
  else if (past !== null && past < 240) {
    // The last second burns up in its own light as the message comes.
    const width = digitWidth(ctx, f);
    ctx.globalAlpha = 1 - smooth(past / 240);
    for (const cell of large(f, 1, u))
      solid(ctx, f, cell, metalFor(f), width, 1.025 + past / 900, settle(past / 140), [fx, fy, alive * heat]);
    ctx.globalAlpha = 1;
  }
};

/** One number alone, as large as the picture bears. */
const bigOf = (f: ShowFrame): number => Math.min(f.numbers.h * 1.18, f.h * 0.84, f.numbers.w * 0.54);
const large = (f: ShowFrame, n: number, u: number): Cell[] => numberAlone(f, n, bigOf(f), 12 * u);

/** The numbers, in front of it all; every second of the last ten is struck anew, white hot, and cools to gold. */
function numbers(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  u: number,
  alone: boolean,
  beat: number,
  fire: Fire,
): void {
  const metal = metalFor(f);
  const box = f.numbers;
  const [cx, mid] = [box.x + box.w / 2, box.y + box.h / 2 - 12 * u];
  const big = bigOf(f);
  const width = digitWidth(ctx, f);
  if (beat > 0) {
    // The sparks each second is struck with.
    const out = new Streaks();
    const p = settle(f.since / 800);
    // They stay under the label.
    const up = labelled(f) ? Math.min(1, (mid - f.h * 0.17) / (1.15 * big)) : 1;
    for (let i = 0; i < 150; i++) {
      const a = chance(i, 60) * TURN;
      const speed = chance(i, 61);
      const far = mix(0.34, mix(0.5, 1.15, speed ** 1.5), p) * big;
      const tail = far - (1 - p) * mix(0.08, 0.26, speed) * big;
      const fall = 70 * u * (f.since / 800) ** 2;
      const [dx, dy] = [Math.cos(a) * 1.1, Math.sin(a) * (a > Math.PI ? up : 1)];
      out.add(
        Math.floor(p * 1.6 + (1 - speed) * 1.3),
        cx + dx * tail,
        mid + dy * tail + fall,
        cx + dx * far,
        mid + dy * far + fall,
      );
    }
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, FIRE.saffron, cx, mid, big * 0.9, 0.4 * beat);
    out.draw(ctx, 3.2 * u, 1 - f.since / 900);
    ctx.globalCompositeOperation = 'source-over';
  }
  const { since } = f;
  // From the time to one large second, from second to second, and at zero back: the whole number changes.
  const all = alone || (f.past !== null && f.past < 1000 && since < 1000);
  const said = Math.ceil((f.left ?? 0) / 1000);
  const shown = alone ? large(f, said, u) : cells(f);
  // The next second's number is made in the quiet half of this one, so no beat waits for it.
  if (f.left !== null && f.left <= LAST_MS + 1000 && said > 1 && since > 500 && Number.isFinite(since))
    for (const cell of large(f, said - 1, u)) digitOf(f, cell.ch, cell.h, metal, width);
  // One stands before the other has faded: two numbers over each other are none.
  if (since < 50) {
    const before =
      alone && said === 10 ? cells({ ...f, text: f.was }) : all ? large(f, said + 1, u) : cells(f);
    ctx.globalAlpha = 1 - since / 50;
    for (const cell of before)
      if (all) solid(ctx, f, cell, metal, width, 1 + since / 900, 0, fire);
      else if (cell.changed && cell.was !== '')
        solid(ctx, f, { ...cell, ch: cell.was }, metal, width, 1 + since / 900, 0, fire);
  }
  for (const cell of shown) {
    const p = (all || cell.changed) && Number.isFinite(since) ? since : 1e9;
    ctx.globalAlpha = unit(p / 45);
    const size = alone
      ? mix(1.28, 1, land(p / 300)) * (1 + 0.025 * unit(p / 1000))
      : mix(1.18, 1, land(p / 280));
    solid(ctx, f, cell, metal, width, size, 1 - settle(p / 620), fire);
  }
  ctx.globalAlpha = 1;
}

/** Where the fire is, and how strongly it lights the numbers. */
type Fire = readonly [x: number, y: number, power: number];

/** A digit `size` times its own size, as hot as `hot`, its edges and face lit from the fire. */
function solid(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  cell: Cell,
  metal: Metal,
  width: number,
  size: number,
  hot: number,
  fire: Fire,
): void {
  const pic = digitOf(f, cell.ch, cell.h, metal, width);
  const [mx, my] = [cell.x + cell.w / 2, cell.y + cell.h / 2];
  const own = { x: -cell.w / 2, y: -cell.h / 2, w: cell.w, h: cell.h };
  const [fx, fy, power] = [fire[0] - mx, fire[1] - my, fire[2]];
  const reach = f.numbers.h * 1.5;
  const lit = power > 0 && Math.hypot(fx, fy) < reach + cell.h * 0.6;
  ctx.save();
  ctx.translate(mx, my);
  ctx.scale(size, size);
  ctx.font = fontOf(f, cell.h);
  if (lit) {
    // The edges that face the fire: the digit in its light, a little towards it, behind the digit.
    const by = (cell.h * 0.016) / (Math.hypot(fx, fy) || 1);
    const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, reach);
    g.addColorStop(0, clear(FIRE.white, power));
    g.addColorStop(0.3, clear(FIRE.gold, power));
    g.addColorStop(1, clear(FIRE.saffron, 0));
    ctx.fillStyle = g;
    put(ctx, cell.ch, { ...own, x: own.x + fx * by, y: own.y + fy * by });
  }
  ctx.drawImage(pic, -cell.h * 0.55, -cell.h * 0.58);
  if (lit) {
    const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, reach);
    g.addColorStop(0, clear('#ffb45a', 0.6 * power));
    g.addColorStop(0.4, clear('#ff9a34', 0.2 * power));
    g.addColorStop(1, clear(FIRE.saffron, 0));
    ctx.fillStyle = g;
    put(ctx, cell.ch, own);
  }
  // A band of light goes over them all now and then: they are polished.
  const band = mix(-0.4, 3.2, (f.t / 9000) % 1) * f.numbers.w + f.numbers.x - mx;
  if (Math.abs(band) < cell.h) {
    const g = ctx.createLinearGradient(
      band - cell.h * 0.2,
      -cell.h * 0.08,
      band + cell.h * 0.2,
      cell.h * 0.08,
    );
    g.addColorStop(0, 'rgba(255, 255, 255, 0)');
    g.addColorStop(0.5, 'rgba(255, 252, 240, 0.7)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    put(ctx, cell.ch, own);
  }
  if (hot > 0.01) {
    ctx.fillStyle = clear(FIRE.saffron, 0.55 * hot);
    put(ctx, cell.ch, own);
    ctx.fillStyle = clear(FIRE.white, 1.5 * hot * hot);
    put(ctx, cell.ch, own);
  }
  ctx.restore();
}
