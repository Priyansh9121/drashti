import type { Painter, Stage } from './paint';
import {
  chance,
  clamp,
  ease,
  far,
  Field,
  grainOf,
  layered,
  mix,
  randomFrom,
  softNoise,
  turned,
} from './noise';
import { rest } from './rest';

/* The backgrounds with a surface you could touch: felt, handmade paper, speckled graphite, grass. */

/** The one light every surface lies in: from above left, 1 (and right at its corner nearly 2) where it falls, 0 far off. */
export function daylight(s: Stage): Field {
  const next = randomFrom(s.seed ^ 0xda7);
  const x = -0.05 + next() * 0.2;
  const y = -0.15 + next() * 0.1;
  return new Field(s.width, s.height, Math.max(4, Math.round(s.height / 60)), (px, py) => {
    const d = far((px / s.width - x) * 1.15, (py / s.height - y) * 0.95);
    return 1 - ease(0.05, 1.25, d) + 0.85 * ease(0.5, 0, d);
  });
}

/** A surface drawn at the picture's own size, or at half of it on a 4K one, where nobody could tell. */
function surface(s: Stage): { field: Field; q: number } {
  const cell = s.k > 1.5 ? 2 : 1;
  return { field: new Field(s.width, s.height, cell), q: s.k / cell };
}

/** A thread laid on the surface: thin, a little bent, softer at its ends. */
function strand(
  f: Field,
  x: number,
  y: number,
  turn: number,
  long: number,
  bend: number,
  thick: number,
  gain: number,
): void {
  rest();
  const { values, columns, rows } = f;
  const steps = Math.ceil(long);
  for (let i = 0; i < steps; i++) {
    x += Math.cos(turn);
    y += Math.sin(turn);
    turn += bend;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    if (cx < 2 || cy < 2 || cx > columns - 3 || cy > rows - 3) continue;
    const end = i < steps - i ? i : steps - i;
    const g = end < 6 ? (gain * end) / 6 : gain;
    for (let j = -1; j <= 2; j++) {
      const dy = 1 - Math.abs(y - cy - j) / thick;
      if (dy <= 0) continue;
      const at = (cy + j) * columns + cx;
      for (let c = -1; c <= 2; c++) {
        const dx = 1 - Math.abs(x - cx - c) / thick;
        if (dx > 0) values[at + c] = (values[at + c] ?? 0) + g * dx * dy;
      }
    }
  }
}

/**
 * What the light from above left makes of a surface: its slopes, evened out to a spread of 1, and `body` of its height
 * (what stands up is lighter than what lies between).
 */
function lit(f: Field, reach: number, body = 0): void {
  const { values, columns } = f;
  const off = Math.max(1, Math.round(reach));
  const back = off * columns + off;
  let [sum, heights, squares, count] = [0, 0, 0, 0];
  for (let i = back, n = 0; i < values.length; i += 13, n++) {
    if ((n & 8191) === 0) rest();
    const slope = (values[i] ?? 0) - (values[i - back] ?? 0);
    sum += slope * slope;
    heights += values[i] ?? 0;
    squares += (values[i] ?? 0) ** 2;
    count++;
  }
  const even = 1 / (Math.sqrt(sum / count) || 1);
  const level = heights / count;
  const tall = body / (Math.sqrt(squares / count - level * level) || 1);
  for (let i = values.length - 1; i >= 0; i--) {
    if ((i & 8191) === 0) rest();
    const slope = i >= back ? (values[i] ?? 0) - (values[i - back] ?? 0) : 0;
    values[i] = slope * even + ((values[i] ?? 0) - level) * tall;
  }
}

