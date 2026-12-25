import { type Box, type DrawShow, END_MS, type ShowFrame } from '../frame';
import {
  between,
  type Cell,
  cells,
  chance,
  fontOf,
  fromUnderLabel,
  glow,
  land,
  lay,
  metalFor,
  type Metal,
  mix,
  picture,
  PLAIN,
  settle,
  smooth,
  struck,
  underLabel,
  unit,
} from '../kit';
import { BULB, bulbPath, cloud, glassPictures, hall, REACH, sandTile, TILT, wallAt } from './sand-glass';

/*
 * The sand glass: golden sand runs from the upper bulb to the lower, both heaps true to the time left. In the last ten
 * seconds the picture moves in on the neck and the falling sand makes each number; at zero the last grain falls, and the
 * glass turns over in a cloud of gold. Lengths are shares of the glass's height, from its neck (sand-glass.ts).
 */

/** Where the neck stands on the canvas, and how large the glass is, in canvas pixels. */
interface Pose {
  x: number;
  y: number;
  u: number;
}
const blend = (a: Pose, b: Pose, p: number): Pose => ({
  x: mix(a.x, b.x, p),
  y: mix(a.y, b.y, p),
  u: a.u * (b.u / a.u) ** p,
});

/** A label stands at the top: the numbers are lower then. */
const labelled = (f: ShowFrame): boolean => f.numbers.y + f.numbers.h / 2 > f.h * 0.525;
/** The label's room is kept calm: what comes before it fades out there. */
function calm(ctx: CanvasRenderingContext2D, f: ShowFrame, strong: number): void {
  if (strong <= 0 || !labelled(f)) return;
  const room = picture('sand label', 128, 32, (c) => {
    const across = c.createLinearGradient(0, 0, 128, 0);
    const down = c.createLinearGradient(0, 0, 0, 32);
    for (const [g, edge] of [
      [across, 0.24],
      [down, 0.42],
    ] as const)
      for (let i = 0; i <= 10; i++)
        g.addColorStop(i / 10, `rgba(0, 0, 0, ${String(smooth(unit(Math.min(i, 10 - i) / 10 / edge)))})`);
    c.fillStyle = across;
    c.fillRect(0, 0, 128, 32);
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = down;
    c.fillRect(0, 0, 128, 32);
  });
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.globalAlpha = strong;
  ctx.drawImage(room, f.w * 0.24, f.h * 0.01, f.w * 0.52, f.h * 0.19);
  ctx.restore();
}

/** The poses and places of a canvas of this shape: beside the numbers on a wide one, above them on a tall one. */
function stage(f: ShowFrame): { rest: Pose; near: Pose; middle: Pose; time: Box; single: Box } {
  const { w, h, numbers } = f;
  const right = numbers.x + numbers.w;
  const low = numbers.y + numbers.h;
  const under = labelled(f);
  if (w > h * 1.1) {
    const u = Math.min(h * 0.88, w * 0.56);
    const rest = { x: w * 0.03 + u * 0.3, y: h * 0.485, u };
    const from = rest.x + u * 0.34;
    return {
      rest,
      near: { x: w * 0.215, y: h * 0.45, u: u * 1.8 },
      middle: under ? { x: w * 0.5, y: h * 0.57, u: u * 0.8 } : { x: w * 0.5, y: h * 0.485, u: u * 0.94 },
      time: { ...numbers, x: from, w: right - from },
      single: { x: w * 0.42, y: h * (under ? 0.15 : 0.07), w: w * 0.55, h: h * (under ? 0.79 : 0.86) },
    };
  }
  const u = Math.min(h * 0.53, w * 1.4);
  const rest = { x: w / 2, y: Math.max(h * 0.05, numbers.y + numbers.h - h * 0.17 - u * 1.06) + u / 2, u };
  const from = Math.max(numbers.y, rest.y + u * 0.56);
  return {
    rest,
    near: { x: w / 2, y: h * 0.17, u: u * 1.7 },
    middle: { x: w / 2, y: h / 2, u },
    time: { ...numbers, y: from, h: Math.max(low - from, h * 0.16) },
    single: { x: w * 0.04, y: h * 0.42, w: w * 0.92, h: h * 0.46 },
  };
}

/** Points all through a bulb, each standing for `w` of its room: what a heap holds is counted, so it looks right. */
const ROOM = Array.from({ length: 2400 }, (_, i) => {
  const s = BULB * chance(i, 11);
  const r = wallAt(s) * Math.sqrt(chance(i, 12));
  const round = 2 * Math.PI * chance(i, 13);
  return { x: r * Math.cos(round), z: r * Math.sin(round), y: s, w: wallAt(s) ** 2 };
});
const ALL = ROOM.reduce((sum, p) => sum + p.w, 0);
/** What all the sand fills of a bulb. */
const FULL = 0.6;
const at = new Float32Array(ROOM.length);

