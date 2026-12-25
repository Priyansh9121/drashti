import { daylight } from './cloth';
import type { Painter, Source, Stage } from './paint';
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

/*
 * The backgrounds that show something (hills, clouds, lamps in the evening), and those made from a picture: one of the
 * library's, or an evening on the water of our own.
 */

// ---- a picture to paint from ------------------------------------------------------------------------------------

/** A library picture as how light and how warm it is: a painted one is then in its family's colours, whatever it shows. */
export function sourceOf(rgba: Uint8ClampedArray, width: number, height: number): Source {
  const light = new Float32Array(width * height);
  const warm = new Float32Array(width * height);
  let low = 1;
  let high = 0;
  for (let i = 0; i < light.length; i++) {
    if ((i & 8191) === 0) rest();
    const r = (rgba[i * 4] ?? 0) / 255;
    const g = (rgba[i * 4 + 1] ?? 0) / 255;
    const b = (rgba[i * 4 + 2] ?? 0) / 255;
    const l = 0.3 * r + 0.59 * g + 0.11 * b;
    light[i] = l;
    warm[i] = clamp((r - b) * 1.5 - 0.12);
    if (l < low) low = l;
    if (l > high) high = l;
  }
  // From its darkest to its brightest over the same range, so a pale photo and a dark one both have their shapes.
  const spread = Math.max(0.2, high - low);
  for (let i = 0; i < light.length; i++) light[i] = 0.1 + (((light[i] ?? 0) - low) / spread) * 0.72;
  return { width, height, light, warm };
}

/** A picture of our own to paint from: `at` says how light and how warm it is at a place (0 to 1 across and down). */
function drawnBy(
  width: number,
  height: number,
  at: (u: number, v: number) => readonly [number, number],
): Source {
  const light = new Float32Array(width * height);
  const warm = new Float32Array(width * height);
  for (let i = 0; i < light.length; i++) {
    if (i % width === 0) rest();
    const [t, w] = at(((i % width) + 0.5) / width, (Math.floor(i / width) + 0.5) / height);
    light[i] = t;
    warm[i] = w;
  }
  return { width, height, light, warm };
}

/** Evening over still water: a great low sun to one side, its path on the water, far hills. */
function evening(seed: number): Source {
  const next = randomFrom(seed ^ 0x77e1);
  const noise = layered(softNoise(seed), 4);
  const sun = turned(seed) ? 0.05 + next() * 0.03 : 0.92 + next() * 0.03;
  const low = 0.4 + next() * 0.05;
  const shore = 0.6;
  const sky = (u: number, v: number): [number, number] => {
    const away = far((u - sun) * 1.78, v - low);
    const halo = Math.exp(-away * 2.7);
    const cloud = noise(u * 2.6 + 4, v * 11) * ease(0.58, 0.2, v) + 0.4 * noise(u * 6, v * 26);
    const level = Math.exp(-(((v - shore) / 0.2) ** 2));
    const disc = ease(0.128, 0.12, away);
    const t = 0.12 + 0.16 * level + 0.42 * halo + cloud * (0.14 + 0.22 * halo);
    return [
      mix(t, 0.97 - 0.12 * ease(low - 0.12, low + 0.12, v), disc),
      clamp(Math.max(0.15 * level + 1.15 * halo + cloud * 0.3, disc)),
    ];
  };
  return drawnBy(640, 360, (u, v) => {
    const hill =
      shore - 0.03 - 0.12 * clamp(0.5 + noise(u * 3.1 + 20, 3) * 1.4) * ease(0.1, 0.5, Math.abs(u - sun));
    if (v < hill) return sky(u, v);
    if (v < shore)
      return [
        0.05 + 0.1 * ease(hill, shore, v) + 0.03 * noise(u * 30, v * 40),
        0.3 * Math.exp(-Math.abs(u - sun) * 6),
      ];
    const deep = v - shore;
    const wave = noise(u * 9, v * 70 - deep * 40);
    const [t, w] = sky(u + wave * 0.012, shore - deep * 0.85 + wave * 0.03);
    const path = Math.exp(-(((u - sun + wave * 0.02) / (0.05 + deep * 0.3)) ** 2)) * ease(-0.25, 0.3, wave);
    return [mix(t * 0.78 - deep * 0.18 + wave * 0.045, 0.92, path * 0.9), Math.max(w * 0.7, path)];
  });
}

