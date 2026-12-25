import { daylight } from './cloth';
import type { Painter } from './paint';
import { chance, clamp, ease, far, Field, grainOf, layered, softNoise, turned } from './noise';
import { rest } from './rest';

/* The backgrounds that are drawn: a blueprint, map lines, square dots, ink dots. */

/** A sheet of squared paper with a flower set out on it by compass, as a carver draws one before cutting it. */
const blueprint: Painter = (s) => {
  const { width, height, k } = s;
  const ink = new Float32Array(width * height);
  const put = (x: number, y: number, a: number) => {
    const i = y * width + x;
    if (a > (ink[i] ?? 0)) ink[i] = a;
  };
  let thin = Math.max(0.55, 0.7 * k);
  /** An arc (or a whole circle) as a fine line of even weight. */
  const arc = (cx: number, cy: number, r: number, a0: number, a1: number, strong: number) => {
    const steps = Math.ceil((Math.abs(a1 - a0) * r) / 0.8);
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      dot(x, y, strong);
    }
  };
  const dot = (x: number, y: number, strong: number) => {
    rest();
    const x0 = Math.floor(x - thin - 0.5);
    const y0 = Math.floor(y - thin - 0.5);
    const more = Math.ceil(thin * 2 + 1);
    for (let j = 0; j <= more; j++)
      for (let i = 0; i <= more; i++) {
        const px = x0 + i;
        const py = y0 + j;
        if (px < 0 || py < 0 || px >= width || py >= height) continue;
        const cover = clamp(thin + 0.5 - far(px + 0.5 - x, py + 0.5 - y));
        if (cover > 0) put(px, py, cover * strong);
      }
  };
  const straight = (x0: number, y0: number, x1: number, y1: number, strong: number, dash = 0) => {
    const long = far(x1 - x0, y1 - y0);
    const steps = Math.ceil(long / 0.8);
    for (let i = 0; i <= steps; i++) {
      const at = (i / steps) * long;
      if (dash > 0 && at % dash > dash * 0.62) continue;
      dot(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, strong);
    }
  };
  const flip = turned(s.seed);
  const rose = (cx: number, cy: number, r: number, petals: number, strong: number) => {
    const turn = 6.28319 / petals;
    for (const [at, how] of [
      [0.16, 0.8],
      [0.2, 0.5],
      [0.5, 0.45],
      [0.86, 0.6],
      [0.9, 0.9],
      [1, 1],
    ] as const)
      arc(cx, cy, r * at, 0, 6.28319, strong * how);
    for (let i = 0; i < petals; i++) {
      const a = i * turn;
      // Each petal is where two circles cross, their centres on the ring outside.
      for (const [inner, outer, open, how] of [
        [0.2, 0.86, 0.62, 1],
        [0.2, 0.5, 0.95, 0.75],
      ] as const) {
        const half = turn * open * 0.5;
        petal(cx, cy, r * inner, r * outer, a, half, strong * how);
      }
      straight(
        cx + Math.cos(a) * r * 0.05,
        cy + Math.sin(a) * r * 0.05,
        cx + Math.cos(a) * r * 1.09,
        cy + Math.sin(a) * r * 1.09,
        strong * 0.36,
        14 * k,
      );
      arc(
        cx + Math.cos(a + turn / 2) * r * 0.95,
        cy + Math.sin(a + turn / 2) * r * 0.95,
        r * 0.034,
        0,
        6.28319,
        strong * 0.7,
      );
    }
  };
  const petal = (cx: number, cy: number, r0: number, r1: number, a: number, half: number, strong: number) => {
    const steps = Math.ceil((r1 - r0) / 0.7);
    for (let i = 0; i <= steps; i++) {
      const at = i / steps;
      const r = r0 + (r1 - r0) * at;
      // Round at its foot, pointed at its tip.
      const open = half * Math.sin(Math.PI * at ** 0.72) ** 0.8;
      for (const side of [-1, 1])
        dot(cx + Math.cos(a + open * side) * r, cy + Math.sin(a + open * side) * r, strong);
    }
  };
  // The flower as it will stand, opening from the lower edge: three rows of petals, the front one last.
  const big = (600 + s.next() * 60) * k;
  const bx = (flip ? 0.13 : 0.87) * width;
  const by = 0.985 * height;
  thin = Math.max(0.6, 1.25 * k);
  for (const [r0, r1, count, open, off, strong] of [
    [0.3, 1, 9, 0.62, 0, 0.62],
    [0.22, 0.86, 8, 0.72, 0.5, 0.8],
    [0.12, 0.66, 7, 0.86, 0, 1],
  ] as const) {
    const turn = 3.14159 / count;
    for (let i = 0; i <= count; i++) {
      const a = -3.14159 + (i + off) * turn;
      petal(bx, by, big * r0, big * r1, a, turn * open, strong);
      petal(
        bx,
        by,
        big * (r0 + (r1 - r0) * 0.16),
        big * (r0 + (r1 - r0) * 0.78),
        a,
        turn * open * 0.56,
        strong * 0.5,
      );
    }
  }
  s.tell(0.4);
  thin = Math.max(0.55, 0.75 * k);
  for (const [at, how] of [
    [0.12, 0.8],
    [0.3, 0.45],
    [0.66, 0.5],
    [0.86, 0.5],
    [1, 0.7],
    [1.05, 0.5],
  ] as const)
    arc(bx, by, big * at, 0, 6.28319, how);
  for (let i = 0; i <= 36; i++) {
    // Every five degrees a tick on the outer ring, every fifteen a line right through.
    const a = -3.14159 + (i * 3.14159) / 36;
    const from = i % 3 === 0 ? 0.12 : 1.02;
    straight(
      bx + Math.cos(a) * big * from,
      by + Math.sin(a) * big * from,
      bx + Math.cos(a) * big * (i % 3 === 0 ? 1.11 : 1.05),
      by + Math.sin(a) * big * (i % 3 === 0 ? 1.11 : 1.05),
      i % 3 === 0 ? 0.3 : 0.7,
      i % 3 === 0 ? 14 * k : 0,
    );
  }
  s.tell(0.6);
  const sx = (flip ? 0.93 : 0.07) * width;
  const sy = (0.1 + s.next() * 0.06) * height;
  thin = Math.max(0.55, k);
  rose(sx, sy, 230 * k, 12, 0.85);
  thin = Math.max(0.55, 0.75 * k);
  straight(0, by, width, by, 0.6, 26 * k);
  straight(bx, 0, bx, height, 0.5, 26 * k);
  straight(0, sy, width, sy, 0.45, 26 * k);
  const minor = 24;
  const lines = (size: number) =>
    Float32Array.from({ length: size }, (_, p) => {
      const at = (p + 0.5) / k;
      const n = Math.round(at / minor);
      const cover = clamp((0.55 - Math.abs(at - n * minor)) * k + 0.5);
      return cover * (n % 5 === 0 ? 0.6 : 0.26);
    });
  const col = lines(width);
  const rowOf = lines(height);
  const noise = layered(softNoise(s.seed), 3);
  const wash = new Field(width, height, Math.max(2, Math.round(7 * k)), (x, y) =>
    noise(x / (300 * k), y / (300 * k)),
  );
  const grain = grainOf(s.seed, k * 1.4);
  const day = daylight(s);
  const a = new Float32Array(width);
  const b = new Float32Array(width);
  return (y, own, second) => {
    wash.row(y, a);
    day.row(y, b);
    const g = (y & (grain.side - 1)) * grain.side;
    const across = rowOf[y] ?? 0;
    for (let x = 0; x < width; x++) {
      const tooth = grain.values[g + (x & (grain.side - 1))] ?? 0;
      const drawn1 = ink[y * width + x] ?? 0;
      const mark = Math.max(Math.max(col[x] ?? 0, across) * 0.5, drawn1) * (0.86 + tooth * 0.16);
      own[x] =
        0.2 +
        (b[x] ?? 0) * 0.13 +
        (a[x] ?? 0) * 0.055 +
        tooth * 0.007 +
        mark * (0.5 + (b[x] ?? 0) * 0.16) * s.ink;
      second[x] = 0;
    }
  };
};