/** The bulb's outline, from its neck round its end, whose near half is seen, and back. */
const EDGE = [
  ...Array.from({ length: 41 }, (_, i) => ({ x: wallAt((BULB * i) / 40), y: (BULB * i) / 40 })),
  ...Array.from({ length: 11 }, (_, i) => {
    const v = 0.95 - 0.19 * i;
    return { x: wallAt(BULB) * v, y: BULB + wallAt(BULB) * TILT * Math.sqrt(1 - v * v) };
  }),
  ...Array.from({ length: 41 }, (_, i) => ({
    x: -wallAt(BULB - (BULB * i) / 40),
    y: BULB - (BULB * i) / 40,
  })),
];

/** A heap's top: a cone that rests at its own slope (`cone` 1), a hollow where it runs out (`dip` 1), leaning. */
interface Shape {
  cone: number;
  dip: number;
  lean: number;
}
const shapeAt = (s: Shape, x: number, z: number): number => {
  const r2 = x * x + z * z;
  return (
    s.cone * 0.56 * (Math.sqrt(r2 + 0.0006) - 0.0245) + s.dip * 0.075 * Math.exp(-r2 / 0.0042) + s.lean * x
  );
};

/** The height a heap of `share` of the sand comes to, in a bulb turned by `turn`. */
function levelOf(share: number, turn: number, shape: Shape): number {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  ROOM.forEach((p, i) => {
    const x = p.x * cos - p.y * sin;
    at[i] = p.x * sin + p.y * cos - shapeAt(shape, x, p.z);
  });
  let [high, low] = [-0.6, 0.6];
  const wanted = share * FULL * ALL;
  for (let n = 0; n < 14; n++) {
    const mid = (high + low) / 2;
    let sum = 0;
    for (let i = 0; i < at.length; i++) sum += (ROOM[i]?.w ?? 0) * unit(((at[i] ?? 0) - mid) * 120 + 0.5);
    if (sum > wanted) high = mid;
    else low = mid;
  }
  return (high + low) / 2;
}

/** The top of the lower heap when all the sand is in it. */
let last: number | undefined;
const floorOf = (): number => (last ??= levelOf(1, 0, { cone: 1, dip: 0, lean: 0 }));

/** Sand's own fill, its grains going with `down`. */
function sandFill(ctx: CanvasRenderingContext2D, u: number, down = 0): CanvasPattern | string {
  const fill = ctx.createPattern(sandTile(), 'repeat');
  if (!fill) return '#d69b34';
  const grain = Math.max(1 / 900, 0.8 / u);
  fill.setTransform(new DOMMatrix([grain, 0, 0, grain, 0, down]));
  return fill;
}

/**
 * The sand in one bulb, turned by `turn` (0: the lower one, as it stands). Gives the height of its top in the middle.
 */