/** A lotus from above, laid in a corner, row upon row of petals; a smaller one across from it. Both keep clear of the words. */
function lotus(seed: number): Source {
  const noise = layered(softNoise(seed), 3);
  const flip = turned(seed);
  const flowers = [
    { x: flip ? -0.03 : 1.808, y: 1.03, r: 0.41 },
    { x: flip ? 1.79 : -0.012, y: -0.01, r: 0.34 },
  ];
  return drawnBy(960, 540, (u, v) => {
    const x = u * 1.778;
    let t = 0.12 + 0.08 * noise(x * 2.2, v * 2.2) + 0.1 * ease(0.9, 0, far(x, v));
    let w = 0;
    // A line of gold all round, as such a floor has.
    const rim = Math.min(x, 1.778 - x, v, 1 - v);
    if (rim > 0.082 && rim < 0.103) [t, w] = [0.5, 1];
    for (const f of flowers) {
      const away = far(x - f.x, v - f.y) / f.r;
      if (away > 1.2) continue;
      if (away > 1.1) [t, w] = [0.6, 1];
      const turn = Math.atan2(v - f.y, x - f.x);
      // From the outer row in, each half a petal round from the last.
      for (const [r1, off, tone, gold] of [
        [1.02, 0, 0.62, 0],
        [0.76, 0.5, 0.92, 0],
        [0.48, 0, 0.62, 1],
      ] as const) {
        const part = (((turn / 6.28319) * 12 + off + 12) % 1) - 0.5;
        const long = away / r1;
        // Round at its widest, pointed at its tip; a line of gold round each.
        const edge = 0.5 * Math.sin(Math.PI * clamp(long * 0.8 + 0.18) ** 1.7) ** 0.62;
        const inside = (edge - Math.abs(part)) * long * r1 * 3.1;
        if (long >= 1 || inside <= 0) continue;
        [t, w] = inside < 0.085 ? [0.52, 1] : [tone * (0.62 + 0.4 * long), gold];
      }
      if (away < 0.17) [t, w] = [0.92, 1];
    }
    return [t, w];
  });
}

/** Ripe fields under a wide sky, tall dark trees at the sides. */
function fields(seed: number): Source {
  const next = randomFrom(seed ^ 0x90ad);
  const noise = layered(softNoise(seed), 4);
  const flip = turned(seed);
  const trees = [
    { x: 0.05, w: 0.052, top: 0.05, foot: 0.86 },
    { x: 0.13, w: 0.036, top: 0.27, foot: 0.79 },
    { x: 0.955, w: 0.042, top: 0.2, foot: 0.84 },
    { x: 0.885, w: 0.026, top: 0.42, foot: 0.74 },
  ].map((f) => ({ ...f, x: (flip ? 1 - f.x : f.x) + (next() - 0.5) * 0.02 }));
  const sun = flip ? 0.03 : 0.97;
  return drawnBy(960, 540, (u, v) => {
    const land = 0.69 + 0.02 * noise(u * 2.4, 7);
    const hill = land - 0.045 - 0.075 * (0.5 + noise(u * 2.1 + 30, 3));
    for (const f of trees) {
      const up = (f.foot - v) / (f.foot - f.top);
      if (up <= 0 || up >= 1) continue;
      // A flame's shape, widest low down and standing on its foot, its edge ragged.
      const half =
        f.w * (1 - up ** 1.5) ** 0.8 * ease(-0.12, 0.2, up) * (0.9 + 0.3 * noise(f.x * 90, v * 11));
      if (Math.abs(u - f.x) < half) return [0.05 + 0.2 * clamp(0.5 + noise(u * 34, v * 9) * 1.6), 0.05];
    }
    if (v < hill) {
      // Long clouds, brightest away from the words, and the light from beyond one upper corner.
      const x = u + 0.07 * noise(u * 3, v * 5 + 9);
      const cloud = ease(-0.12, 0.34, noise(x * 2.3 + 3, v * 8 + 1));
      const out = ease(0.3, 1, far(u * 2 - 1, (v - 0.5) * 1.5));
      const halo = Math.exp(-far((u - sun) * 1.4, v) * 2.4);
      return [
        0.27 + 0.12 * ease(0, hill, v) + cloud * (0.09 + 0.3 * out) + halo * 0.42,
        clamp(halo * 1.4 - 0.12),
      ];
    }
    if (v < land) return [0.17 + 0.16 * noise(u * 14, v * 40), 0.08];
    const near = (v - land) / (1 - land);
    const rows = Math.sin(((u - 0.5) / (0.1 + near)) * 24 + noise(u * 5, v * 5) * 2);
    // Here and there a flower, larger the nearer it stands.
    const flower = ease(0.3, 0.42, noise(u * 34, v * 46)) * ease(0.3, 0.7, near);
    const ripe = 0.4 + 0.13 * rows * near + 0.22 * noise(u * 8, v * 30) + 0.1 * (1 - near);
    // Each tree's shadow lies on the field, away from the sun.
    let shade = 0;
    for (const f of trees) {
      const out = (u - f.x) * (sun < 0.5 ? 1 : -1);
      const lies = ease(-f.w, -f.w * 0.4, out) * (1 - ease(f.w, f.w * 4.5, out));
      shade = Math.max(shade, lies * (1 - ease(0.012, 0.03, Math.abs(v - f.foot))));
    }
    if (shade > 0.5) return [0.13, 0.35];
    return [mix(ripe, 0.72, flower), 0.96 - 0.16 * near * (0.5 - 0.5 * rows)];
  });
}