/** Wool pressed together: tens of thousands of short threads every way, a few long ones standing free. */
const felt: Painter = (s) => {
  const flip = turned(s.seed);
  const [turn1, turn2] = [s.next() * 6, s.next() * 6];
  const { field, q } = surface(s);
  const { columns, rows } = field;
  const area = (columns * rows) / (q * q);
  const thick = Math.max(0.85, 0.85 * q);
  const count = Math.round(area / 11);
  for (let i = 0; i < count; i++) {
    if ((i & 8191) === 0) s.tell((i / count) * 0.9);
    const long = (12 + s.next() * 40) * q;
    strand(
      field,
      s.next() * columns,
      s.next() * rows,
      s.next() * 6.283,
      long,
      ((s.next() - 0.5) * 0.11) / q,
      thick,
      0.3 + s.next() ** 2 * 1.1,
    );
  }
  const loose = Math.round(area / 2600);
  for (let i = 0; i < loose; i++)
    strand(
      field,
      s.next() * columns,
      s.next() * rows,
      s.next() * 6.283,
      (40 + s.next() * 110) * q,
      ((s.next() - 0.5) * 0.08) / q,
      thick * 1.1,
      2.1,
    );
  lit(field, q, 1.15);
  const noise = layered(softNoise(s.seed), 4, 0.6);
  const clump = new Field(s.width, s.height, Math.max(2, Math.round(6 * s.k)), (x, y) =>
    noise(x / (150 * s.k), y / (150 * s.k)),
  );
  // Flowers cut out of more felt and sewn on, sheet upon sheet, one in a corner below and one in the other above.
  const { k } = s;
  const wide = s.width / k;
  const tall = s.height / k;
  const sheets = [
    { r: 1, tone: 0.33, warm: 0, petals: 1 },
    { r: 0.79, tone: 0.42, warm: 0.62, petals: 1 },
    { r: 0.57, tone: 0.2, warm: 0, petals: 1 },
    { r: 0.36, tone: 0.55, warm: 0.85, petals: 0.5 },
  ];
  const flowers = [
    { x: (flip ? 0.04 : 0.96) * wide, y: 0.97 * tall, r: 540, petals: 16, turn: turn1 },
    { x: (flip ? 0.97 : 0.03) * wide, y: 0.02 * tall, r: 300, petals: 12, turn: turn2 },
  ].map((f) => ({
    ...f,
    sheets: sheets.map((c) => {
      const r = f.r * c.r;
      return { ...c, r, petals: f.petals * c.petals, stitches: Math.round((6.283 * (r - 20)) / 25) / 6.283 };
    }),
  }));
  const day = daylight(s);
  const a = new Float32Array(s.width);
  const b = new Float32Array(s.width);
  const c = new Float32Array(s.width);
  return (y, own, second) => {
    field.row(y, a);
    clump.row(y, b);
    day.row(y, c);
    for (let x = 0; x < own.length; x++) {
      const wool = (b[x] ?? 0) * 0.085 + (a[x] ?? 0) * (0.024 + (c[x] ?? 0) * 0.014);
      let t = 0.2 + (c[x] ?? 0) * 0.2 + wool;
      let w = 0;
      for (const f of flowers) {
        const dx = (x + 0.5) / k - f.x;
        const dy = (y + 0.5) / k - f.y;
        const away = far(dx, dy) + 0.01;
        if (away > f.r + 40) continue;
        const turn = Math.atan2(dy, dx) + f.turn;
        const face = (-dx * 0.6 - dy * 0.8) / away;
        for (const cut of f.sheets) {
          const inside =
            cut.r * (0.86 + 0.14 * Math.sqrt(Math.abs(Math.cos((turn * cut.petals) / 2)))) - away;
          if (inside < -40) break;
          // The sheet's shadow on what lies under it, then the sheet, its thick edge, and the thread that holds it.
          t *= 1 - 0.42 * ease(-24, 6, inside - face * 15) * clamp(1 - inside);
          const cover = clamp(inside * k + 0.5);
          if (cover === 0) break;
          const along = turn * cut.stitches;
          const stitch =
            clamp(3 - Math.abs(inside - 20)) * clamp(9.2 - Math.abs(along - Math.round(along)) * 25);
          const edge =
            ease(12, 0, inside) * face * 0.15 - 0.1 * ease(7, 1, Math.abs(inside - 20)) * (1 - stitch);
          t = mix(t, mix(cut.tone + (c[x] ?? 0) * 0.13 + wool + edge, 0.78, stitch), cover);
          w = mix(w, Math.max(cut.warm, stitch), cover);
        }
      }
      own[x] = t;
      second[x] = w;
    }
  };
};

