import { type Box, type DrawShow, END_MS, type ShowFrame } from './frame';
import {
  between,
  type Cell,
  cells,
  chance,
  clear,
  fontOf,
  glow,
  greatBox,
  kept,
  land,
  lastSecond,
  picture,
  type Metal,
  metalFill,
  metalFor,
  mix,
  put,
  rays,
  RICH_GOLD,
  settle,
  sheen,
  sheet,
  bench,
  smooth,
  tone,
  unit,
} from './kit';

/*
 * Liquid gold (alpha.31): the time as glass vessels, one bent tube a digit, with molten gold in them as high as the time
 * left. A digit is one line of a pen, so a change is the glass flowing from one line to the next. The last ten seconds
 * fill one great number to its brim; at zero it brims over.
 */

type Point = readonly [x: number, y: number];

/** A part of an oval; turns go clockwise from the right. */
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number): Point[] =>
  Array.from({ length: 33 }, (_, i) => {
    const a = 2 * Math.PI * mix(from, to, i / 32);
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
const SIX: Point[] = [
  ...Array.from({ length: 17 }, (_, i): Point => {
    const p = i / 17;
    return [mix(mix(0.46, 0.04, p), mix(0.04, 0, p), p), mix(mix(0, 0.2, p), mix(0.2, 0.69, p), p)];
  }),
  ...arc(0.27, 0.69, 0.27, 0.31, 0.5, -0.5),
];
/** Each character as the pen goes, in a place 0.54 wide and 1 high. */
const PEN: Record<string, Point[]> = {
  '0': [
    ...arc(0.27, 0.29, 0.27, 0.29, 0.75, 0.5),
    ...arc(0.27, 0.71, 0.27, 0.29, 0.5, 0),
    ...arc(0.27, 0.29, 0.27, 0.29, 0, -0.25),
  ],
  '1': [
    [0.13, 0.2],
    [0.36, 0],
    [0.36, 1],
  ],
  '2': [...arc(0.27, 0.27, 0.26, 0.27, 0.5, 1.09), [0, 1], [0.54, 1]],
  '3': [...arc(0.26, 0.24, 0.25, 0.24, 0.56, 1.25), ...arc(0.26, 0.74, 0.28, 0.26, 0.75, 1.44)],
  '4': [
    [0.42, 1],
    [0.42, 0],
    [-0.02, 0.7],
    [0.58, 0.7],
  ],
  '5': [[0.49, 0], [0.08, 0], [0.05, 0.45], ...arc(0.26, 0.68, 0.28, 0.32, 0.63, 1.41)],
  '6': SIX,
  '7': [
    [0, 0],
    [0.54, 0],
    [0.18, 1],
  ],
  '8': [...arc(0.27, 0.23, 0.23, 0.23, 0.25, -0.75), ...arc(0.27, 0.73, 0.28, 0.27, 0.75, 1.75)],
  '9': SIX.map(([x, y]): Point => [0.54 - x, 1 - y]).reverse(),
  '-': [
    [0.08, 0.5],
    [0.46, 0.5],
  ],
  ':': [
    ...Array.from({ length: 8 }, (): Point => [0.27, 0.27]),
    ...Array.from({ length: 8 }, (): Point => [0.27, 0.77]),
  ],
};
const STEPS = 64;
const TUBE = 0.165;
/** Between two drops from the glass into the pool (ms). */
const DRIP = 2900;
/** How long the last number takes to go down into the pool at zero (ms). */
const SINKS = 420;
/** The pen's line in as many steps as every other's, its corners bent as blown glass is. */
function evenly(pen: Point[]): Point[] {
  const long = pen.reduce<number[]>((sum, [x, y], i) => {
    const [a, b] = pen[i - 1] ?? [x, y];
    return [...sum, (sum[i - 1] ?? 0) + Math.hypot(x - a, y - b)];
  }, []);
  const all = long[long.length - 1] ?? 0;
  let k = 0;
  let line = Array.from({ length: STEPS }, (_, i): Point => {
    const at = (all * i) / (STEPS - 1);
    while (k < pen.length - 2 && (long[k + 1] ?? 0) < at) k++;
    const [a, b] = [pen[k] ?? [0, 0], pen[k + 1] ?? [0, 0]];
    const p = between(at, long[k] ?? 0, Math.max(long[k + 1] ?? 0, (long[k] ?? 0) + 1e-9));
    return [mix(a[0], b[0], p), mix(a[1], b[1], p)];
  });
  const [one, last] = [pen[0] ?? [0, 0], pen[pen.length - 1] ?? [0, 0]];
  const round = Math.hypot(one[0] - last[0], one[1] - last[1]) < 0.01;
  for (let pass = 0; pass < 3; pass++)
    line = line.map((at, i): Point => {
      const a = line[i - 1] ?? (round ? line[STEPS - 2] : undefined);
      const b = line[i + 1] ?? (round ? line[1] : undefined);
      return a && b ? [(a[0] + 2 * at[0] + b[0]) / 4, (a[1] + 2 * at[1] + b[1]) / 4] : at;
    });
  return line;
}
const LINES = Object.fromEntries(
  Object.entries(PEN).map(([ch, pen]) => [
    ch,
    ch === ':' ? Array.from({ length: STEPS }, (_, i) => pen[i < STEPS / 2 ? 0 : 8] ?? [0, 0]) : evenly(pen),
  ]),
) as Partial<Record<string, Point[]>>;

/** Where a cell's line runs on the canvas. */
function lineIn(cell: Cell): Point[] | null {
  const line = LINES[cell.ch];
  if (!line) return null;
  const s = cell.h * 0.735;
  const [x, y] = [cell.x + cell.w / 2 - 0.27 * s, cell.y + (cell.h - s) / 2];
  return line.map(([a, b]) => [x + a * s, y + b * s]);
}

/** The glass as it stands: one path of every tube, and what the gold and the drops need of it. */
interface Glass extends Box {
  path: Path2D;
  /** What its tubes are when they stand; '' while they flow. */
  as: string;
  tube: number;
  lines: Point[][];
  /** How low the numbers stand: the pool lies a little under it. */
  foot: number;
  /** The characters that are no vessel (AM, PM), in plain metal. */
  plain: Cell[];
}
function glassOf(f: ShowFrame, second: number | null): Glass {
  const row = (text: string) => cells({ ...f, text });
  const great = (n: number) => cells({ ...f, text: String(n) }, greatBox(f));
  // At zero the last number goes down into the pool, and what the time says now comes up out of it.
  const ends = f.past !== null && f.past < SINKS;
  const to = ends ? great(1) : second === null ? row(f.text) : great(second);
  const from = second !== null && second < 10 ? great(second + 1) : row(f.was === '' ? f.text : f.was);
  // Quick at first: between two numbers it is none, so it is there within a few frames.
  const p = f.past !== null && f.past < 1000 ? 1 : 1 - (1 - unit(f.since / 190)) ** 4;
  const path = new Path2D();
  const lines: Point[][] = [];
  const more = from.length - to.length;
  const flow = (a: Cell | undefined, b: Cell | undefined) => {
    const after = b && lineIn(b);
    if (!b || !after) return;
    const before = p < 1 && a ? (lineIn(a) ?? after) : after;
    const line = after.map(([x, y], i): Point => {
      const [u, v] = before[i] ?? [x, y];
      return [mix(u, x, p), mix(v, y, p)];
    });
    lines.push(line);
    line.forEach(([x, y], i) => {
      // A colon is two balls: the pen lifts between them.
      const lifts = i === 0 || (i === STEPS / 2 && (b.ch === ':' || (a?.ch === ':' && p < 1)));
      if (lifts) path.moveTo(x, y);
      path.lineTo(x + (lifts ? 0.01 : 0), y);
    });
  };
  // What has no place in the new time flows into its first character.
  if (p < 1) for (let i = 0; i < more; i++) flow(from[i], to[0]);
  to.forEach((cell, i) => {
    flow(from[more + i] ?? from[0], cell);
  });
  const [a, b] = [from[0] ?? to[0], to[0] ?? from[0]];
  const h = a && b ? mix(a.h, b.h, p) : f.numbers.h;
  const all = lines.flat();
  const [xs, ys] = [all.map(([x]) => x), all.map(([, y]) => y)];
  const tube = h * TUBE;
  const below = (row: Cell[]) => (row[0] ? row[0].y + row[0].h * 0.95 : f.numbers.y + f.numbers.h);
  const [x, y] = [Math.min(...xs) - tube / 2, Math.min(...ys) - tube / 2];
  return {
    path,
    as: p < 1 ? '' : JSON.stringify(to),
    tube,
    lines,
    foot:
      f.past === null
        ? mix(below(from), below(to), p)
        : mix(below(great(1)), below(row(f.text)), smooth(between(f.past, 200, 1100))),
    plain: to.filter((cell) => !LINES[cell.ch] && cell.ch.trim() !== ''),
    x,
    y,
    w: Math.max(...xs) + tube / 2 - x,
    h: Math.max(...ys) + tube / 2 - y,
  };
}

/** Light and dark running through molten metal: a square that meets itself on every side. */
const molten = (metal: Metal): HTMLCanvasElement =>
  picture(`molten ${metal[1]}`, 256, 256, (ctx) => {
    const size = 256;
    const noise = (x: number, y: number, n: number, salt: number): number => {
      const [i, j] = [Math.floor(x * n), Math.floor(y * n)];
      const at = (a: number, b: number) => chance((((a % n) + n) % n) * 97 + (((b % n) + n) % n), salt);
      const [p, q] = [smooth(x * n - i), smooth(y * n - j)];
      return mix(mix(at(i, j), at(i + 1, j), p), mix(at(i, j + 1), at(i + 1, j + 1), p), q);
    };
    const picture = ctx.createImageData(size, size);
    const [bright, dark] = [tone(metal[0], 0.3), tone(metal[4], -0.3)].map((hex) =>
      [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)),
    );
    for (let i = 0; i < size * size; i++) {
      const [x, y] = [(i % size) / size, Math.floor(i / size) / size];
      const bent = x + 0.16 * noise(x, y, 4, 1);
      const ridge = 1 - Math.abs(2 * noise(bent, y + 0.12 * noise(x, y, 5, 2), 5, 3) - 1);
      const v = ridge * 0.75 + 0.25 * noise(x, y, 14, 4);
      const lit = v > 0.62;
      (lit ? bright : dark)?.forEach((k, at) => (picture.data[i * 4 + at] = k));
      picture.data[i * 4 + 3] = 255 * (lit ? unit((v - 0.62) * 2.4) * 0.6 : unit((0.55 - v) * 1.8) * 0.7);
    }
    ctx.putImageData(picture, 0, 0);
  });

/** The same as a tile `side` pixels wide, as it is laid in tubes that stand. */
const flowing = (metal: Metal, side: number): HTMLCanvasElement =>
  picture(`flowing ${metal[1]} ${String(side)}`, side, side, (ctx) => {
    const pattern = ctx.createPattern(molten(metal), 'repeat');
    if (!pattern) return;
    pattern.setTransform(new DOMMatrix([side / 256, 0, 0, side / 256, 0, 0]));
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, side, side);
  });