/** A valley at sunrise: ridge before ridge, high at both sides and low under the words, the sun over one of them. */
function valley(seed: number): Source {
  const noise = layered(softNoise(seed), 4);
  const flip = turned(seed);
  const ridges = [0, 1, 2, 3].map((n) => {
    const top = (u: number) => {
      const side = ease(0.56, 1.04, Math.abs(u - 0.5) * 2);
      const peaks = noise(u * (3.4 + n) + n * 17, n * 5 + 2);
      return 0.83 + n * 0.05 - side * (0.5 - n * 0.115) - peaks * (0.03 + 0.24 * side);
    };
    return Float32Array.from({ length: 962 }, (_, i) => top((i - 0.5) / 960));
  });
  return drawnBy(960, 540, (u, v) => {
    const x = flip ? u : 1 - u;
    const i = Math.round(u * 960);
    const near = Math.exp(-x * 2.6);
    for (let n = 3; n >= 0; n--) {
      const top = ridges[n]?.[i] ?? 1;
      if (v < top) continue;
      // The slope that faces the sun is lit; each ridge sinks into the haze before the next.
      const slope = ((ridges[n]?.[i + 1] ?? top) - top) * 960 * (flip ? -1 : 1);
      const lit = ease(-1.6, 1.5, slope);
      const deep = Math.exp((top - v) * (9 - n));
      return [0.1 + deep * (0.3 + 0.5 * lit) * (0.7 + 0.5 * near), clamp(near * 1.5 * deep + 0.15)];
    }
    const sun = far((x - 0.085) * 1.778, v - 0.15);
    if (sun < 0.095) return [1 - 0.25 * ease(0.03, 0.095, sun), 1];
    return [clamp(0.42 * Math.exp((0.095 - sun) * 9)), 1];
  });
}

/** What a stage paints from, looked at by the pixel: covering the picture whole, whatever its shape. */
interface Look {
  light: (x: number, y: number) => number;
  warm: (x: number, y: number) => number;
}

function lookAt(s: Stage, own: (seed: number) => Source = evening): Look {
  const source = s.source ?? own(s.seed);
  const scale = Math.max(s.width / source.width, s.height / source.height);
  const left = (source.width - s.width / scale) / 2;
  const top = (source.height - s.height / scale) / 2;
  const at = (from: Float32Array) => (x: number, y: number) => {
    const sx = clamp(x / scale + left - 0.5, 0, source.width - 1.001);
    const sy = clamp(y / scale + top - 0.5, 0, source.height - 1.001);
    const i = sx | 0;
    const j = sy | 0;
    const fx = sx - i;
    const fy = sy - j;
    const a = j * source.width + i;
    const b = a + source.width;
    const up = (from[a] ?? 0) + ((from[a + 1] ?? 0) - (from[a] ?? 0)) * fx;
    const down = (from[b] ?? 0) + ((from[b + 1] ?? 0) - (from[b] ?? 0)) * fx;
    return up + (down - up) * fy;
  };
  return { light: at(source.light), warm: at(source.warm) };
}

// ---- hills and clouds -------------------------------------------------------------------------------------------