/** Cotton paper dried on a felt: its tooth, the fibres in it, and here and there a fleck. */
const paper: Painter = (s) => {
  const flip = turned(s.seed);
  const { field, q } = surface(s);
  const { columns, rows, values } = field;
  const noise = softNoise(s.seed);
  const other = softNoise(s.seed + 7);
  for (let j = 0, i = 0; j < rows; j++) {
    if ((j & 127) === 0) s.tell((j / rows) * 0.8);
    rest();
    for (let c = 0; c < columns; c++, i++) {
      // On a slant, so its grain never lines up with the screen's rows.
      const x = (c * 0.83 + j * 0.56) / q;
      const y = (j * 0.83 - c * 0.56) / q;
      values[i] =
        noise(x / 17, y / 17) * 1.5 +
        other(x / 6.3, y / 6.3) * 0.8 +
        Math.abs(noise(x / 3.1 + 40, y / 3.1)) * 0.75 +
        other(x / 1.7 + 9, y / 1.7) * 0.16;
    }
  }
  const area = (columns * rows) / (q * q);
  for (let i = 0; i < area / 420; i++)
    strand(
      field,
      s.next() * columns,
      s.next() * rows,
      s.next() * 6.283,
      (24 + s.next() * 70) * q,
      ((s.next() - 0.5) * 0.08) / q,
      Math.max(0.9, 0.95 * q),
      0.5,
    );
  lit(field, q * 1.2);
  // What was in the pulp: bits of straw, and here and there a petal, more of them away from the words.
  const flecks = new Field(s.width, s.height, field.cell);
  const next = randomFrom(s.seed + 21);
  for (let i = 0; i < Math.round((s.width * s.height) / (s.k * s.k) / 9000); i++) {
    rest();
    const [cx, cy, turn] = [next() * columns, next() * rows, next() * 6.283];
    const out = Math.max(Math.abs((cx / columns) * 2 - 1), Math.abs((cy / rows) * 2 - 1));
    if (next() > 0.12 + out ** 3) continue;
    const long = (6 + next() * (8 + 20 * ease(0.6, 1, out))) * q;
    const slim = long * (0.36 + next() * 0.2);
    for (let y = -long; y <= long; y++)
      for (let x = -long; x <= long; x++) {
        const along = (x * Math.cos(turn) + y * Math.sin(turn)) / long;
        const off = (y * Math.cos(turn) - x * Math.sin(turn)) / slim;
        const at = Math.round(cy + y) * columns + Math.round(cx + x);
        const cover = ease(1, 0.72, far(along, off / (0.75 + along * 0.4)));
        if (cover > 0 && at >= 0 && at < flecks.values.length)
          flecks.values[at] = Math.max(flecks.values[at] ?? 0, cover * (0.62 + 0.16 * Math.sin(off * 9)));
      }
  }
  for (let i = 0; i < area / 6000; i++)
    strand(
      flecks,
      s.next() * columns,
      s.next() * rows,
      s.next() * 6.283,
      (5 + s.next() * 16) * q,
      ((s.next() - 0.5) * 0.2) / q,
      Math.max(1, 1.2 * q),
      0.35 + s.next() * 0.5,
    );
  const slow = layered(softNoise(s.seed + 3), 3);
  const cloud = new Field(s.width, s.height, Math.max(2, Math.round(9 * s.k)), (x, y) =>
    slow(x / (420 * s.k), y / (420 * s.k)),
  );
  // Torn sheets laid over it from two corners. How far inside each a place is, in units; its edge is where it tore.
  const { k } = s;
  const tear = layered(softNoise(s.seed + 9), 5, 0.52);
  const sheets = [
    { x: 0.9, y: 0.62, from: 0.965, tone: 0.1, warm: 0.12 },
    { x: 0.66, y: 0.86, from: 1.06, tone: -0.05, warm: 0.72 },
    { x: 0.46, y: 0.98, from: 1.13, tone: 0.13, warm: 0.2 },
    { x: -0.9, y: -0.66, from: 0.0, tone: 0.06, warm: 0.5 },
    { x: -0.62, y: -0.9, from: 0.09, tone: 0.16, warm: 0.05 },
  ].map((h, n) => ({
    ...h,
    inside: new Field(s.width, s.height, Math.max(1, Math.round(2.4 * k)), (px, py) => {
      const u = flip ? 1 - px / s.width : px / s.width;
      const v = py / s.height;
      const slant = (u * h.x + v * h.y - (h.from + (n > 2 ? -0.24 : 0.02))) * 1250;
      // Its edge is worked out only where it can be.
      return Math.abs(slant) > 130 ? slant : slant + 58 * tear(px / (330 * k) + n * 7, py / (330 * k));
    }),
    row: new Float32Array(s.width),
  }));
  const day = daylight(s);
  const [a, b, c, d] = [0, 1, 2, 3].map(() => new Float32Array(s.width)) as [
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
  ];
  return (y, own, second) => {
    field.row(y, a);
    cloud.row(y, b);
    day.row(y, c);
    flecks.row(y, d);
    for (const h of sheets) h.inside.row(y, h.row);
    for (let x = 0; x < own.length; x++) {
      const tooth = (a[x] ?? 0) * (0.013 + (c[x] ?? 0) * 0.01);
      const fleck = d[x] ?? 0;
      let t = 0.23 + (c[x] ?? 0) * 0.2 + (b[x] ?? 0) * 0.04 + tooth + fleck * 0.22 * s.ink;
      let w = fleck;
      for (const h of sheets) {
        // Fibres pulled out along the tear, so it is never a clean line.
        const inside = (h.row[x] ?? 0) + (a[x] ?? 0) * 1.1;
        if (inside < -46) continue;
        t *= 1 - 0.3 * ease(-46, 2, inside) * clamp(1 - inside);
        const cover = ease(-1.5, 1.5, inside);
        if (cover === 0) continue;
        const torn = ease(17 + (b[x] ?? 0) * 9, 3, inside);
        const face = 0.25 + (c[x] ?? 0) * 0.17 + h.tone + (b[x] ?? 0) * 0.03 + tooth;
        t = mix(t, face + torn * (0.2 + (a[x] ?? 0) * 0.05), cover);
        w = mix(w, h.warm * (1 - torn), cover);
      }
      own[x] = t;
      second[x] = w;
    }
  };
};