/** The lines of equal height of a land that is really there: every fifth one stronger, as on a map. */
const contour: Painter = (s) => {
  const { width, height, k } = s;
  const noise = layered(softNoise(s.seed), 3, 0.36);
  const bend = softNoise(s.seed + 5);
  const size = 560 * k;
  const land = new Field(width, height, Math.max(2, Math.round(4 * k)), (px, py) => {
    const x = px / size;
    const y = py / size;
    return noise(x + 0.3 * bend(x * 0.8, y * 0.8), y + 0.3 * bend(x * 0.8 + 9, y * 0.8)) * 11;
  });
  const before = new Float32Array(width);
  const here = new Float32Array(width);
  const after = new Float32Array(width);
  const day = daylight(s);
  const c = new Float32Array(width);
  const grain = grainOf(s.seed, k * 1.2);
  return (y, own, second) => {
    land.row(y - 0.5, before);
    land.row(y, here);
    land.row(y + 0.5, after);
    day.row(y, c);
    const g = (y & (grain.side - 1)) * grain.side;
    for (let x = 0; x < width; x++) {
      const h = here[x] ?? 0;
      const left = here[x > 0 ? x - 1 : 0] ?? 0;
      const right = here[x < width - 1 ? x + 1 : x] ?? 0;
      const dx = (right - left) * 0.5;
      const dy = (after[x] ?? 0) - (before[x] ?? 0);
      const steep = Math.sqrt(dx * dx + dy * dy) + 1e-6;
      const n = Math.round(h * 2);
      const away = Math.abs(h - n / 2) / steep;
      const strong = (n | 0) % 5 === 0;
      const cover = clamp((strong ? 1.15 : 0.62) * k + 0.5 - away) * ease(0.0006, 0.004, steep * k);
      const day1 = c[x] ?? 0;
      const slope = ((dx + dy) / (steep + 0.004 / k)) * Math.min(1, steep * k * 26);
      own[x] =
        0.17 +
        day1 * 0.18 +
        h * 0.012 -
        slope * 0.018 +
        (grain.values[g + (x & (grain.side - 1))] ?? 0) * 0.006 +
        cover * (strong ? 0.6 : 0.2) * (0.75 + day1 * 0.4) * s.ink;
      second[x] = cover * (strong ? 1 : 0.3);
    }
  };
};