/** Ridge behind ridge in the morning mist, all in one colour: the farther, the paler. */
const hills: Painter = (s) => {
  const { width, height, k } = s;
  const noise = softNoise(s.seed);
  const rough = layered(noise, 5, 0.52);
  const sun = turned(s.seed) ? 0.1 + s.next() * 0.08 : 0.82 + s.next() * 0.08;
  // The sun is round on a screen of any shape: how far it is, both ways, is in one unit.
  const unit = 1080 * k;
  const count = 7;
  const ridges = Array.from({ length: count }, (_, i) => {
    const near = i / (count - 1);
    const base = 0.44 + 0.56 * near ** 1.25;
    const tall = 0.1 + 0.075 * near;
    const size = mix(520, 900, near);
    const line = new Float32Array(width);
    // Its foot, where the mist begins to rise, without its trees.
    const foot = new Float32Array(width);
    for (let x = 0; x < width; x++) {
      const u = x / k;
      let y = base - tall * (0.35 + rough(u / size + i * 13.7, i * 7.1) * 1.55);
      foot[x] = y * height;
      // Trees along the two nearest: points of uneven height, close together.
      if (near > 0.8) {
        const each = near > 0.95 ? 11 : 7.5;
        const n = Math.floor(u / each);
        const peak = 1 - Math.abs((u / each - n) * 2 - 1);
        const high = chance(n, i, s.seed) ** 1.6 * (0.5 + 0.5 * noise(u / 90, i * 3));
        y -= peak * (0.35 + high * 1.9) * (near > 0.95 ? 0.021 : 0.012) + 0.003 * noise(u / 2.6, i);
      }
      line[x] = y * height;
    }
    return {
      line,
      foot,
      tone: mix(0.43, 0.1, near ** 0.8),
      mist: mix(0.1, 0.17, near),
      deep: mix(110, 210, near) * k,
    };
  });
  const mist = new Field(width, height, Math.max(2, Math.round(9 * k)), (x, y) =>
    rough(x / (760 * k), y / (190 * k) + 50),
  );
  const m = new Float32Array(width);
  const grain = grainOf(s.seed, k * 1.2);
  return (y, own, second) => {
    mist.row(y, m);
    const g = (y & (grain.side - 1)) * grain.side;
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const dx = (x - sun * width) / unit;
      const dy = (y - 0.27 * height) / unit;
      const away = Math.sqrt(dx * dx + dy * dy);
      const halo = Math.exp(-away * 2.6);
      const disc = ease(0.05, 0.043, away);
      let t = mix(0.25 + 0.22 * ease(0, 0.5, v) + halo * 0.27 + (m[x] ?? 0) * 0.035, 0.93, disc);
      let w = Math.max(disc * 0.8, Math.exp(-away * 9) * 0.55);
      // From the nearest that hides all behind it.
      let first = count - 1;
      while (first > 0 && y < (ridges[first]?.line[x] ?? 0)) first--;
      for (let i = first; i < count; i++) {
        const r = ridges[i];
        if (!r) continue;
        const cover = clamp(y + 1 - (r.line[x] ?? 0));
        if (cover <= 0) continue;
        const rise = r.mist * ease(0, r.deep, y - (r.foot[x] ?? 0)) * (1 + (m[x] ?? 0) * 1.1);
        t = mix(t, r.tone + rise + halo * 0.13 * (1 - i / count), cover);
        w = mix(w, 0, cover);
      }
      own[x] = t + (grain.values[g + (x & (grain.side - 1))] ?? 0) * 0.006;
      second[x] = w;
    }
  };
};

/** Clouds with the sun on their tops, gathered at the edges, and open sky between them. */
const clouds: Painter = (s) => {
  const { width, height, k } = s;
  const mass = layered(softNoise(s.seed), 3, 0.45);
  const round = softNoise(s.seed + 5);
  const slow = softNoise(s.seed + 3);
  /** Rounded heaps with creases between them, in five sizes, as a cloud's top has. */
  const heaps = (x: number, y: number) => {
    let sum = 0;
    for (let i = 0, a = 0.5; i < 5; i++, a *= 0.52) {
      sum += Math.abs(round(x, y)) * a;
      const nx = x * 1.72 - y * 1.08 + 5.1;
      y = x * 1.08 + y * 1.72 + 3.7;
      x = nx;
    }
    return sum;
  };
  const cell = Math.max(1, Math.round(2 * k));
  const flip = turned(s.seed) ? 1 : -1;
  const size = 560 * k;
  const thick = new Field(width, height, cell);
  for (let j = 0, i = 0; j < thick.rows; j++) {
    if ((j & 31) === 0) s.tell((j / thick.rows) * 0.9);
    rest();
    const py = thick.down(j);
    const v = py / height;
    for (let c = 0; c < thick.columns; c++, i++) {
      const px = thick.across(c);
      const u = px / width - 0.5;
      const x = px / size;
      const y = (py / size) * 1.3;
      const bend = 0.12 * slow(x * 2.4, y * 2.4 + 5);
      const gather =
        0.86 * ease(0.5, 1.02, v + u * 0.4 * flip) +
        0.4 * ease(0.22, -0.16, v - u * 0.36 * flip) -
        // None where words stand: only its brightest rags would be left of it there.
        0.6 * ease(0.92, 0.62, Math.sqrt(far((2 * u) ** 2, (2 * v - 1) ** 2)));
      thick.values[i] =
        mass(x + bend, y) * 0.62 + (heaps(x * 2.1 + bend, y * 2.1) - 0.24) * 0.95 + gather - 0.36;
    }
  }
  // The sun stands above and to the left: a place is lit by how much cloud is in its way there.
  const off = Math.max(1, Math.round((15 * k) / cell));
  const { columns, rows, values } = thick;
  const sunlit = new Field(width, height, cell);
  for (let j = 0, i = 0; j < rows; j++) {
    rest();
    for (let c = 0; c < columns; c++, i++) {
      const one = values[Math.max(0, j - off) * columns + Math.max(0, c - (off >> 1))] ?? 0;
      const two = values[Math.max(0, j - off * 5) * columns + Math.max(0, c - off * 2)] ?? 0;
      sunlit.values[i] = clamp(0.66 + ((values[i] ?? 0) - one) * 1.5 - Math.max(0, two) * 0.62);
    }
  }
  const a = new Float32Array(width);
  const b = new Float32Array(width);
  const grain = grainOf(s.seed, k * 1.2);
  return (y, own, second) => {
    thick.row(y, a);
    sunlit.row(y, b);
    const g = (y & (grain.side - 1)) * grain.side;
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const d = a[x] ?? 0;
      const cover = ease(-0.05, 0.2, d);
      const lit1 = b[x] ?? 0;
      own[x] =
        mix(0.22 + v * 0.2, 0.34 + lit1 * 0.6, cover * 0.95) +
        (grain.values[g + (x & (grain.side - 1))] ?? 0) * 0.006;
      second[x] = cover * ease(0.62, 0.95, lit1) * 0.1;
    }
  };
};