function heap(ctx: CanvasRenderingContext2D, u: number, share: number, turn: number, shape: Shape): number {
  const level = levelOf(share, turn, shape);
  const top = (x: number) => level + shapeAt(shape, x, 0);
  if (share <= 0.0005) return top(0);
  // Where its top meets the glass, left and right, and the glass it lies against between them.
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const wall = EDGE.map((p) => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos }));
  const deep = wall.map((q) => q.y - top(q.x));
  const ends: { x: number; y: number }[] = [];
  let first = 0;
  wall.forEach((q, i) => {
    const [d, was] = [deep[i] ?? 0, deep.at(i - 1) ?? 0];
    if (d > 0 === was > 0) return;
    const from = wall.at(i - 1) ?? q;
    const k = was / (was - d);
    ends.push({ x: mix(from.x, q.x, k), y: mix(from.y, q.y, k) });
    if (d > 0) first = i;
  });
  ends.sort((a, b) => a.x - b.x);
  const [one, two] = [ends[0], ends.at(-1)];
  if (!one || !two || two.x - one.x < 0.001) return top(0);
  const [mid, half] = [(one.x + two.x) / 2, (two.x - one.x) / 2];
  const rim = (v: number, way: number) =>
    mix(one.y, two.y, (v + 1) / 2) + way * TILT * half * Math.sqrt(Math.max(0, 1 - v * v));
  const STEPS = 28;
  const steps = Array.from({ length: STEPS + 1 }, (_, i) => (2 * i) / STEPS - 1);
  const against = wall.map((_, i) => (first + i) % wall.length).filter((i) => (deep[i] ?? 0) > 0);
  // The wall is gone round one way or the other as the glass is turned: from its right end or its left.
  if ((wall[against[0] ?? 0]?.x ?? 0) < mid) against.reverse();
  const near = () => {
    for (const v of steps) ctx.lineTo(mid + v * half, rim(v, 1));
    for (const i of against) ctx.lineTo(wall[i]?.x ?? 0, wall[i]?.y ?? 0);
  };
  const far = () => {
    for (const v of steps) ctx.lineTo(mid + v * half, Math.min(top(mid + v * half), rim(v, -1)));
  };
  // All of it, grain by grain; then the light on what lies against the glass, under the near half of its rim.
  ctx.beginPath();
  far();
  for (const i of against) ctx.lineTo(wall[i]?.x ?? 0, wall[i]?.y ?? 0);
  ctx.fillStyle = sandFill(ctx, u, turn === 0 ? 0 : level);
  ctx.fill();
  const round = ctx.createLinearGradient(mid - half, 0, mid + half, 0);
  round.addColorStop(0, 'rgba(70, 30, 0, 0.5)');
  round.addColorStop(0.22, 'rgba(255, 226, 150, 0.12)');
  round.addColorStop(0.5, 'rgba(110, 56, 4, 0.22)');
  round.addColorStop(1, 'rgba(40, 14, 0, 0.78)');
  ctx.beginPath();
  near();
  ctx.fillStyle = round;
  ctx.fill();
  // Its top: the cone, or the open ring with its hollow.
  ctx.beginPath();
  far();
  for (const v of steps.reverse()) ctx.lineTo(mid + v * half, rim(v, 1));
  const lit = ctx.createLinearGradient(mid - half, 0, mid + half, 0);
  const cone = shape.cone > shape.dip;
  lit.addColorStop(0, cone ? 'rgba(255, 240, 190, 0.5)' : 'rgba(255, 236, 180, 0.45)');
  lit.addColorStop(0.44, cone ? 'rgba(255, 236, 170, 0.62)' : 'rgba(96, 44, 2, 0.6)');
  lit.addColorStop(0.56, cone ? 'rgba(170, 98, 20, 0.3)' : 'rgba(255, 244, 205, 0.7)');
  lit.addColorStop(1, 'rgba(70, 30, 0, 0.55)');
  ctx.fillStyle = lit;
  ctx.fill();
  return top(0);
}

/** Many grains in one stroke of the brush: `n` of them, each placed by `where` (x, y, its size), or left out. */
function grains(
  ctx: CanvasRenderingContext2D,
  ink: string,
  n: number,
  where: (i: number) => readonly [number, number, number] | null,
): void {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const p = where(i);
    if (!p) continue;
    const [x, y, r] = [p[0], p[1], p[2] * 0.75];
    ctx.moveTo(x - r, y);
    ctx.lineTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
  }
  ctx.fillStyle = ink;
  ctx.fill();
}
const INKS = ['#fff0bd', '#f0bf58', '#c98a2a'] as const;

/** The living stream from the neck to `floor`, the grains that jump where it lands, and the little slides. */
function stream(ctx: CanvasRenderingContext2D, u: number, time: number, floor: number, strong: number): void {
  const px = 1 / u;
  const wide = 0.0042 + 0.0035 * strong;
  const thread = ctx.createLinearGradient(-wide, 0, wide, 0);
  thread.addColorStop(0, 'rgba(255, 238, 180, 0.95)');
  thread.addColorStop(0.5, 'rgba(240, 190, 84, 0.95)');
  thread.addColorStop(1, 'rgba(150, 92, 20, 0.9)');
  ctx.beginPath();
  ctx.moveTo(-wide * 1.5, -0.012);
  ctx.quadraticCurveTo(-wide * 0.8, 0.02, -wide * 0.55, floor);
  ctx.lineTo(wide * 0.55, floor);
  ctx.quadraticCurveTo(wide * 0.8, 0.02, wide * 1.5, -0.012);
  ctx.fillStyle = thread;
  ctx.fill();
  const drop = Math.max(0.02, floor);
  const lasts = 260 + 900 * drop;
  INKS.forEach((ink, tone) => {
    grains(ctx, ink, 46, (i) => {
      const p = (time / lasts + chance(i, 20 + tone)) % 1;
      const out = (chance(i, 23 + tone) - 0.5) * wide * (1.4 + 3.4 * p);
      return [out, drop * p * (0.35 + 0.65 * p), Math.max(1.5 * px, 0.0028)];
    });
    // Where it lands: each grain jumps its own small arc.
    grains(ctx, ink, 16 + 12 * strong, (i) => {
      const n = time / 420 + chance(i, 30 + tone);
      const p = n % 1;
      const turn = Math.floor(n) * 31 + i;
      const out = (chance(turn, 33 + tone) - 0.5) * (0.075 + 0.05 * strong);
      const high = 0.02 + 0.04 * chance(turn, 36 + tone);
      return [out * p, floor - 4 * high * p * (1 - p) + 0.3 * Math.abs(out) * p, Math.max(1.4 * px, 0.0024)];
    });
    // The slides: now and then a handful runs down the cone, to a side of its own.
    grains(ctx, ink, 40, (i) => {
      const slide = i % 4;
      const n = time / 1900 + slide / 4;
      const turn = Math.floor(n) * 4 + slide;
      const side = (chance(turn, 40) - 0.5) * 2.6 + (chance(i, 41 + tone) - 0.5) * 0.7;
      const p = unit((n % 1) * 1.5 - 0.5 * chance(i, 44 + tone));
      if (p <= 0 || p >= 1) return null;
      const r = 0.15 * p ** 1.4;
      const y = floor + 0.56 * r + TILT * r * Math.cos(side);
      return Math.abs(r * Math.sin(side)) > wallAt(Math.min(BULB, y)) - 0.004 || y > BULB
        ? null
        : [r * Math.sin(side), y, Math.max(1.4 * px, 0.0026)];
    });
  });
}