/** A round drop of the metal, lit from the upper left. */
const bead = (metal: Metal): HTMLCanvasElement =>
  picture(`bead ${metal[1]}`, 64, 64, (ctx) => {
    const g = ctx.createRadialGradient(24, 21, 1, 32, 32, 30);
    [0.98, 0.86, 0.62, 0.36, 0.16, 0.42].forEach((v, i) => {
      g.addColorStop([0, 0.16, 0.42, 0.72, 0.92, 1][i] ?? 1, sheen(metal, v));
    });
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(32, 32, 30, 0, 7);
    ctx.fill();
  });
/** A drop on its way, drawn out along it. */
function drop(
  ctx: CanvasRenderingContext2D,
  picture: HTMLCanvasElement,
  at: Point,
  way: Point,
  r: number,
): void {
  const long = 1 + Math.min(0.55, 0.6 * Math.hypot(way[0], way[1]));
  ctx.save();
  ctx.translate(at[0], at[1]);
  ctx.rotate(Math.atan2(way[1], way[0]));
  ctx.scale(long, 1 / Math.sqrt(long));
  ctx.rotate(-Math.atan2(way[1], way[0]));
  ctx.drawImage(picture, -r, -r, 2 * r, 2 * r);
  ctx.restore();
}

/** Where the thrown-up gold stands highest: jets at uneven places, no two alike. */
const JETS = Array.from({ length: 13 }, (_, k) => ({
  at: ((k + 0.7 * chance(k, 70)) / 13) * 2 * Math.PI,
  up: mix(0.2, 0.6, chance(k, 71)),
  wide: mix(0.075, 0.13, chance(k, 72)),
}));
const jetsAt = (a: number): number =>
  JETS.reduce((sum, jet) => {
    const off = Math.abs(((a - jet.at + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    return off > 0.5 ? sum : sum + jet.up * Math.exp(-((off / jet.wide) ** 2));
  }, 0);

/** One half of the crown the gold throws up, the far one or the near one: its wall `up` high, its jets more. */
function crown(
  ctx: CanvasRenderingContext2D,
  metal: Metal,
  at: Point,
  r: number,
  up: number,
  jets: number,
  opens: number,
  near: boolean,
): void {
  const M = 140;
  const flat = 0.17;
  const place = (a: number) => {
    const jet = jetsAt(a);
    const high = up * 0.36 + jets * jet;
    const wide = r * (1 + opens * (0.25 + 0.6 * jet));
    return {
      foot: [at[0] + r * Math.cos(a), at[1] + r * flat * Math.sin(a)] as const,
      rim: [at[0] + wide * Math.cos(a), at[1] + wide * flat * Math.sin(a) - high] as const,
      jet,
    };
  };
  const from = near ? 0 : Math.PI;
  const line = Array.from({ length: M + 1 }, (_, i) => place(from + (Math.PI * i) / M));
  // Straight up at first, then outward: the bend of each blade.
  const bend = (p: (typeof line)[number]): Point => [
    mix(p.foot[0], p.rim[0], 0.22),
    mix(p.foot[1], p.rim[1], 0.62),
  ];
  for (let i = 0; i < M; i++) {
    const [p, q] = [line[i], line[i + 1]];
    if (!p || !q) continue;
    const [b, c] = [bend(p), bend(q)];
    const a = from + (Math.PI * (i + 0.5)) / M;
    // Each jet is a fold: the side of it that looks left has the light.
    const fold = (q.jet - p.jet) * 3.6 * (near ? 1 : -1);
    const side = 0.13 * Math.cos(a + (near ? 2.5 : -0.6));
    ctx.fillStyle = sheen(metal, (near ? 0.52 : 0.3) - fold + side);
    ctx.beginPath();
    ctx.moveTo(p.foot[0] + (near ? 1 : -1), p.foot[1]);
    ctx.quadraticCurveTo(b[0] + (near ? 1 : -1), b[1], p.rim[0] + (near ? 1 : -1), p.rim[1]);
    ctx.lineTo(q.rim[0], q.rim[1]);
    ctx.quadraticCurveTo(c[0], c[1], q.foot[0], q.foot[1]);
    ctx.fill();
  }
  // The foot is deep, the rim thin and full of light.
  ctx.beginPath();
  for (const p of line) ctx.lineTo(p.rim[0], p.rim[1]);
  for (const p of [...line].reverse()) ctx.lineTo(p.foot[0], p.foot[1]);
  const depth = ctx.createLinearGradient(0, at[1] - Math.max(up, jets) * 0.75, 0, at[1] + r * flat);
  depth.addColorStop(0, clear(metal[0], near ? 0.5 : 0.3));
  depth.addColorStop(0.45, clear(metal[1], 0));
  depth.addColorStop(0.72, clear(tone(metal[4], -0.5), near ? 0.12 : 0.3));
  depth.addColorStop(1, clear(tone(metal[4], -0.5), 0.6));
  ctx.fillStyle = depth;
  ctx.fill();
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const [wide, v, off] of [
    [0.045, 0.55, 0],
    [0.014, 0.94, -0.01],
  ] as const) {
    ctx.strokeStyle = sheen(metal, v);
    ctx.lineWidth = Math.min(r, jets) * wide;
    ctx.beginPath();
    for (const p of line) ctx.lineTo(p.rim[0] + jets * off, p.rim[1] + jets * off);
    ctx.stroke();
  }
  const picture = bead(metal);
  JETS.forEach((jet, k) => {
    if (jet.at < Math.PI !== near) return;
    const [x, y] = place(jet.at).rim;
    const size = Math.min(r, jets) * jet.wide * mix(0.35, 0.6, chance(k, 73));
    ctx.drawImage(picture, x - size, y - size * 1.1, size * 2, size * 2);
  });
}

/** A strand of gold thrown on an arc: round, thinning to its ends, lit along its upper left. */
function strand(
  ctx: CanvasRenderingContext2D,
  metal: Metal,
  line: readonly Point[],
  wide: number,
  n: number,
): void {
  const long = line.length;
  if (long < 3) return;
  const sides = line.map((at, i) => {
    const [a, b] = [line[i - 1] ?? at, line[i + 1] ?? at];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // Beads along it, as a pulled thread of honey has.
    const w =
      wide *
      Math.sin(Math.PI * ((i + 0.5) / long)) ** 0.8 *
      (0.62 + 0.38 * Math.sin((i / long) * 13 + n * 2));
    return [(-(b[1] - a[1]) / d) * w, ((b[0] - a[0]) / d) * w] as const;
  });
  for (const [k, v, off] of [
    [1, 0.24, 0],
    [0.74, 0.5, -0.1],
    [0.45, 0.68, -0.22],
    [0.16, 1, -0.36],
  ] as const) {
    ctx.fillStyle = sheen(metal, v);
    ctx.beginPath();
    line.forEach(([x, y], i) => {
      const [nx, ny] = sides[i] ?? [0, 0];
      ctx.lineTo(x + nx * k + off * wide, y + ny * k + off * wide);
    });
    for (let i = long - 1; i >= 0; i--) {
      const [x, y] = line[i] ?? [0, 0];
      const [nx, ny] = sides[i] ?? [0, 0];
      ctx.lineTo(x - nx * k + off * wide, y - ny * k + off * wide);
    }
    ctx.fill();
  }
}

/** What is thrown up at zero, `far` side or near: strands on arcs, and drops. */
function thrown(ctx: CanvasRenderingContext2D, f: ShowFrame, metal: Metal, at: Point, far: boolean): void {
  const s = (f.past ?? 0) / 1000;
  const { h } = f;
  // Under a message it goes out to the sides.
  const [lift, out] = f.message ? [0.7, 0.75] : [1, 0.24];
  const g = h * 1.75;
  const picture = bead(metal);
  for (let k = far ? 0 : 1; k < 18; k += 2) {
    const vx = (k % 4 < 2 ? 1 : -1) * h * mix(0.2, 0.95, chance(k, 51));
    const vy = -h * mix(1.0, 1.62, chance(k, 52)) * lift;
    const line: Point[] = [];
    for (let j = 0; j <= 34; j++) {
      const q = s - chance(k, 53) * 0.25 - j * mix(0.004, 0.011, chance(k, 55));
      if (q < 0) break;
      const y = at[1] + vy * q + (g * q * q) / 2;
      if (y < at[1]) line.push([at[0] + vx * (q + out), y]);
    }
    strand(ctx, metal, line, h * mix(0.006, 0.017, chance(k, 54)), k);
  }
  for (let k = far ? 0 : 1; k < 120; k += 2) {
    const q = s - chance(k, 61) * 0.45;
    if (q < 0) continue;
    const vx = (chance(k, 62) - 0.5) * h * 2;
    const vy = -h * mix(0.55, 1.7, chance(k, 63)) * lift;
    const y = at[1] + vy * q + (g * q * q) / 2;
    if (y > at[1]) continue;
    const r = h * mix(0.003, 0.021, chance(k, 64) ** 4);
    drop(ctx, picture, [at[0] + vx * (q + out), y], [vx / h, (vy + g * q) / h], r);
  }
}

/** The light the gold gives: a warm air round the numbers, rays turning in it, and the glow of the pool, `at`. */
function warm(ctx: CanvasRenderingContext2D, f: ShowFrame, metal: Metal, strong: number, at: Box): void {
  const [x, y] = [f.w / 2, f.numbers.y + f.numbers.h / 2];
  const r = Math.min(f.w * 0.5, f.h * 0.85);
  // Put together at a quarter of the size, as soft as it is: a gradient and two turned pictures are dear without a chip.
  const [w, h] = [Math.ceil(f.w / 4), Math.ceil(f.h / 4)];
  const soft = bench('warm', w, h);
  if (!soft) return;
  const air = soft.createRadialGradient(x / 4, y / 4, 0, x / 4, y / 4, r / 4);
  air.addColorStop(0, clear(metal[3], 0.42 * strong));
  air.addColorStop(0.45, clear(metal[3], 0.17 * strong));
  air.addColorStop(1, clear(metal[3], 0));
  soft.fillStyle = air;
  soft.fillRect(0, 0, w, h);
  soft.globalAlpha = 0.34 * unit(strong);
  for (const turn of [0.00005, -0.00008]) {
    soft.setTransform(0.25, 0, 0, 0.25, x / 4, y / 4);
    // Within one turn: an angle is kept in degrees with few digits, and after days it would go on in hops.
    soft.rotate((f.t * turn + 1) % (2 * Math.PI));
    soft.drawImage(rays(metal), -r, -r, 2 * r, 2 * r);
  }
  soft.setTransform(0.25, 0, 0, 0.25, 0, 0);
  soft.globalAlpha = 1;
  glow(soft, metal[3], at.x, at.y, at.w * 1.45, 0.2);
  ctx.drawImage(soft.canvas, 0, 0, 4 * w, 4 * h);
}

/** A place on the pool that was touched `ago` (ms), `by` how hard. */
interface Ring {
  x: number;
  ago: number;
  by: number;
}
/** The pool the gold runs down to: a dark golden mirror of `seen`, light running over it, rings where it was touched. */
function pool(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  metal: Metal,
  at: Box,
  rings: readonly Ring[],
  seen: HTMLCanvasElement | null,
): void {
  const { x, y, w: rx, h: ry } = at;
  const edge = (grow: number): void => {
    ctx.beginPath();
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * 2 * Math.PI;
      // Its ends stay round: it swells and draws in along its near and far sides.
      const wave =
        Math.sin(a) ** 2 * (0.1 * Math.sin(3 * a - f.t * 0.0005) + 0.06 * Math.sin(5 * a + 1 + f.t * 0.0007));
      const r = grow * (0.92 + wave + 0.03 * Math.sin(2 * a + 0.8));
      ctx.lineTo(x + rx * r * Math.cos(a), y + ry * r * Math.sin(a));
    }
    ctx.closePath();
  };
  edge(1);
  const body = ctx.createLinearGradient(x - rx, y - ry, x + rx * 0.8, y + ry);
  [0.3, 0.44, 0.24, 0.16, 0.26, 0.17, 0.1].forEach((v, i) => {
    body.addColorStop(i / 6, sheen(metal, v));
  });
  ctx.fillStyle = body;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const vein = molten(metal);
  for (const [run, a, k] of [
    [0.011, 0.75, 2.9],
    [-0.007, 0.5, 4.3],
  ] as const) {
    const wide = rx * k;
    const off = (((f.t * run * f.w) / 1920) % wide) - (run > 0 ? wide : 0);
    ctx.globalAlpha = a;
    for (let q = x - rx + off; q < x + rx; q += wide) ctx.drawImage(vein, q, y - ry, wide, ry * 2);
  }
  if (seen) {
    // The numbers in it, broken by its waves.
    const slices = 40;
    const tall = (2 * ry) / slices;
    ctx.globalAlpha = 0.85;
    for (let i = 0; i < slices; i++) {
      const top = y - ry + i * tall;
      const sway = f.w * 0.0035 * (0.3 + i / slices) * Math.sin(i * 0.3 - f.t * 0.0026);
      ctx.drawImage(seen, 0, top / 4, f.w / 4, tall / 4, sway, top, f.w, tall + 0.5);
    }
  }
  for (const ring of rings) {
    if (ring.ago < 0) continue;
    const gone = unit(ring.ago / 2600);
    const reach = rx * (0.03 + 0.42 * settle(gone));
    for (let k = 0; k < 2; k++) {
      const r = reach * (1 - 0.32 * k);
      const a = ring.by * (1 - gone) ** 1.4 * (0.85 - 0.4 * k);
      if (a < 0.01) continue;
      // A round swell: dark on its far slope, light on its near one, broader as it goes.
      const wide = Math.max(1, ry * mix(0.05, 0.13, gone));
      for (const [down, v, k] of [
        [wide * 0.75, 0.05, 0.6],
        [0, 0.72, 0.9],
        [-wide * 0.25, 1, 0.35],
      ] as const) {
        ctx.globalAlpha = a * k;
        ctx.lineWidth = v === 1 ? wide * 0.4 : wide;
        ctx.strokeStyle = sheen(metal, v);
        ctx.beginPath();
        ctx.ellipse(x + ring.x, y + down, r, (r * ry) / rx, 0, 0, 7);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
  // It stands up round at its edge, which takes the light in places.
  const rim = ctx.createLinearGradient(x - rx, y - ry, x + rx, y + ry);
  [0.9, 0.55, 0, 0.15, 0.9, 0.3, 0.05, 0.6].forEach((a, i) => {
    rim.addColorStop(i / 7, clear(metal[0], a));
  });
  ctx.strokeStyle = rim;
  for (const [grow, wide, a] of [
    [0.955, 0.1, 0.3],
    [0.985, 0.04, 1],
  ] as const) {
    edge(grow);
    ctx.globalAlpha = a;
    ctx.lineWidth = Math.max(1, ry * wide);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** The tubes: the glass, a thick wall, pale as silver, and what it holds a little lighter than the hall. */
function glaze(back: CanvasRenderingContext2D, glass: Glass): void {
  const wall = back.createLinearGradient(glass.x, glass.y, glass.x + glass.w * 0.3, glass.y + glass.h);
  ['#ffffff', '#d6e0ee', '#a7b6cc', '#f4f8fd', '#b0bed2', '#eaf1fa'].forEach((c, i) => {
    wall.addColorStop(i / 5, c);
  });
  line(back, glass, 1, wall);
  back.globalCompositeOperation = 'destination-out';
  line(back, glass, 0.88, '#000');
  back.globalCompositeOperation = 'source-over';
  line(back, glass, 0.88, 'rgba(178, 198, 232, 0.5)');
  back.globalCompositeOperation = 'destination-out';
  line(back, glass, 0.78, 'rgba(0, 0, 0, 0.46)');
  back.globalCompositeOperation = 'source-over';
}
/** The gold in them to the brim, a round tube of it, lit from the upper left. */
function pour(gold: CanvasRenderingContext2D, glass: Glass, metal: Metal): void {
  for (let i = 0; i <= 13; i++) {
    const q = i / 13;
    line(gold, glass, 0.72 * (1 - q) ** 0.75 + 0.03, sheen(metal, 0.12 + 0.72 * q ** 1.5), -0.16 * q);
  }
  line(gold, glass, 0.045, clear(metal[1], 0.8), 0.215);
}
/** The tubes as they stand, glass and gold: 18 broad strokes that change only with the time, so laid down once for each. */
interface Stood {
  as: string;
  back: CanvasRenderingContext2D | null;
  gold: CanvasRenderingContext2D | null;
}
const stood = new Map<string, Stood>();
function stoodAs(f: ShowFrame, metal: Metal, glass: Glass): Stood {
  const { w, h } = f;
  const one = kept(stood, `${String(w)} ${String(h)}`, 4, () => {
    const [[, back], [, gold]] = [sheet(w, h), sheet(w, h)];
    return { as: '', back, gold };
  });
  const as = `${metal.join('')} ${glass.as}`;
  if (one.as !== as && one.back && one.gold) {
    one.back.clearRect(0, 0, w, h);
    one.gold.clearRect(0, 0, w, h);
    glaze(one.back, glass);
    pour(one.gold, glass, metal);
    one.as = as;
  }
  return one;
}

/** The glass on one sheet, the gold in it on another: put together there, so each keeps to its own shape. */
function fill(
  f: ShowFrame,
  metal: Metal,
  glass: Glass,
  level: number,
  top: (x: number) => number,
): [HTMLCanvasElement, HTMLCanvasElement] | null {
  const { t, w, h } = f;
  const { tube } = glass;
  const tall = tube / TUBE;
  const gold = bench('gold', w, h);
  if (!gold) return null;
  const still = glass.as === '' ? null : stoodAs(f, metal, glass);
  let back = still?.back;
  if (still?.gold) gold.drawImage(still.gold.canvas, 0, 0);
  else pour(gold, glass, metal);
  if (!back) {
    back = bench('glass', w, h);
    if (!back) return null;
    glaze(back, glass);
  }
  // Its surface, seen a little from above: the far edge, the near edge, the light on it.
  const xs = Array.from({ length: 81 }, (_, i) => glass.x + (glass.w * i) / 80);
  const near = xs.map(top);
  const far = xs.map(
    (x, i) => (near[i] ?? level) - tall * (0.034 + 0.011 * Math.sin((x / tall) * 7 - t * 0.0016)),
  );
  // Only what is under its surface stays, so nothing is laid above it.
  const from = Math.max(glass.y, Math.floor(Math.min(...far)));
  const deepness = Math.max(0, glass.y + glass.h - from);
  gold.globalCompositeOperation = 'source-atop';
  // Standing, its flow is a tile of its own size moved by whole pixels: less work than one that is scaled.
  const side = Math.max(1, Math.round((256 * tall) / 280));
  const tile = still ? flowing(metal, side) : molten(metal);
  const pattern = gold.createPattern(tile, 'repeat');
  for (const [dx, dy, a] of [
    [0.013, -0.006, 0.85],
    [-0.009, -0.013, 0.55],
  ] as const) {
    if (!pattern) break;
    // As wide while the tubes flow: over an hour a part of a pixel would add up, and the gold hop with each second.
    const k = still ? 1 : side / 256;
    // Within one tile: far out, on a clock that has stood for days, a graphics card has no digits left for a pixel.
    const [mx, my] = [((t * dx * tall) / 400) % side, ((t * dy * tall) / 400) % side];
    pattern.setTransform(
      new DOMMatrix([k, 0, 0, k, still ? Math.round(mx) : mx, still ? Math.round(my) : my]),
    );
    gold.globalAlpha = a;
    gold.fillStyle = pattern;
    gold.fillRect(glass.x, from, glass.w, deepness);
  }
  gold.globalAlpha = 1;
  const deep = gold.createLinearGradient(0, level, 0, glass.y + glass.h);
  deep.addColorStop(0, clear(metal[0], 0.45));
  deep.addColorStop(0.22, clear(metal[0], 0));
  deep.addColorStop(1, clear(tone(metal[4], -0.5), 0.4));
  gold.fillStyle = deep;
  gold.fillRect(glass.x, from, glass.w, deepness);
  for (let k = 0; k < 30; k++) {
    const p = (t / mix(2600, 5200, chance(k, 21)) + chance(k, 22)) % 1;
    const x = glass.x + glass.w * chance(k, 23) + tall * 0.012 * Math.sin(t * 0.004 + k);
    const y = mix(glass.y + glass.h, level, p);
    const r = tall * mix(0.004, 0.014, chance(k, 24) ** 2) * (0.6 + 0.6 * p);
    gold.fillStyle = clear(metal[0], 0.45);
    gold.beginPath();
    gold.arc(x, y, r, 0, 7);
    gold.fill();
    gold.fillStyle = '#ffffff';
    gold.beginPath();
    gold.arc(x - r * 0.35, y - r * 0.35, r * 0.35, 0, 7);
    gold.fill();
  }
  const along = (ys: readonly number[]) => {
    xs.forEach((x, i) => {
      gold.lineTo(x, ys[i] ?? level);
    });
  };
  const lid = gold.createLinearGradient(0, level - tall * 0.05, 0, level + tall * 0.01);
  [0.95, 0.6, 0.82].forEach((v, i) => {
    lid.addColorStop(i / 2, sheen(metal, v));
  });
  gold.fillStyle = lid;
  gold.beginPath();
  along(near);
  for (let i = xs.length - 1; i >= 0; i--) gold.lineTo(xs[i] ?? 0, far[i] ?? level);
  gold.fill();
  gold.strokeStyle = sheen(metal, 1);
  gold.lineWidth = tall * 0.01;
  gold.beginPath();
  along(near);
  gold.stroke();
  gold.globalCompositeOperation = 'destination-in';
  gold.fillStyle = '#000';
  gold.beginPath();
  gold.moveTo(glass.x, h);
  along(far);
  gold.lineTo(glass.x + glass.w, h);
  gold.fill();
  return [back.canvas, gold.canvas];
}
/** Every tube at once, `wide` (a share of the tube) and moved by `off` tubes down and right. */
function line(
  ctx: CanvasRenderingContext2D,
  glass: Glass,
  wide: number,
  ink: string | CanvasGradient,
  off = 0,
): void {
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = ink;
  ctx.lineWidth = glass.tube * wide;
  ctx.translate(off * glass.tube, off * glass.tube);
  ctx.stroke(glass.path);
  ctx.restore();
}

export const liquid: DrawShow = (ctx, f) => {
  const { w, h, t, since } = f;
  const metal = metalFor(f, RICH_GOLD);
  const second = lastSecond(f);
  const late = f.left === null ? 0 : between(60_000 - f.left, 0, 50_000);
  const glass = glassOf(f, second);
  const tall = glass.tube / TUBE;
  const past = f.past ?? 0;
  const over = f.past !== null;
  const stands = glass.lines.length > 0;
  const floor = Math.min(glass.foot + h * 0.055, h * 0.93);

  // The light the gold gives.
  const beat = second === null ? 0 : 1 - settle(since / 900);
  const burst = over ? between(past, 0, 260) * (1 - 0.8 * smooth(between(past, 500, 2900))) : 0;
  const rx = Math.min(w * 0.47, w * (0.17 + 0.19 * (1 - f.share) + (over ? 0.1 * settle(past / 1400) : 0)));
  const ry = Math.min(rx * 0.13, (h - floor) * 0.86);
  const basin = { x: w / 2, y: floor, w: rx, h: ry };
  warm(ctx, f, metal, 0.5 + 0.35 * late + 0.12 * beat + 0.7 * burst, basin);

  // How high it stands: the time left; in the last ten seconds a tenth more each, to the brim.
  let high = f.left === null ? 0.5 : f.share;
  if (second !== null) high = mix((10 - second) / 10, (11 - second) / 10, land(since / 560));
  if (over) high = 1;
  const level = mix(glass.y + glass.h - glass.tube * 0.2, glass.y + glass.tube * 0.17, 0.07 + 0.93 * high);
  const rough = tall * (0.01 + 0.007 * late + (second === null ? 0 : 0.005));
  const slosh = since < 1400 ? tall * 0.05 * Math.exp(-since / 330) * Math.sin(since * 0.0115) : 0;
  const top = (x: number): number => {
    const u = x / tall;
    const run = (x - mix(glass.x - tall * 0.2, glass.x + glass.w + tall * 0.5, since / 700)) / (tall * 0.13);
    const waves =
      Math.sin(u * 5.2 - t * 0.0021) +
      0.55 * Math.sin(u * 8.9 + t * 0.0029) +
      0.3 * Math.sin(u * 15 - t * 0.0046);
    const swing = slosh * Math.cos(((x - glass.x) / glass.w) * Math.PI * (second === null ? 5 : 1));
    return (
      level +
      rough * waves +
      swing -
      (second === null || since > 900 ? 0 : tall * 0.06 * Math.exp(-run * run))
    );
  };
  const parts = stands ? fill(f, metal, glass, level, top) : null;

  // How far it has gone down into the pool at zero, and what comes up has risen: the floor mirrors only what stands.
  const gone = over ? unit(past / (f.message ? SINKS * 0.6 : SINKS)) ** 2 : 0;
  const mirrored = !over ? 1 : past < SINKS ? 1 - gone : smooth(between(past, SINKS + 160, SINKS + 780));
  // What stands on it seen in the dark floor, soft and turned over.
  const low = parts && bench('floor', Math.ceil(w / 4), Math.ceil(h / 4));
  if (parts && low) {
    low.setTransform(0.25, 0, 0, -0.25, 0, (glass.foot + h * 0.008) / 2);
    for (const part of parts) low.drawImage(part, 0, 0);
    low.setTransform(0.25, 0, 0, 0.25, 0, 0);
    low.globalCompositeOperation = 'destination-in';
    const fade = low.createLinearGradient(0, glass.foot + (h - glass.foot) * 0.2, 0, h);
    fade.addColorStop(0, `rgba(0, 0, 0, ${String(mirrored)})`);
    fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
    low.fillStyle = fade;
    low.fillRect(0, 0, w, h);
    ctx.globalAlpha = 0.28;
    const { foot } = glass;
    ctx.drawImage(low.canvas, 0, foot / 4, w / 4, (h - foot) / 4, 0, foot, w, h - foot);
    ctx.globalAlpha = 1;
  }

  // The pool: it holds what has run out, a drop now and then, and what each of the last seconds throws in.
  const picture = bead(metal);
  const rings: Ring[] = [];
  const drips: (readonly [x: number, y: number, r: number])[] = [];
  const leaks = over ? smooth(between(past, 2400, END_MS)) : 1;
  for (let k = 0; k < 2 && leaks > 0 && second === null; k++) {
    // One gathers under the glass, lets go, and is a ring in the pool.
    const n = Math.floor(t / DRIP) - k;
    const run = glass.lines[Math.floor(chance(n, 5) * glass.lines.length)] ?? [];
    const [x, y] = run.reduce<Point>((a, b) => (b[1] > a[1] ? b : a), [w / 2, 0]);
    if (Math.abs(x - w / 2) > rx * 0.8) continue;
    const ago = t - n * DRIP - 1100;
    rings.push({ x: x - w / 2, ago, by: 0.8 * leaks });
    const from = y + glass.tube * 0.5;
    if (ago < 0)
      drips.push([
        x,
        mix(from, floor, between(ago, -260, 0) ** 2),
        tall * 0.02 * leaks * between(ago, -1100, -400),
      ]);
  }
  // The last seconds that threw gold, this one and those whose rings and drops are still on their way.
  const thrownAt = [0, 1, 2]
    .map((k) => ({ n: (second ?? 0) + k, ago: (over ? past : since) + 1000 * k }))
    .filter(({ n }) => (second !== null || over) && n > 0 && n <= 10);
  for (const { ago } of thrownAt)
    for (let k = 0; k < 3; k++)
      rings.push({ x: (k - 1) * rx * 0.34, ago: ago - 60 - 170 * Math.abs(k - 1), by: k === 1 ? 1 : 0.7 });
  if (over)
    for (let k = 0; k < 7; k++)
      rings.push({
        x: (chance(k, 9) - 0.5) * rx * 0.24 * k,
        ago: past * 0.72 - 420 - k * 170,
        by: 1 - smooth(between(past, 1900, END_MS)),
      });
  pool(ctx, f, metal, basin, rings, low?.canvas ?? null);
  for (const [x, y, r] of drips) drop(ctx, picture, [x, y], [0, 0.6], r);

  // Each second of the last ten lands in the pool: a small crown round its foot, and drops off it.
  const kick = second === null ? 0 : (11 - second) / 10;
  const hop = kick * h * mix(0.05, 0.11, kick) * Math.sin(Math.PI * between(since, 20, 620));
  const about = Math.min(glass.w * 0.62, rx * 0.5) * mix(0.8, 1.15, settle(since / 620));
  const hopped = (near: boolean): void => {
    if (hop < 1) return;
    ctx.globalAlpha = unit(hop / (h * 0.02));
    crown(ctx, metal, [w / 2, floor], about, hop, hop, 0.5, near);
    ctx.globalAlpha = 1;
  };
  hopped(false);
  for (const { n: of, ago } of thrownAt) {
    if (ago > 1700) continue;
    const lines = cells({ ...f, text: String(of) }, greatBox(f)).map((cell) => lineIn(cell) ?? []);
    for (let k = 0; k < 16 + 5 * (10 - of); k++) {
      const n = of * 100 + k;
      const s = (ago - 30 - 110 * chance(n, 32)) / 1000;
      const run = lines[k % lines.length] ?? [];
      const [x0, y0] = run[Math.floor(chance(n, 31) * STEPS)] ?? [w / 2, floor];
      const vx = h * (chance(n, 36) < 0.5 ? -1 : 1) * mix(0.2, 0.85, chance(n, 33));
      const vy = -h * mix(0.25, 0.75, chance(n, 34));
      const g = h * 1.9;
      const y = y0 + vy * s + (g * s * s) / 2;
      if (s < 0 || y > floor) continue;
      const r = tall * mix(0.006, 0.026, chance(n, 35) ** 3);
      drop(ctx, picture, [x0 + vx * s, y], [vx / h, (vy + g * s) / h], r);
    }
  }

  // Zero: the crown, its wall down before its jets; low under a message.
  const lift = f.message ? h * 0.2 : Math.min(h * 0.66, floor - f.numbers.y + h * 0.03);
  const up = over ? lift * settle(past / 380) * (1 - smooth(between(past, 480, 1250))) : 0;
  const jets = over ? lift * settle(past / 520) * (1 - smooth(between(past, 640, 1500))) : 0;
  const wide = Math.min(w * 0.3, h * 0.44) * mix(0.42, 1, settle(past / 1100));
  const crowned = (near: boolean): void => {
    if (jets < h * 0.002) return;
    // Its last film goes back into the pool.
    ctx.globalAlpha = smooth(unit(jets / (h * 0.06)));
    crown(ctx, metal, [w / 2, floor], wide, up, jets, settle(past / 1000), near);
    ctx.globalAlpha = 1;
  };
  crowned(false);
  if (over && past < 2400) thrown(ctx, f, metal, [w / 2, floor], true);

  if (parts) {
    ctx.save();
    if (over && past < 1250) {
      ctx.beginPath();
      ctx.rect(0, 0, w, floor);
      ctx.clip();
      ctx.translate(0, floor);
      if (past < SINKS) ctx.scale(1 + 0.25 * gone, 1 - gone);
      else ctx.translate(0, (floor - glass.y + h * 0.02) * (1 - land((past - SINKS - 160) / 620)));
      ctx.translate(0, -floor);
    }
    for (const part of parts) ctx.drawImage(part, 0, 0);
    // The light on the front of the glass, a glint going slowly through it.
    line(ctx, glass, 0.18, 'rgba(255, 255, 255, 0.12)', -0.2);
    const run = ((t * 0.00016) % 1.7) - 0.3;
    const glint = ctx.createLinearGradient(glass.x, glass.y, glass.x + glass.w, glass.y + glass.h * 0.5);
    for (let i = 0; i <= 12; i++) {
      const here = Math.exp(-(((i / 12 - run) / 0.1) ** 2));
      glint.addColorStop(i / 12, `rgba(255, 255, 255, ${String(0.42 + 0.58 * here)})`);
    }
    line(ctx, glass, 0.05, glint, -0.27);
    line(ctx, glass, 0.022, 'rgba(255, 255, 255, 0.13)', 0.29);
    ctx.restore();
  }
  for (const cell of glass.plain) {
    const size = cell.w * 1.05;
    ctx.font = fontOf(f, size);
    ctx.fillStyle = metalFill(ctx, metal, cell.y + cell.h * 0.9 - size, size);
    put(ctx, cell.ch, { x: cell.x, y: cell.y + cell.h * 0.93 - size, w: cell.w, h: size });
  }
  hopped(true);
  if (over && past < 2400) thrown(ctx, f, metal, [w / 2, floor], false);
  crowned(true);

  // Gold dust in the air, near and far.
  for (let k = 0; k < 34; k++) {
    const p = (t / mix(9000, 19000, chance(k, 81)) + chance(k, 82)) % 1;
    const a = Math.sin(Math.PI * p) * (0.3 + 0.3 * Math.sin(t * 0.0013 * (1 + chance(k, 83)) + k));
    const x = w * (0.08 + 0.84 * chance(k, 84)) + w * 0.02 * Math.sin(t * 0.0003 + k);
    glow(
      ctx,
      metal[1],
      x,
      mix(floor, h * 0.12, p),
      h * (k % 11 === 0 ? 0.03 : 0.006),
      a * (k % 11 === 0 ? 0.35 : 1),
    );
  }
};