// ---- made from a picture ----------------------------------------------------------------------------------------

/** Rows of round dots on a slant, larger where the picture is lighter, as in print. */
const halftone: Painter = (s) => {
  const { width, k } = s;
  const sweep = (seed: number): Source => {
    const flip = turned(seed);
    const noise = softNoise(seed);
    const w = 320;
    const h = 180;
    const light = new Float32Array(w * h);
    const warm = new Float32Array(w * h);
    for (let j = 0, i = 0; j < h; j++)
      for (let c = 0; c < w; c++, i++) {
        const u = flip ? 1 - c / w : c / w;
        const v = j / h;
        const fold = Math.sin((u * 1.5 + v * 1.1) * 5.2 + noise(u * 2.2, v * 2.2) * 2.4);
        const edge = ease(0.2, 0.75, far(u - 0.42, (v - 0.42) * 0.9));
        light[i] = clamp(0.05 + edge * (0.62 + fold * 0.42) + 0.05 * fold);
        warm[i] = ease(0.55, 1.05, u * 0.6 + v * 0.62) * 0.9;
      }
    return { width: w, height: h, light, warm };
  };
  const look = lookAt(s, sweep);
  const pitch = 25;
  const cos = Math.cos(0.42);
  const sin = Math.sin(0.42);
  const day = daylight(s);
  const c = new Float32Array(width);
  return (py, own, second) => {
    day.row(py, c);
    const y = (py + 0.5) / k;
    let was = -1e9;
    let r = 0;
    let warm = 0;
    let mx = 0;
    let my = 0;
    for (let px = 0; px < width; px++) {
      const x = (px + 0.5) / k;
      const u = (x * cos + y * sin) / pitch;
      const v = (y * cos - x * sin) / pitch;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const key = i * 4099 + j;
      if (key !== was) {
        was = key;
        mx = i + 0.5;
        my = j + 0.5;
        const cx = (mx * cos - my * sin) * pitch * k;
        const cy = (mx * sin + my * cos) * pitch * k;
        const t = clamp(look.light(cx, cy));
        r = Math.sqrt(t) * 0.62 * pitch;
        warm = look.warm(cx, cy);
      }
      const away = far(u - mx, v - my) * pitch;
      const cover = clamp((r - away) * k + 0.5);
      const day1 = c[px] ?? 0;
      own[px] =
        0.17 + day1 * 0.07 + cover * (0.1 + 0.05 * day1 + (r / pitch) * 0.55) * (s.ink > 0 ? 1 : -0.6);
      second[px] = cover * warm;
    }
  };
};

/** The order in which an even 8 by 8 square fills up. */
const ORDER = Float32Array.from({ length: 64 }, (_, i) => {
  const x = i & 7;
  const y = i >> 3;
  const q = x ^ y;
  const bits =
    ((q & 1) << 5) | ((y & 1) << 4) | ((q & 2) << 2) | ((y & 2) << 1) | ((q & 4) >> 1) | ((y & 4) >> 2);
  return (bits + 0.5) / 64;
});

/** A picture in six tones of small squares, the ones between made by mixing them. */
const dithered: Painter = (s) => {
  const { width, k } = s;
  const look = lookAt(s);
  const size = Math.max(1, Math.round(5.4 * k));
  const tones = 5;
  const own1 = new Float32Array(Math.ceil(width / size));
  const second1 = new Float32Array(own1.length);
  let was = -1;
  return (y, own, second) => {
    const j = Math.floor(y / size);
    if (j !== was) {
      was = j;
      for (let i = 0; i < own1.length; i++) {
        const cx = (i + 0.5) * size;
        const cy = (j + 0.5) * size;
        const at = ORDER[(j & 7) * 8 + (i & 7)] ?? 0;
        const t = clamp(look.light(cx, cy)) * tones;
        const step = Math.min(tones, Math.floor(t + at));
        own1[i] = 0.09 + (step / tones) * 0.8;
        second1[i] = look.warm(cx, cy) > at * 0.92 + 0.04 ? 0.85 : 0;
      }
    }
    for (let x = 0; x < width; x++) {
      const i = Math.floor(x / size);
      own[x] = own1[i] ?? 0;
      second[x] = second1[i] ?? 0;
    }
  };
};