/** The light of the hall round a glass that stands in `pose`. */
function light(ctx: CanvasRenderingContext2D, f: ShowFrame, pose: Pose, a: number): void {
  if (a <= 0) return;
  const { x, y, u } = pose;
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * a;
  ctx.drawImage(hall(stage(f).rest.u), x - 0.85 * u, y - 0.72 * u, 1.8 * u, 1.4 * u);
  ctx.globalAlpha = was;
}

/**
 * A pose that lasts, at the canvas's own size: what is behind the sand and what is before it. Laid down as they are they
 * cost a quarter of what the large pictures do.
 */
function posed(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  pose: Pose,
  part: 'back' | 'front',
  metal: Metal,
): void {
  const { x, y, u } = pose;
  const [from, to] = part === 'back' ? [0.85, 0.95] : [REACH.x, REACH.x];
  const start = Math.max(0, Math.floor(x - from * u));
  const wide = Math.min(f.w, Math.ceil(x + to * u)) - start;
  const name = `sand ${part}|${[f.w, f.h, x, u].map(Math.round).join('|')}|${metal.join()}`;
  const made = picture(name, wide, f.h, (on) => {
    on.imageSmoothingQuality = 'high';
    on.translate(-start, 0);
    if (part === 'back') light(on, f, pose, 1);
    const seen = glassPictures(stage(f).rest.u * 1.3, metal)[part];
    on.drawImage(seen, x - REACH.x * u, y - REACH.y * u, 2 * REACH.x * u, 2 * REACH.y * u);
  });
  ctx.drawImage(made, start, 0);
}

/** A river of gold that goes round the numbers, behind them: `strong` 0 to 1, `time` how far it has run. */
function river(ctx: CanvasRenderingContext2D, box: Box, time: number, strong: number): void {
  if (strong <= 0) return;
  ctx.save();
  ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
  ctx.rotate(-0.09);
  INKS.forEach((ink, tone) => {
    grains(ctx, ink, 260 * strong, (i) => {
      const lane = (chance(i, 110 + tone) + chance(i, 113 + tone) + chance(i, 116 + tone)) / 3 - 0.5;
      const round = 2 * Math.PI * chance(i, 119 + tone) + time * (1 - 0.5 * lane);
      const wave = 1 + lane * 0.5 + 0.04 * Math.sin(round * 3 + time * 1.7);
      // Its near side, below, is larger than its far side, above.
      const near = 0.5 + 0.5 * Math.sin(round);
      const size = box.h * (0.004 + 0.011 * chance(i, 122 + tone)) * (0.45 + 0.75 * near);
      return [box.w * 0.5 * wave * Math.cos(round), box.h * 0.5 * wave * Math.sin(round), size];
    });
  });
  ctx.restore();
}

/** Where the cloud of gold at the end has its middle, in shares of the canvas: from the last grain to the hall. */
const cloudAt = (f: ShowFrame, pose: Pose, out: number) => ({
  x: mix(pose.x / f.w, 0.5, out),
  y: mix((pose.y + floorOf() * pose.u) / f.h, 0.6, out),
});