/** The soft side of a pencil on rough paper: stroke beside stroke from two corners, and the specks the tooth leaves. */
const graphite: Painter = (s) => {
  const { width, height, k } = s;
  const tooth = softNoise(s.seed);
  const press = layered(softNoise(s.seed + 5), 3);
  const grain = grainOf(s.seed, k * 1.5);
  const flip = turned(s.seed) ? 1 : -1;
  // Four goes over it, each at nearly the same slant, each later one closer to its corner and pressed harder.
  const goes = [
    { turn: 0.86, lane: 13, long: 760, from: 0.18, gain: 0.62 },
    { turn: 0.8, lane: 10, long: 560, from: 0.42, gain: 0.78 },
    { turn: 0.95, lane: 12, long: 640, from: 0.62, gain: 0.9 },
    { turn: 0.74, lane: 8, long: 420, from: 0.8, gain: 1 },
  ].map((g, n) => ({
    ...g,
    cos: Math.cos(g.turn),
    sin: Math.sin(g.turn) * flip,
    n: s.seed + n * 31,
    lane1: -1e9,
    part1: -1e9,
    here: 0,
  }));
  const inmost = goes[0]?.from ?? 0;
  const day = daylight(s);
  const load = new Field(width, height, Math.max(2, Math.round(9 * k)), (px, py) => {
    const u = flip > 0 ? px / width : 1 - px / width;
    const v = py / height;
    // How far towards the one corner or the other: 0 along the slanted middle.
    const slant = Math.abs(u * 0.62 + v * 0.38 - 0.5) * 2;
    return slant * 1.12 + press(px / (420 * k), py / (420 * k)) * 0.2;
  });
  const [a, c] = [new Float32Array(width), new Float32Array(width)];
  return (py, own, second) => {
    day.row(py, a);
    load.row(py, c);
    const y = (py + 0.5) / k;
    const g0 = (py & (grain.side - 1)) * grain.side;
    for (let px = 0; px < width; px++) {
      const x = (px + 0.5) / k;
      const g1 = grain.values[g0 + (px & (grain.side - 1))] ?? 0;
      const reached = c[px] ?? 0;
      // Bare in the middle, where no stroke comes.
      const bare = reached <= inmost;
      const rough = (bare ? 0 : tooth(x / 2.6, y / 2.6) * 0.5) + g1 * 0.42;
      const sway = bare ? 0 : tooth(x / 400, y / 400) * 1.2;
      let mark = 0;
      for (const g of goes) {
        const reach = ease(g.from, g.from + 0.42, reached);
        // The goes stand in order: none further in than this one.
        if (reach === 0) break;
        const across = (x * g.cos + y * g.sin) / g.lane + sway;
        const lane = Math.floor(across);
        const along = (y * g.cos - x * g.sin) / g.long + chance(lane, 1, g.n) * 3;
        const part = Math.floor(along);
        if (lane !== g.lane1 || part !== g.part1) {
          g.lane1 = lane;
          g.part1 = part;
          g.here = 0.45 + 0.55 * chance(lane, part, g.n);
        }
        const at = along - part;
        const off = Math.abs(across - lane - 0.5) * 2;
        const down = g.here * (1 - 0.45 * off * off) * clamp(at * 7) * clamp((1 - at) * 3.5) * reach * g.gain;
        // Pencil on pencil: each go fills some of what the last one left.
        mark += (1 - mark) * ease(-0.42, 0.62, rough + down * 1.25 - 0.62) * (0.3 + 0.5 * down);
      }
      own[px] = 0.16 + (a[px] ?? 0) * 0.09 + rough * 0.012 + mark * (0.62 + (a[px] ?? 0) * 0.1) * s.ink;
      second[px] = 0;
    }
  };
};