/** Small glass tiles set by hand: each a little turned to the light, some of them gold. */
const mosaic: Painter = (s) => {
  const { width, k } = s;
  const look = lookAt(s, lotus);
  const cell = 22;
  const columns = Math.ceil(width / k / cell) + 1;
  interface Tile {
    x: number;
    y: number;
    half: number;
    tone: number;
    warm: number;
    tx: number;
    ty: number;
  }
  let tiles: Tile[] = [];
  let was = -1;
  const setRow = (j: number): Tile[] =>
    Array.from({ length: columns }, (_, i) => {
      const r = (n: number) => chance(i, j, s.seed + n);
      const x = (i + 0.5) * cell;
      const y = (j + 0.5) * cell;
      const gold = r(5) > 0.985;
      return {
        x: x + (r(0) - 0.5) * 1.7,
        y: y + (r(1) - 0.5) * 1.7,
        half: cell / 2 - 1.35 - r(2) * 0.8,
        tone: 0.05 + look.light(x * k, y * k) * 0.8 + (r(3) - 0.5) * 0.085 + (gold ? 0.07 : 0),
        warm: clamp(look.warm(x * k, y * k) * 0.9 + (r(4) - 0.5) * 0.24 + (gold ? 0.7 : 0)),
        tx: (r(6) - 0.5) * 0.11,
        ty: (r(7) - 0.5) * 0.11,
      };
    });
  const noise = softNoise(s.seed);
  return (py, own, second) => {
    const y = (py + 0.5) / k;
    const j = Math.floor(y / cell);
    if (j !== was) {
      was = j;
      tiles = setRow(j);
    }
    for (let px = 0; px < width; px++) {
      const x = (px + 0.5) / k;
      const tile = tiles[Math.floor(x / cell)];
      if (!tile) continue;
      const dx = x - tile.x;
      const dy = y - tile.y;
      const round = 3.2;
      const qx = Math.abs(dx) - tile.half + round;
      const qy = Math.abs(dy) - tile.half + round;
      const inside = far(Math.max(0, qx), Math.max(0, qy)) + Math.min(0, Math.max(qx, qy)) - round;
      const cover = clamp(0.5 - inside * k);
      // The edge that faces the light is bright, the one away from it dark.
      const lip = ease(-3.2, -0.4, inside);
      const face = qx > qy ? (dx < 0 ? 0.62 : -0.62) : dy < 0 ? 0.8 : -0.8;
      const glass = noise(x / 13, y / 13) * 0.012 + (dx * tile.tx + dy * tile.ty) / 15;
      const t = tile.tone + glass + lip * face * (0.05 + tile.tone * 0.12);
      own[px] = mix(0.1, t, cover);
      second[px] = tile.warm * cover;
    }
  };
};

/** A photo far out of focus; without one, the lamps of an evening. */
const blurred: Painter = (s) => {
  const { width, height, k } = s;
  const grain = grainOf(s.seed, k * 1.25);
  if (s.source) {
    const look = lookAt(s);
    // Each value the average of a wide round of the picture, then drawn smooth between them.
    const wide = (of: Look['light']) =>
      new Field(width, height, Math.max(4, Math.round(26 * k)), (x, y) => {
        let sum = 0;
        for (let i = 0; i < 48; i++) {
          const away = Math.sqrt((i + 0.5) / 48) * 74 * k;
          sum += of(x + Math.cos(i * 2.399963) * away, y + Math.sin(i * 2.399963) * away);
        }
        return sum / 48;
      });
    const a = wide(look.light);
    const b = wide(look.warm);
    return (y, own, second) => {
      a.row(y, own);
      b.row(y, second);
      const g = (y & (grain.side - 1)) * grain.side;
      for (let x = 0; x < width; x++)
        own[x] = (own[x] ?? 0) * 0.92 + (grain.values[g + (x & (grain.side - 1))] ?? 0) * 0.012;
    };
  }
  const slow = layered(softNoise(s.seed), 2);
  const flip = turned(s.seed);
  const dusk = new Field(width, height, Math.max(4, Math.round(30 * k)), (x, y) => {
    const u = flip ? 1 - x / width : x / width;
    const v = y / height;
    return (
      0.15 +
      0.09 * Math.exp(-(((v - 0.9) / 0.34) ** 2)) +
      0.05 * ease(0.5, 1.05, u) +
      slow(x / (640 * k), y / (420 * k)) * 0.07
    );
  });
  const own1 = new Float32Array(width * height);
  const second1 = new Float32Array(width * height);
  const lamps = 110;
  for (let n = 0; n < lamps; n++) {
    s.tell(n / lamps);
    rest();
    // In two loose strings, one low across the picture and one high in a corner; a few stand alone.
    const kind = s.next();
    const along = s.next();
    let u = along;
    let v: number;
    if (kind < 0.62) v = 0.87 + 0.1 * Math.sin(along * 5 + s.seed) * 0.6 + (s.next() - 0.5) * 0.2;
    else if (kind < 0.9) {
      u = 0.7 + along * 0.36;
      v = 0.01 + along * 0.3 + (s.next() - 0.5) * 0.3;
    } else v = s.next();
    const calm = far((u - 0.5) * 1.15, (v - 0.48) * 1.25);
    const r = (12 + s.next() ** 2 * 60) * k;
    const strong = (0.05 + 0.27 * s.next() ** 2) * ease(0.1, 0.5, calm);
    const warm = 0.55 + s.next() * 0.45;
    const cx = (flip ? 1 - u : u) * width;
    const cy = v * height;
    const soft = 1.8 * k + r * 0.03;
    for (let y = Math.max(0, Math.floor(cy - r - soft)); y < Math.min(height, cy + r + soft); y++)
      for (let x = Math.max(0, Math.floor(cx - r - soft)); x < Math.min(width, cx + r + soft); x++) {
        const away = far(x + 0.5 - cx, y + 0.5 - cy);
        const cover = ease(r + soft, r - soft, away);
        if (cover <= 0) continue;
        // A lens draws a lamp as an even disc, a little brighter at its rim.
        const add = cover * strong * (0.8 + 0.34 * ease(0.62, 0.97, away / r));
        const i = y * width + x;
        own1[i] = (own1[i] ?? 0) + add * (1 - (own1[i] ?? 0) * 1.35);
        second1[i] = Math.max(second1[i] ?? 0, cover * warm * Math.min(1, 0.45 + strong * 2.2));
      }
  }
  return (y, own, second) => {
    dusk.row(y, own);
    const from = y * width;
    const g = (y & (grain.side - 1)) * grain.side;
    for (let x = 0; x < width; x++) {
      const add = own1[from + x] ?? 0;
      own[x] = (own[x] ?? 0) + add * 0.95 + (grain.values[g + (x & (grain.side - 1))] ?? 0) * 0.011;
      second[x] = second1[from + x] ?? 0;
    }
  };
};