/** Gold in the light: motes that hang and wander, and at the end a cloud of them that spreads and comes down. */
function dust(ctx: CanvasRenderingContext2D, f: ShowFrame, pose: Pose, rise: number, burst: number): void {
  const wide = f.w * 0.5;
  const small = Math.min(f.w, f.h);
  for (let i = 0; i < 60 + 40 * rise; i++) {
    const deep = 0.4 + chance(i, 50);
    const x = (chance(i, 51) + (f.t / 90000) * (0.4 + chance(i, 52)) * deep) % 1;
    const y = (chance(i, 53) + (f.t / 70000) * deep + 0.01 * Math.sin(f.t / 1700 + i)) % 1;
    const near = Math.sin(Math.PI * x) * Math.sin(Math.PI * y);
    const twinkle = 0.45 + 0.55 * Math.sin(f.t / (500 + 700 * chance(i, 54)) + i * 2.4);
    const r = small * (0.003 + 0.007 * chance(i, 55) * deep);
    glow(ctx, '#ffcf6a', pose.x - wide + 2 * wide * x, f.h * y, r, near * twinkle * (0.55 + 0.35 * rise));
  }
  if (burst <= 0) return;
  const out = settle(burst * 1.25);
  const from = cloudAt(f, pose, out);
  INKS.forEach((ink, tone) => {
    ctx.globalAlpha = mix(1, 0.7, burst);
    grains(ctx, ink, 190, (i) => {
      const round = 2 * Math.PI * chance(i, 60 + tone);
      const far = Math.sqrt(chance(i, 63 + tone)) * out;
      // Up and out, then down to lie on the ground, each in its own time.
      const ground = 0.9 + 0.1 * chance(i, 64 + tone);
      const y = from.y + 0.75 * Math.sin(round) * far + 0.42 * burst ** 1.6 * chance(i, 66 + tone);
      const sway = 0.008 * Math.sin(f.t / 700 + i) * out;
      const size = small * (0.002 + 0.0055 * chance(i, 69 + tone) ** 2);
      return [f.w * (from.x + 0.64 * Math.cos(round) * far + sway), f.h * Math.min(y, ground), size];
    });
  });
  ctx.globalAlpha = 1;
}

const points = new Map<string, Float32Array>();
const MANY = 330;
/** Points all over a character, in shares of its height from its middle: where the grains that make it go. */
function pointsOf(f: ShowFrame, ch: string): Float32Array {
  const name = `${f.font}|${ch}`;
  const made = points.get(name);
  if (made) return made;
  const list = new Float32Array(MANY * 2);
  const size = 96;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    ctx.font = fontOf(f, size);
    ctx.textAlign = 'center';
    ctx.fillText(ch, size / 2, size / 2 + size * 1.12 * 0.357);
    const seen = ctx.getImageData(0, 0, size, size).data;
    for (let i = 0, n = 0; n < MANY && i < 9000; i++) {
      const [x, y] = [Math.floor(chance(i, 70) * size), Math.floor(chance(i, 71) * size)];
      if ((seen[(y * size + x) * 4 + 3] ?? 0) < 128) continue;
      list.set([x / size - 0.5, y / size - 0.5], n * 2);
      n++;
    }
  }
  if (points.size > 24) points.clear();
  points.set(name, list);
  return list;
}

/** A band of light that goes over struck characters: `p` 0 to 1, from left to right. */
function gleam(ctx: CanvasRenderingContext2D, box: Box, p: number, strong: number, again: () => void): void {
  if (p <= 0 || p >= 1) return;
  const wide = box.h * 0.16;
  const x = mix(box.x - box.h * 0.6, box.x + box.w + box.h * 0.6, p);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = strong;
  for (const w of [wide, wide * 0.7, wide * 0.4]) {
    ctx.beginPath();
    ctx.moveTo(x - w + box.h * 0.25, box.y - box.h * 0.1);
    ctx.lineTo(x + w + box.h * 0.25, box.y - box.h * 0.1);
    ctx.lineTo(x + w - box.h * 0.25, box.y + box.h * 1.1);
    ctx.lineTo(x - w - box.h * 0.25, box.y + box.h * 1.1);
    ctx.clip();
    again();
  }
  ctx.restore();
}

/** The numbers as they stand beside the glass: a new one is poured in from its top. */
function time(ctx: CanvasRenderingContext2D, f: ShowFrame, box: Box): void {
  const metal = metalFor(f);
  const all = cells(f, box);
  for (const cell of all) {
    const made = struck(f, cell, metal, metal);
    const p = cell.changed ? smooth(between(f.since, 0, 300)) : 1;
    if (p >= 1) {
      lay(ctx, made, cell);
      continue;
    }
    const [top, tall] = [cell.y - cell.h * 0.2, cell.h * 1.4];
    const line = top + tall * p;
    const part = (from: number, to: number, ch: HTMLCanvasElement) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(cell.x - cell.h, from, cell.w + 2 * cell.h, to - from);
      ctx.clip();
      lay(ctx, ch, cell);
      ctx.restore();
    };
    part(top, line, made);
    if (cell.was.trim() !== '') part(line, top + tall, struck(f, { ...cell, ch: cell.was }, metal, metal));
    grains(ctx, INKS[0], 40, (i) => [
      cell.x + cell.w * chance(i, 80),
      line + cell.h * (0.02 + 0.16 * chance(i, 81) ** 2),
      cell.h * (0.006 + 0.008 * chance(i, 82)),
    ]);
  }
  const h = all[0]?.h ?? 0;
  const over = { x: box.x, y: box.y + (box.h - h) / 2, w: box.w, h };
  gleam(ctx, over, f.past === null ? ((f.t % 6000) - 700) / 1500 : 0, 0.13, () => {
    for (const cell of all) if (!cell.changed || f.since > 300) lay(ctx, struck(f, cell, metal, metal), cell);
  });
}