/** An even grid of small squares, each as large as the fold of light passing under it. */
const squares: Painter = (s) => {
  const { width, height, k } = s;
  const pitch = 27;
  const columns = Math.ceil(width / k / pitch) + 1;
  const noise = softNoise(s.seed);
  const start = s.next();
  const side = turned(s.seed) ? 1 : -1;
  const size = new Float32Array(columns);
  const glow = new Float32Array(columns);
  const warm = new Float32Array(columns);
  let was = -1;
  const day = daylight(s);
  const c = new Float32Array(width);
  const worked = (j: number) => {
    was = j;
    const v = (j + 0.5) * pitch;
    for (let i = 0; i < columns; i++) {
      const u = (i + 0.5) * pitch;
      const nx = (u * k) / width - 0.5;
      const ny = (v * k) / height - 0.5;
      // Long folds on a slant: each rises slowly and falls away at once.
      const along = side * nx * 2.9 + ny * 1.8 + 0.5 * noise(u / 640, v / 560) + start;
      const p = along - Math.floor(along);
      const fold = p ** 1.7 * (1 - ease(0.86, 1, p));
      const edge = ease(0.16, 0.5, far(nx * 0.92, ny * 1.05));
      const swell = (0.1 + 0.9 * fold) * (0.14 + 0.86 * edge);
      size[i] = 1.7 + 10.6 * swell;
      glow[i] = 0.07 + 0.6 * swell + 0.05 * chance(i, j, s.seed) * edge;
      warm[i] = ease(0.3, 0.8, swell);
    }
  };
  return (py, own, second) => {
    day.row(py, c);
    const y = (py + 0.5) / k;
    const j = Math.floor(y / pitch);
    if (j !== was) worked(j);
    const dy = Math.abs(y - (j + 0.5) * pitch);
    for (let px = 0; px < width; px++) {
      const x = (px + 0.5) / k;
      const i = Math.floor(x / pitch);
      const dx = Math.abs(x - (i + 0.5) * pitch);
      const half = size[i] ?? 0;
      // A square with its corners just taken off.
      const round = Math.min(1.3, half * 0.35);
      const qx = Math.max(0, dx - half + round);
      const qy = Math.max(0, dy - half + round);
      const out = Math.sqrt(qx * qx + qy * qy) + Math.min(0, Math.max(dx, dy) - half + round) - round;
      const cover = clamp(0.5 - out * k);
      own[px] = 0.17 + (c[px] ?? 0) * 0.1 + cover * (glow[i] ?? 0) * s.ink;
      second[px] = cover * (warm[i] ?? 0);
    }
  };
};