/** How wide a blade is, from its foot to its tip. */
const TAPER = Float32Array.from({ length: 64 }, (_, i) => (1 - i / 63) ** 0.7);

/** Dry grass at dusk, seen from among it: the last light low at one side, and the nearest blades golden in it. */
const grass: Painter = (s) => {
  const { width, height, k } = s;
  const wide = width / k;
  const tall = height / k;
  const own = new Float32Array(width * height);
  const second = new Float32Array(width * height);
  const wind = softNoise(s.seed);
  const slow = layered(softNoise(s.seed + 3), 3, 0.45);
  const side = turned(s.seed) ? 0 : 1;
  /** The sun stands low outside the picture, to one side. */
  const sun = (u: number, v: number) => Math.exp(-far((u - side) * 1.7, (v - 0.62) * 1.5) * 2.4);
  const back = new Field(width, height, Math.max(3, Math.round(height / 120)), (px, py) => {
    const v = py / height;
    return (
      0.2 + sun(px / width, v) * 0.36 + slow(px / (420 * k), py / (300 * k)) * 0.05 - 0.09 * ease(0.45, 1, v)
    );
  });
  const glow = new Field(width, height, back.cell, (px, py) => sun(px / width, py / height) * 0.9);
  for (let y = 0; y < height; y++) {
    rest();
    back.row(y, own.subarray(y * width, (y + 1) * width));
    glow.row(y, second.subarray(y * width, (y + 1) * width));
  }
  // From the far ones, hardly darker than the air, to the nearest, dark with a bright edge.
  const layers = [
    { count: 900, high: 330, thick: 3.2, low: 0.18, tip: 0.36, lit: 0.12, gold: 0.5 },
    { count: 700, high: 430, thick: 5, low: 0.14, tip: 0.44, lit: 0.26, gold: 0.75 },
    { count: 420, high: 560, thick: 8, low: 0.09, tip: 0.5, lit: 0.34, gold: 0.9 },
    { count: 190, high: 760, thick: 14, low: 0.05, tip: 0.42, lit: 0.46, gold: 0.95 },
  ];
  layers.forEach(({ count, high, thick, low, tip, lit: gain, gold }, n) => {
    for (let i = 0; i < count; i++) {
      if ((i & 63) === 0) s.tell((n + i / count) / layers.length);
      rest();
      const u = -0.04 + s.next() * 1.08;
      const out = Math.min(1, Math.abs(u * 2 - 1));
      // Low under the words, high at the sides.
      const h = high * (0.3 + 0.78 * out ** 2.2) * (0.45 + s.next() * 0.65);
      const lean = (wind(u * 5, n * 3) * 0.55 + (s.next() - 0.5) * 0.8) * h * 0.75;
      const light = sun(u, 1 - h / tall / 2);
      const x = u * wide * k;
      const y = tall * (1.02 + s.next() * 0.05) * k;
      blade(
        x,
        y,
        h * k,
        lean * k,
        thick * (0.6 + s.next() * 0.6) * k,
        low,
        tip + light * gain,
        clamp(gold + light),
        gain,
      );
      // Some of the tall ones carry their seeds, in two rows below the tip.
      if (n > 0 && h > 230 && s.next() < 0.3) {
        const grains = 14 + Math.floor(s.next() * 8);
        const size = (3.4 + thick * 0.5) * k;
        for (let j = 0; j < grains; j++) {
          const up = 1 - (j * size * 0.72) / (h * k);
          const turn = Math.atan2(-1, (2 * lean * up) / h) + (j & 1 ? 0.36 : -0.36);
          const full = 0.55 + 0.45 * Math.sin((j / grains) * 2.7 + 0.35);
          seed(
            x + lean * up * up * k + Math.cos(turn) * size * full,
            y - h * up * k + Math.sin(turn) * size * full,
            turn,
            size * 1.55 * full,
            tip + 0.08 + light * (gain + 0.12),
            clamp(gold + light + 0.1),
          );
        }
      }
    }
  });
  function put(i: number, tone: number, warm: number, cover: number) {
    own[i] = (own[i] ?? 0) * (1 - cover) + tone * cover;
    second[i] = (second[i] ?? 0) * (1 - cover) + warm * cover;
  }
  function seed(cx: number, cy: number, turn: number, long: number, tone: number, warm: number) {
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    for (let y = Math.max(0, Math.floor(cy - long)); y <= Math.min(height - 1, cy + long); y++)
      for (let x = Math.max(0, Math.floor(cx - long)); x <= Math.min(width - 1, cx + long); x++) {
        const along = ((x - cx) * cos + (y - cy) * sin) / long;
        const off = ((y - cy) * cos - (x - cx) * sin) / (long * 0.34);
        const cover = clamp((1 - far(along, off)) * long * 0.4);
        if (cover > 0) put(y * width + x, tone * (off < 0 ? 1.12 : 0.84), warm, cover);
      }
  }
  /** One blade: dark at its foot among the others, folded along its middle, the sun through the half that faces it. */
  function blade(
    cx: number,
    cy: number,
    high: number,
    lean: number,
    w: number,
    low: number,
    tip: number,
    warm: number,
    gain: number,
  ) {
    const y1 = Math.min(height - 1, Math.floor(cy));
    const y0 = Math.max(0, Math.ceil(cy - high));
    for (let y = y1; y >= y0; y--) {
      const up = (cy - y) / high;
      const mid = cx + lean * up * up;
      const half = (w / 2) * (TAPER[(up * 63) | 0] ?? 0) + 0.25;
      const from = Math.max(0, Math.floor(mid - half));
      const to = Math.min(width - 1, Math.ceil(mid + half));
      const shade = low + (tip - low) * up * (0.35 + 0.65 * up);
      for (let x = from; x <= to; x++) {
        const off = (x + 0.5 - mid) * (side ? -1 : 1);
        const cover = clamp(half + 0.5 - Math.abs(off));
        if (cover > 0)
          put(
            y * width + x,
            shade * (off < 0 ? 1 + 0.3 * gain : 1 - 0.45 * gain),
            warm * (0.35 + 0.65 * up),
            cover,
          );
      }
    }
  }
  return (y, o, w) => {
    o.set(own.subarray(y * width, (y + 1) * width));
    w.set(second.subarray(y * width, (y + 1) * width));
  };
};

export const cloth = { felt, paper, graphite, grass };