/** One of the last ten at its largest, of its size: it lands a little past its place, and grows a little in its second. */
const MOST = 1.007;
/** The room of one of the last ten in theirs: all of it, or as much as a label leaves. */
function roomOf(ctx: CanvasRenderingContext2D, f: ShowFrame, box: Box, n: number): Box {
  const own = { y: box.y + box.h / 2, h: cells({ ...f, text: String(n), was: '' }, box)[0]?.h ?? box.h };
  const at = underLabel(ctx, f, own, PLAIN.rim / 2, MOST);
  return at === own ? box : { ...box, y: at.y - at.h / 2, h: at.h };
}

/** One of the last ten: the sand pours out of the glass and makes it, a beat a second. */
function single(ctx: CanvasRenderingContext2D, f: ShowFrame, all: Box, neck: Pose, left: number): void {
  const n = Math.ceil(left / 1000);
  const box = roomOf(ctx, f, all, n);
  // Started, paused or drawn once, it stands: made long since, and nothing of the number before it.
  const since = Math.min(f.since, 1000);
  const loud = 1 - n / 11;
  const one = { ...f, text: String(n), was: '' };
  const metal = metalFor(f);
  const places = cells(one, box);
  const mid = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  const tall = places[0]?.h ?? box.h;
  const beat = settle(since / 260) * (1 - 0.75 * smooth(between(since, 200, 1000)));
  glow(ctx, '#f0a83a', mid.x, mid.y, tall * 0.62, 0.22 + (0.2 + 0.2 * loud) * beat);
  river(
    ctx,
    { x: mid.x - tall * 0.62, y: mid.y - tall * 0.32, w: tall * 1.24, h: tall * 0.86 },
    -left / 900,
    0.45 + 0.4 * loud,
  );
  // A ring of dust goes out from behind it.
  const out = settle(since / 1000);
  ctx.globalAlpha = 0.9 * (1 - out);
  grains(ctx, INKS[1], 70 + 60 * loud, (i) => {
    const round = 2 * Math.PI * chance(i + n * 131, 90);
    const r = tall * (0.3 + (0.42 + 0.18 * loud) * out * (0.75 + 0.4 * chance(i, 91)));
    return [mid.x + r * Math.cos(round), mid.y + r * Math.sin(round), tall * (0.005 + 0.008 * chance(i, 92))];
  });
  ctx.globalAlpha = 1;
  const face = (cell: Cell) => struck(f, cell, metal, metal);
  const size = land(since / 420) * (1 + 0.045 * smooth(since / 1000));
  ctx.globalAlpha = smooth(between(since, 25, 130));
  const numbers = () => {
    for (const cell of places) lay(ctx, face(cell), cell, mix(0.9, 1, size));
  };
  numbers();
  ctx.globalAlpha = 1;
  const across = tall * 0.62 * places.length;
  gleam(
    ctx,
    { x: mid.x - across / 2, y: mid.y - tall / 2, w: across, h: tall },
    (since - 330) / 640,
    0.16,
    numbers,
  );
  // It is sand still: a little of it runs down from it all the time.
  INKS.forEach((ink, tone) => {
    grains(ctx, ink, 34, (i) => {
      const cell = places[i % places.length];
      if (!cell) return null;
      const list = pointsOf(f, cell.ch);
      const p = (n - left / 1000 + chance(i, 100 + tone)) % 1;
      const at = (i * 3 + tone) * 2;
      const y = cell.y + cell.h / 2 + (list[at + 1] ?? 0) * cell.h + tall * 0.55 * p * p;
      const r = tall * (0.004 + 0.006 * chance(i, 103)) * Math.sin(Math.PI * p);
      return [cell.x + cell.w / 2 + (list[at] ?? 0) * cell.h * 1.03, y, r];
    });
  });
  // The grains that make it, out of the neck in a curl.
  INKS.forEach((ink, tone) => {
    grains(ctx, ink, places.length * 110, (i) => {
      const cell = places[i % places.length];
      if (!cell) return null;
      const list = pointsOf(f, cell.ch);
      const at = (Math.floor(i / places.length) * 3 + tone) * 2;
      const p = settle(between(since, 160 * chance(i, 93 + tone) - 60, 330 + 160 * chance(i, 93 + tone)));
      if (p >= 1) return null;
      const to = {
        x: cell.x + cell.w / 2 + (list[at] ?? 0) * cell.h,
        y: cell.y + cell.h / 2 + (list[at + 1] ?? 0) * cell.h,
      };
      const curl = Math.sin(Math.PI * p) * tall * (0.16 + 0.3 * chance(i, 96 + tone));
      return [mix(neck.x, to.x, p), mix(neck.y, to.y, p) - curl, tall * (0.005 + 0.007 * chance(i, 97))];
    });
  });
  if (n < 10) gone(ctx, f, all, n + 1, since);
}