/** Oil on canvas: broad strokes first, finer ones over them, each with the marks of its bristles. */
const painting: Painter = (s) => {
  const { width, height, k } = s;
  const look = lookAt(s, fields);
  const own1 = new Float32Array(width * height);
  const second1 = new Float32Array(width * height);
  const thick = new Float32Array(width * height).fill(0.4);
  // The ground is laid in first, in the picture's own colours a little darker, as a painter does.
  const light = new Field(width, height, Math.max(1, Math.round(4 * k)), (x, y) => look.light(x, y) * 0.85);
  const warmth = new Field(width, height, light.cell, look.warm);
  for (let y = 0; y < height; y++) {
    rest();
    light.row(y, own1.subarray(y * width, (y + 1) * width));
    warmth.row(y, second1.subarray(y * width, (y + 1) * width));
  }
  const hairs = Float32Array.from({ length: 4096 }, () => s.next());
  for (let i = 1; i < hairs.length; i++) hairs[i] = (hairs[i - 1] ?? 0) * 0.45 + (hairs[i] ?? 0) * 0.55;
  const noise = softNoise(s.seed);
  const layers = [
    { long: 150, wide: 32, times: 5, fine: 0 },
    { long: 92, wide: 18, times: 5, fine: 0 },
    { long: 48, wide: 10, times: 5, fine: 1 },
  ];
  const area = (width * height) / (k * k);
  layers.forEach(({ long, wide, times, fine }, n) => {
    const count = Math.round((area * times) / (long * wide * 2.6));
    for (let i = 0; i < count; i++) {
      if ((i & 1023) === 0) s.tell((n + i / count) / layers.length);
      rest();
      const cx = s.next() * width;
      const cy = s.next() * height;
      const near = 9 * k;
      const gx = look.light(cx + near, cy) - look.light(cx - near, cy);
      const gy = look.light(cx, cy + near) - look.light(cx, cy - near);
      const steep = far(gx, gy);
      const keep = s.next();
      if (fine && keep > 0.16 + steep * 7) continue;
      // Along the shapes where there are any; else the slow sway of the hand.
      const sway = noise(cx / (300 * k), cy / (220 * k)) * 0.7;
      const shape = Math.atan2(gx, -gy);
      const level = Math.abs(shape) > 1.5708 ? shape - Math.sign(shape) * 3.14159 : shape;
      const turn = mix(sway, level, ease(0.015, 0.09, steep)) + (s.next() - 0.5) * 0.45;
      const tone = look.light(cx, cy) + (s.next() - 0.5) * 0.085;
      const warm = clamp(look.warm(cx, cy) + (s.next() - 0.5) * 0.34);
      stroke(
        cx,
        cy,
        turn,
        long * k * (0.3 + s.next() * 0.34),
        wide * k * (0.32 + s.next() * 0.3),
        tone,
        warm,
      );
    }
  });
  function stroke(cx: number, cy: number, turn: number, l: number, w: number, tone: number, warm: number) {
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const bend = ((s.next() - 0.5) * 0.5 * w) / (l * l);
    const hair = Math.floor(s.next() * 4000);
    const count = Math.max(6, Math.min(60, Math.round((w * 2) / (0.9 * k))));
    const reach = Math.abs(sin) * l + Math.abs(cos) * w * 1.3;
    const side = Math.abs(cos) * l + Math.abs(sin) * w * 1.3;
    const y1 = Math.min(height - 1, Math.floor(cy + reach));
    const x0 = Math.max(0, Math.ceil(cx - side));
    const x1 = Math.min(width - 1, Math.floor(cx + side));
    for (let y = Math.max(0, Math.ceil(cy - reach)); y <= y1; y++) {
      const dy = y - cy;
      let along = (x0 - cx) * cos + dy * sin;
      let off = dy * cos - (x0 - cx) * sin;
      const from = y * width;
      for (let x = x0; x <= x1; x++, along += cos, off -= sin) {
        if (along > l || along < -l) continue;
        const o = off + bend * along * along;
        if (o > w || o < -w) continue;
        const at = (along / l + 1) * 0.5;
        const h = hairs[hair + (((o / w + 1) * 0.5 * count) | 0)] ?? 0;
        // Full where the brush went down, dry and streaky where it left.
        const rest = clamp((1.02 - at - h * 0.34) * 9) * clamp(at * 14 + h * 0.6);
        const edge = clamp((w - Math.abs(o)) / k + 0.25);
        const cover = rest * edge * 0.93;
        if (cover <= 0.02) continue;
        const i = from + x;
        own1[i] = (own1[i] ?? 0) + (tone + (h - 0.5) * 0.055 - (own1[i] ?? 0)) * cover;
        second1[i] = (second1[i] ?? 0) + (warm - (second1[i] ?? 0)) * cover;
        thick[i] = (thick[i] ?? 0) + (h + 0.35 * edge - (thick[i] ?? 0)) * cover;
      }
    }
  }
  const step = Math.max(1, Math.round(k));
  return (y, own, second) => {
    const from = y * width;
    const above = Math.max(0, y - step) * width;
    for (let x = 0; x < width; x++) {
      const i = from + x;
      const ridge = (thick[i] ?? 0) - (thick[above + (x >= step ? x - step : x)] ?? 0);
      own[x] = (own1[i] ?? 0) * 0.92 + 0.03 + ridge * 0.055;
      second[x] = second1[i] ?? 0;
    }
  };
};