/** Great round shapes one behind another, shaded with nothing but dots of ink. */
const stippled: Painter = (s) => {
  const { width, height, k } = s;
  const wide = width / k;
  const tall = height / k;
  const flip = turned(s.seed);
  const rounds = [
    { x: 0.96, y: 1.02, r: 560 },
    { x: 0.58, y: 1.42, r: 560 },
    { x: 0.08, y: 1.36, r: 700 },
    { x: 0.1, y: 0.1, r: 250 },
  ].map((h) => ({
    x: (flip ? 1 - h.x : h.x) * wide + (s.next() - 0.5) * 90,
    y: h.y * tall + (s.next() - 0.5) * 50,
    r: h.r * (0.92 + s.next() * 0.16),
  }));
  const dots = new Float32Array(width * height);
  const cell = 3.7;
  const rows = Math.ceil(tall / cell);
  const columns = Math.ceil(wide / cell);
  for (let j = 0; j < rows; j++) {
    if ((j & 15) === 0) s.tell(j / rows);
    rest();
    for (let i = 0; i < columns; i++) {
      const x = (i + chance(i, j, s.seed)) * cell;
      const y = (j + chance(i, j, s.seed + 1)) * cell;
      // Light where the sun is, or, in dark ink, dark where it is not.
      let ink = 0.02 + 0.1 * (s.ink > 0 ? 1 - y / tall : y / tall) ** 3;
      for (const h of rounds) {
        const dx = (x - h.x) / h.r;
        const dy = (y - h.y) / h.r;
        const away = Math.sqrt(dx * dx + dy * dy);
        if (away >= 1) {
          // What is behind a round lies in its shadow: ink there on paper, none on a dark ground.
          const near = Math.exp((1 - away) * h.r * 0.014);
          ink = s.ink > 0 ? ink * (1 - near) : ink + near * 0.3;
          continue;
        }
        const up = Math.sqrt(1 - away * away);
        const face = clamp(-dx * 0.5 - dy * 0.66 + up * 0.56);
        // The side turned away still has a thin rim of light, so the round is seen whole.
        const rim = away ** 14 * 0.26;
        ink = s.ink > 0 ? 0.01 + rim + 1.1 * face ** 1.7 : 0.01 + 0.85 * (1 - face) ** 1.7;
        break;
      }
      if (chance(i, j, s.seed + 2) > ink) continue;
      const r = (1.05 + 0.85 * chance(i, j, s.seed + 3)) * k;
      const cx = x * k;
      const cy = y * k;
      const strong = 0.65 + 0.35 * chance(i, j, s.seed + 4);
      for (let py = Math.max(0, Math.floor(cy - r - 1)); py <= Math.min(height - 1, cy + r + 1); py++)
        for (let px = Math.max(0, Math.floor(cx - r - 1)); px <= Math.min(width - 1, cx + r + 1); px++) {
          const cover = clamp(r + 0.5 - far(px + 0.5 - cx, py + 0.5 - cy)) * strong;
          const at = py * width + px;
          if (cover > (dots[at] ?? 0)) dots[at] = cover;
        }
    }
  }
  const day = daylight(s);
  const c = new Float32Array(width);
  const grain = grainOf(s.seed, k * 1.4);
  return (y, own, second) => {
    day.row(y, c);
    const g = (y & (grain.side - 1)) * grain.side;
    for (let x = 0; x < width; x++) {
      const dot = dots[y * width + x] ?? 0;
      own[x] =
        0.18 +
        (c[x] ?? 0) * 0.12 +
        (grain.values[g + (x & (grain.side - 1))] ?? 0) * 0.006 +
        dot * (0.7 + 0.12 * (c[x] ?? 0)) * s.ink;
      second[x] = dot * 0.6;
    }
  };
};

export const drawn = { blueprint, contour, squares, stippled };