/** A number that has been runs out as sand. */
function gone(ctx: CanvasRenderingContext2D, f: ShowFrame, box: Box, n: number, since: number): void {
  const p = since / 750;
  if (p >= 1) return;
  const metal = metalFor(f);
  for (const cell of cells({ ...f, text: String(n), was: '' }, roomOf(ctx, f, box, n))) {
    const list = pointsOf(f, cell.ch);
    ctx.globalAlpha = 1 - between(since, 0, 110);
    if (since < 110)
      fromUnderLabel(ctx, f, () => {
        lay(ctx, struck(f, cell, metal, metal), cell, 1.045);
      });
    ctx.globalAlpha = 1 - p * p;
    INKS.forEach((ink, tone) => {
      grains(ctx, ink, MANY / 3, (i) => {
        const at = (i * 3 + tone) * 2;
        const fall = cell.h * p * p * (0.35 + 0.8 * chance(i, 98 + tone));
        const x = cell.x + cell.w / 2 + (list[at] ?? 0) * cell.h * (1 + 0.15 * p);
        return [x, cell.y + cell.h / 2 + (list[at + 1] ?? 0) * cell.h + fall, cell.h * 0.012];
      });
    });
  }
  ctx.globalAlpha = 1;
}

/** Where its time stands. */
export const sandTime = (f: ShowFrame): Box => stage(f).time;