/** Ten signs from empty to full, five squares wide and seven high, a number for each row. */
const SIGNS: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 4, 0],
  [0, 0, 4, 0, 0, 4, 0],
  [0, 0, 0, 14, 0, 0, 0],
  [0, 0, 14, 0, 14, 0, 0],
  [0, 4, 4, 31, 4, 4, 0],
  [0, 21, 14, 31, 14, 21, 0],
  [25, 26, 2, 4, 8, 11, 19],
  [10, 10, 31, 10, 31, 10, 10],
  [14, 17, 23, 21, 23, 16, 14],
];

/** A picture written in signs, a fuller one where it is lighter, and whole squares where it is brightest. */
const letters: Painter = (s) => {
  const { width, k } = s;
  const look = lookAt(s, valley);
  const dot = Math.max(1, Math.round(2 * k));
  const wide = dot * 7;
  const high = dot * 10;
  const columns = Math.ceil(width / wide);
  const sign = new Uint8Array(columns);
  const tone = new Float32Array(columns);
  const warm = new Float32Array(columns);
  const day = daylight(s);
  const c = new Float32Array(width);
  let was = -1;
  return (y, own, second) => {
    day.row(y, c);
    const j = Math.floor(y / high);
    if (j !== was) {
      was = j;
      for (let i = 0; i < columns; i++) {
        const t = clamp(look.light((i + 0.5) * wide, (j + 0.5) * high));
        const n = clamp((t - 0.12) / 0.62) * 9.4 + chance(i, j, s.seed) * 1.1 - 0.4;
        sign[i] = Math.max(0, Math.min(10, Math.floor(n)));
        tone[i] = t;
        warm[i] = look.warm((i + 0.5) * wide, (j + 0.5) * high);
      }
    }
    const row = Math.floor((y - j * high) / dot) - 1;
    for (let x = 0; x < width; x++) {
      const i = Math.floor(x / wide);
      const column = Math.floor((x - i * wide) / dot) - 1;
      const n = sign[i] ?? 0;
      const ground = 0.13 + (c[x] ?? 0) * 0.09 + (tone[i] ?? 0) * 0.05;
      let on = 0;
      if (n === 10) on = column >= -1 && row >= -1 && column < 5 && row < 8 ? 1 : 0;
      else if (row >= 0 && row < 7 && column >= 0 && column < 5)
        on = ((SIGNS[n]?.[row] ?? 0) >> (4 - column)) & 1;
      own[x] = ground + on * (0.21 + (tone[i] ?? 0) * 0.5) * s.ink;
      second[x] = on * (warm[i] ?? 0);
    }
  };
};

export const pictures = { hills, clouds, halftone, dithered, mosaic, blurred, painting, letters };