export const sand: DrawShow = (ctx, f) => {
  const { rest, near, middle, time: beside, single: alone } = stage(f);
  const left = f.left;
  const past = f.past === null ? null : Math.min(f.past, END_MS);
  const share = left === null ? 0.62 : unit(f.share);
  const rise = left === null ? 0 : between(left, 60_000, 10_000);
  const close = left === null || past !== null ? 0 : smooth(between(left, 10_500, 9_300));
  // The turn at zero: the last grain lands, the picture draws back, the glass goes over, and the sand runs anew.
  const drawn = past === null ? 0 : smooth(between(past, 700, 1500));
  const over = past === null ? 0 : smooth(between(past, 1200, 2450));
  const home = f.text === '' ? 0 : smooth(between(past ?? 0, 2250, 3000));
  let pose = blend(rest, near, close);
  if (past !== null) {
    const nearest = { ...near, x: mix(near.x, middle.x, smooth(between(past, 0, 900))) };
    pose = blend(blend(nearest, middle, drawn), rest, home);
  }
  const { u } = pose;
  const metal = metalFor({ ...f, warn: null });
  const landed = past === null ? 0 : between(past, 640, END_MS);

  // The two poses that last are laid down as pictures; between them, and at zero, the glass is drawn as it goes.
  const lasting = past === null && (close === 0 || close === 1);
  if (lasting) posed(ctx, f, pose, 'back', metal);
  else light(ctx, f, pose, 1);
  const about = {
    x: beside.x - beside.w * 0.02,
    y: beside.y - beside.h * 0.12,
    w: beside.w * 1.04,
    h: beside.h * 1.24,
  };
  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.scale(u, u);
  if (f.message) ctx.globalAlpha = mix(1, 0.42, smooth(between(past ?? 0, 250, 1300)));
  const turn = Math.PI * over;
  const whole = (part: 'back' | 'front') => {
    const made = glassPictures(rest.u * 1.3, metal)[part];
    const a = ctx.globalAlpha;
    const put = (angle: number, seen: number) => {
      if (seen <= 0) return;
      ctx.save();
      ctx.rotate(angle);
      ctx.globalAlpha = a * seen;
      ctx.drawImage(made, -REACH.x, -REACH.y, 2 * REACH.x, 2 * REACH.y);
      ctx.restore();
    };
    // Turned over it looks as it stood: half way the one picture gives way to the other.
    const swap = smooth(between(over, 0.36, 0.64));
    put(turn, swap < 1 ? 1 : 0);
    put(turn - Math.PI, swap);
  };
  if (landed > 0) {
    // The cloud's light, behind the glass: one rise, one slow fall.
    ctx.save();
    ctx.resetTransform();
    const out = settle(landed * 1.25);
    const from = cloudAt(f, pose, out);
    const large = 0.35 + 0.9 * out;
    ctx.globalAlpha = 0.95 * Math.sin(Math.PI * Math.sqrt(landed));
    ctx.drawImage(
      cloud(),
      f.w * (from.x - large / 2),
      f.h * (from.y - 0.06 - large / 2),
      f.w * large,
      f.h * large,
    );
    ctx.restore();
  }
  if (!lasting) whole('back');
  if (past === null) {
    const flow = left === null ? f.t : 360_000_000 - left;
    heap(ctx, u, share, Math.PI, { cone: 0, dip: 1, lean: 0 });
    const floor = heap(ctx, u, 1 - share, 0, { cone: 1, dip: 0, lean: 0 });
    stream(ctx, u, flow, Math.min(floor, BULB), Math.max(0.4 * rise, close));
  } else {
    const settled = smooth(between(over, 0.75, 1));
    const lean = 0.55 * Math.sin(Math.PI * over) ** 2 * (over < 0.5 ? 1 : 0.6);
    const anew = 0.05 * settled * between(past, 2200, END_MS);
    heap(ctx, u, 1 - anew, turn, { cone: 1 - smooth(between(over, 0, 0.3)), dip: settled, lean });
    if (past > 1400) {
      // It streams through the neck as soon as the full bulb is the higher one, straight down however the glass leans.
      ctx.save();
      ctx.rotate(turn - Math.PI);
      ctx.clip(bulbPath(1));
      ctx.rotate(Math.PI - turn);
      const floor = anew > 0 ? heap(ctx, u, anew, 0, { cone: 1, dip: 0, lean: 0 }) : BULB;
      if (over > 0.5) stream(ctx, u, f.t, Math.min(floor, BULB * between(over, 0.5, 0.8)), 0.6);
      ctx.restore();
    }
    // The last grain, slowly, with its light.
    if (past < 1000) {
      const p = between(past, 0, 640);
      const y = mix(0.004, floorOf(), p * p * 0.6 + p * 0.4);
      const shine = 1 - between(past, 640, 1000);
      glow(ctx, '#ffe9a8', 0, y, 0.034 + 0.03 * p, shine);
      const was = ctx.globalAlpha;
      ctx.globalAlpha = was * shine;
      grains(ctx, '#fffbe6', 1, () => [0, y, 0.007]);
      for (const [x, tall] of [
        [0.05, 0.0016],
        [0.0016, 0.05],
      ] as const) {
        ctx.beginPath();
        ctx.ellipse(0, y, x * (0.6 + p), tall * (0.6 + p), 0, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.globalAlpha = was;
    }
  }
  if (!lasting) whole('front');
  if (past !== null && past > 640 && past < 1500) {
    const p = settle(between(past, 640, 1500));
    ctx.save();
    ctx.translate(0, floorOf() + 0.02 * p);
    ctx.scale(1, 0.3);
    ctx.strokeStyle = '#ffe6a0';
    ctx.globalAlpha = 0.9 * (1 - p);
    ctx.lineWidth = 0.012 * (1 - p) + 0.002;
    ctx.beginPath();
    ctx.arc(0, 0, 0.03 + 0.42 * p, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  if (lasting) posed(ctx, f, pose, 'front', metal);
  dust(ctx, f, pose, rise, landed);

  if (past !== null) {
    if (past < 1000) {
      // The river leaves the numbers, wider and wider.
      const p = past / 1000;
      const [w, h] = [alone.h * (1.24 + 1.6 * settle(p)), alone.h * (0.86 + 1.1 * settle(p))];
      ctx.globalAlpha = (1 - p) ** 1.5;
      const [x, y] = [alone.x + alone.w / 2, alone.y + alone.h * 0.61];
      river(ctx, { x: x - w / 2, y: y - h / 2, w, h }, past / 700, 0.85);
      ctx.globalAlpha = 1;
    }
    gone(ctx, f, alone, 1, past);
    if (f.text !== '') {
      ctx.globalAlpha = smooth(between(past, 2680, 3100));
      time(ctx, { ...f, since: Infinity }, beside);
      ctx.globalAlpha = 1;
    }
  } else if (left !== null && left <= 10_000) {
    // The time gives way to the ten alone.
    const was = 1 - between(f.since, 0, 110);
    if (left > 9000 && was > 0) {
      ctx.globalAlpha = was;
      time(ctx, { ...f, text: f.was, since: Infinity }, beside);
      ctx.globalAlpha = 1;
    }
    single(ctx, f, alone, pose, left);
  } else {
    river(ctx, about, -(left ?? 0) / 1400, rise * (1 - close));
    time(ctx, f, beside);
  }
  calm(ctx, f, 0.9 * (past === null ? close : 1 - smooth(between(past, 700, 1300))));
};
