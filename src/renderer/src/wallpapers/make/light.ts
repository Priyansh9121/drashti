import { daylight } from './cloth';
import type { Painter, Stage } from './paint';
import { between, clamp, ease, far, Field, grainOf, layered, mix, softNoise, turned } from './noise';
import { rest } from './rest';

/* The backgrounds made of light: through fluted glass, on water, in silk, under a lens, or only itself. */

/** Soft pools of light: where, how wide and how strong. */
interface Pool {
  x: number;
  y: number;
  wide: number;
  high: number;
  gain: number;
}

const pools = (s: Stage, list: readonly Pool[], ground: (u: number, v: number) => number): Field =>
  new Field(s.width, s.height, Math.max(3, Math.round(s.height / 90)), (px, py) => {
    const u = px / s.width;
    const v = py / s.height;
    let sum = ground(u, v);
    for (const p of list) {
      const dx = (u - p.x) / p.wide;
      const dy = (v - p.y) / p.high;
      sum += p.gain * Math.exp(-(dx * dx + dy * dy));
    }
    return sum;
  });

/** Upright ribs of clear glass, each a lens that turns the light behind it round. */
const fluted: Painter = (s) => {
  const { width, k } = s;
  const side = turned(s.seed) ? 0 : 1;
  const away = 1 - side;
  const behind = pools(
    s,
    [
      { x: mix(0.02, 0.98, side), y: 0.12 + s.next() * 0.15, wide: 0.3, high: 0.55, gain: 0.5 },
      { x: mix(0.12, 0.88, away), y: 0.95, wide: 0.26, high: 0.5, gain: 0.4 },
      { x: 0.35 + s.next() * 0.3, y: -0.1, wide: 0.2, high: 0.3, gain: 0.2 },
    ],
    (u, v) => 0.13 + 0.06 * (1 - v) + 0.03 * Math.sin(u * 5 + s.seed),
  );
  const glow = pools(s, [{ x: mix(0.08, 0.92, away), y: 1.02, wide: 0.24, high: 0.42, gain: 0.95 }], () => 0);
  const rib = 44 * k;
  const from = new Float32Array(width);
  const shade = new Float32Array(width);
  const shine = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const n = Math.floor((x + 0.5) / rib);
    const at = ((x + 0.5) / rib - n) * 2 - 1;
    // The rib bends what is behind it, more towards its edges, so each shows a small turned-round piece of it.
    const bend = at / Math.sqrt(1.12 - at * at);
    from[x] = (n + 0.5) * rib - bend * rib * 1.55;
    shade[x] = 1 - 0.36 * Math.abs(at) ** 5 - 0.1 * ease(-0.2, 1, at);
    shine[x] = 0.065 * Math.exp(-(((at + 0.62) / 0.1) ** 2)) + 0.022 * Math.exp(-(((at - 0.78) / 0.07) ** 2));
  }
  const a = new Float32Array(width);
  const b = new Float32Array(width);
  const grain = grainOf(s.seed, k);
  return (y, own, second) => {
    behind.row(y, a);
    glow.row(y, b);
    const g = (y & (grain.side - 1)) * grain.side;
    for (let x = 0; x < width; x++) {
      const seen = between(a, from[x] ?? 0);
      own[x] =
        seen * (shade[x] ?? 0) +
        (shine[x] ?? 0) * (0.35 + seen * 1.6) +
        (grain.values[g + (x & (grain.side - 1))] ?? 0) * 0.004;
      second[x] = between(b, from[x] ?? 0);
    }
  };
};

/** Heat as a camera sees it: a warm current coming in from one corner, a weaker one from the other, cool between. */
const thermal: Painter = (s) => {
  const { width, height, k } = s;
  const side = turned(s.seed) ? 0 : 1;
  const slow = layered(softNoise(s.seed), 2, 0.4);
  const turn = softNoise(s.seed + 11);
  const heat = new Field(width, height, Math.max(3, Math.round(height / 200)), (px, py) => {
    const [x, y] = [px / (760 * k), py / (760 * k)];
    // From the corner, or from the far one, each lying along its floor; the slow turning makes their shores uneven.
    const from = (u: number, v: number) => far(u * 1.1, v * 1.9);
    const u = px / width + 0.13 * turn(x, y + 3);
    const v = py / height + 0.1 * turn(x + 7, y);
    const near = from(u - side, v - 1.04);
    const across = from((u - 1 + side) * 1.5, v + 0.06);
    const rings = 0.03 * Math.sin(near * 24) * ease(1.3, 0.4, near);
    return ease(0.98, 0.02, near) + 0.85 * ease(0.8, 0, across) + rings + slow(x, y) * 0.12;
  });
  const grain = grainOf(s.seed, k * 1.3);
  return (y, own, second) => {
    heat.row(y, own);
    const g = (y & (grain.side - 1)) * grain.side;
    for (let x = 0; x < width; x++) {
      const t = own[x] ?? 0;
      second[x] = ease(0.22, 0.78, t);
      own[x] = 0.2 + clamp(t, -0.2, 1) * 0.62 + (grain.values[g + (x & (grain.side - 1))] ?? 0) * 0.012;
    }
  };
};

/** A great round of light coming up from a corner, in coarse grain, as on fast film. */
const grainy: Painter = (s) => {
  const { width, height, k } = s;
  const right = turned(s.seed);
  const cx = (right ? 0.86 + s.next() * 0.1 : 0.04 + s.next() * 0.1) * width;
  const r = (980 + s.next() * 160) * k;
  const cy = (0.6 + s.next() * 0.06) * height + r;
  const [glow, warm] = [0, 1].map(
    (n) =>
      new Field(width, height, Math.max(2, Math.round(5 * k)), (x, y) => {
        const d = (far(x - cx, y - cy) - r) / k;
        // Brightest along its rim; into the round it falls off slowly, outside it like air.
        const along = Math.exp(-(((x - cx) / (820 * k)) ** 2));
        const rim = d < 0 ? Math.exp(d / 170) : Math.exp(-d / 62);
        return n ? along * rim * 1.05 : 0.17 + along * rim * 0.62 - (d < 0 ? 0.07 * ease(0, -420, d) : 0);
      }),
  ) as [Field, Field];
  const day = daylight(s);
  const c = new Float32Array(width);
  const grain = grainOf(s.seed, k * 1.9);
  return (y, own, second) => {
    glow.row(y, own);
    warm.row(y, second);
    day.row(y, c);
    const g = (y & (grain.side - 1)) * grain.side;
    for (let i = 0; i < width; i++) {
      const speck = grain.values[g + (i & (grain.side - 1))] ?? 0;
      const t = (own[i] ?? 0) + (c[i] ?? 0) * 0.16;
      own[i] = t + speck * (0.025 + t * 0.11);
      second[i] = (second[i] ?? 0) + speck * 0.16 * (second[i] ?? 0);
    }
  };
};

/** Still water: two dozen small waves and the rings of a few drops, and the light of the sky lying on them. */
const water: Painter = (s) => {
  const { width, height, k } = s;
  const waves = Array.from({ length: 18 }, (_, i) => {
    const long = 74 * 1.16 ** i + s.next() * 30;
    const turn = 1.25 + (s.next() - 0.5) * 1.7;
    const f = 6.283 / long;
    return {
      x: Math.cos(turn) * f,
      y: Math.sin(turn) * f,
      at: s.next() * 6.283,
      tall: long * 0.0088 * (long / 700) ** 0.32,
    };
  });
  const flip = turned(s.seed);
  const drops = [
    { x: flip ? 0.2 : 0.8, y: 0.74 + s.next() * 0.1, reach: 620, tall: 5.2, long: 52 },
    { x: flip ? 0.88 : 0.12, y: 0.16 + s.next() * 0.1, reach: 420, tall: 3.6, long: 42 },
    { x: flip ? 0.66 : 0.36, y: 1.02, reach: 330, tall: 2.6, long: 34 },
  ].map((d) => ({ ...d, x: (d.x * width) / k, y: (d.y * height) / k }));
  const cell = Math.max(1, Math.round(1.7 * k));
  const wide = width / k;
  const tall = height / k;
  const mark = new Field(width, height, cell);
  const glint = new Field(width, height, cell);
  for (let j = 0, i = 0; j < mark.rows; j++) {
    if ((j & 31) === 0) s.tell(j / mark.rows);
    rest();
    const y = mark.down(j) / k;
    for (let c = 0; c < mark.columns; c++, i++) {
      const x = mark.across(c) / k;
      let gx = 0;
      let gy = 0;
      for (const w of waves) {
        const slope = Math.cos(w.x * x + w.y * y + w.at) * w.tall;
        gx += slope * w.x;
        gy += slope * w.y;
      }
      for (const d of drops) {
        const dx = x - d.x;
        const dy = (y - d.y) * 1.55;
        const away = Math.sqrt(dx * dx + dy * dy);
        if (away > d.reach) continue;
        const fade = (1 - away / d.reach) ** 2 * ease(0, 26, away);
        const slope = (Math.cos((away / d.long) * 6.283) * d.tall * fade * 6.283) / d.long;
        gx += (slope * dx) / (away + 1);
        gy += (slope * dy) / (away + 1);
      }
      // What the water shows here: the sky a little further on, as far as its slope turns the eye.
      const u = x / wide + gx * 0.3;
      const v = y / tall + gy * 0.5;
      const a = v - 0.06 - (u - 0.5) * (flip ? 0.34 : -0.34);
      const b = v - 1.02 + (u - 0.5) * (flip ? 0.4 : -0.4);
      const sky = Math.exp(-a * a * 14) * 0.44 + Math.exp(-b * b * 11) * 0.4;
      mark.values[i] = 0.15 + sky + (gy - gx * 0.4) * 0.16;
      const face = gx * 0.55 - gy * 0.83;
      glint.values[i] = ease(0.2, 0.46, face) * (0.1 + sky);
    }
  }
  const g = new Float32Array(width);
  return (y, own, second) => {
    mark.row(y, own);
    glint.row(y, g);
    for (let x = 0; x < width; x++) {
      own[x] = (own[x] ?? 0) + (g[x] ?? 0) * 0.5;
      second[x] = (g[x] ?? 0) * 0.9;
    }
  };
};

/** Folds of silk, one over another: each edge catches the light, and its colour turns with the fold. */
const silk: Painter = (s) => {
  const { width, height, k } = s;
  const lean = (turned(s.seed) ? -1 : 1) * (0.26 + s.next() * 0.16);
  const folds = Array.from({ length: 8 }, (_, i) => {
    const at = -0.42 + i * 0.235 + (s.next() - 0.5) * 0.06;
    const [f1, f2, p1, p2, turn] = [
      0.55 + s.next() * 0.5,
      1.3 + s.next() * 0.8,
      s.next() * 6,
      s.next() * 6,
      s.next(),
    ];
    const edge = new Float32Array(width);
    const flat = new Float32Array(width);
    let was = 0;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const here =
        (at +
          lean * (u - 0.5) * 1.5 +
          0.12 * Math.sin(u * 6.283 * f1 + p1) +
          0.035 * Math.sin(u * 6.283 * f2 + p2)) *
        height;
      edge[x] = here;
      flat[x] = x === 0 ? 1 : 1 / far(1, here - was);
      was = here;
    }
    flat[0] = flat[1] ?? 0;
    return { edge, flat, turn };
  });
  // How the light falls away from a fold's edge, by the distance from it in units: worked out once.
  const reach = 900;
  const lip = Float32Array.from(
    { length: reach },
    (_, d) => 0.34 * Math.exp(-d / 5) + 0.24 * Math.exp(-d / 46) + 0.2 * Math.exp(-d / 210),
  );
  const under = Float32Array.from(
    { length: reach },
    (_, d) => 1 - 0.5 * Math.exp(-d / 34) - 0.16 * Math.exp(-d / 120),
  );
  const day = daylight(s);
  const c = new Float32Array(width);
  const grain = grainOf(s.seed, k);
  return (y, own, second) => {
    day.row(y, c);
    const g = (y & (grain.side - 1)) * grain.side;
    for (let x = 0; x < width; x++) {
      own[x] = 0.2;
      second[x] = 0;
    }
    for (const { edge, flat, turn } of folds)
      for (let x = 0; x < width; x++) {
        const d = ((y + 0.5 - (edge[x] ?? 0)) * (flat[x] ?? 0)) / k;
        const cover = clamp(d * k + 0.5);
        if (cover < 1) {
          const shadow = under[Math.min(reach - 1, Math.max(0, -d) | 0)] ?? 0;
          own[x] = (own[x] ?? 0) * mix(shadow, 1, cover);
        }
        if (cover > 0) {
          const at = d < 0 ? 0 : d;
          const i = Math.min(reach - 2, at | 0);
          const fall = (lip[i] ?? 0) + ((lip[i + 1] ?? 0) - (lip[i] ?? 0)) * Math.min(1, at - i);
          const day1 = c[x] ?? 0;
          own[x] = mix(own[x] ?? 0, 0.13 + fall * (0.55 + day1 * 0.95), cover);
          const sheen = 0.5 + 0.5 * Math.sin(at * 0.011 + turn * 6.283 + (x / width) * 4.2);
          second[x] = mix(second[x] ?? 0, sheen * sheen * clamp(fall * 2.6), cover);
        }
      }
    for (let x = 0; x < width; x++)
      own[x] = (own[x] ?? 0) + (grain.values[g + (x & (grain.side - 1))] ?? 0) * 0.005;
  };
};

/** Fine even lines, and clear glass lying on them that swells them. */
const lens: Painter = (s) => {
  const { width, height, k } = s;
  const wide = width / k;
  const tall = height / k;
  const flip = turned(s.seed);
  const glass = [
    { x: 0.83, y: 0.72, r: 400, swell: 0.62 },
    { x: 0.1, y: 0.2, r: 235, swell: 0.55 },
    { x: 0.34, y: 1.0, r: 150, swell: 0.5 },
  ].map((g) => ({
    x: (flip ? 1 - g.x : g.x) * wide + (s.next() - 0.5) * 60,
    y: g.y * tall + (s.next() - 0.5) * 60,
    r: g.r * (0.92 + s.next() * 0.16),
    swell: g.swell,
  }));
  const turn = 0.5 + s.next() * 0.35;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn) * (flip ? -1 : 1);
  const pitch = 13;
  const day = daylight(s);
  const c = new Float32Array(width);
  /** How much of a pixel a line covers there: `size` units of the paper to a pixel. */
  const line = (x: number, y: number, size: number) => {
    const at = (x * cos + y * sin) / pitch;
    const off = Math.abs(at - Math.floor(at) - 0.5) * pitch;
    return clamp((1.5 - off) / size + 0.5);
  };
  return (py, own, second) => {
    day.row(py, c);
    const y = (py + 0.5) / k;
    for (let px = 0; px < width; px++) {
      const x = (px + 0.5) / k;
      const day1 = c[px] ?? 0;
      let tone = 0.17 + day1 * 0.2;
      let warm = 0;
      let mark = 0;
      let inside = false;
      for (const g of glass) {
        const dx = x - g.x;
        const dy = y - g.y;
        const away = Math.sqrt(dx * dx + dy * dy);
        const rim = away / g.r;
        if (rim < 1) {
          inside = true;
          const dome = Math.sqrt(1 - rim * rim);
          const pull = 1 - g.swell * dome;
          const size = 1 / k;
          const sharp = size * (1 + (g.swell * rim * rim) / Math.max(0.12, dome));
          mark = line(g.x + dx * pull, g.y + dy * pull, Math.min(4, sharp));
          // Red light bends less than blue: the lines part a little at the rim.
          const apart = pull * (1 + 0.012 * rim);
          warm = clamp(line(g.x + dx * apart, g.y + dy * apart, Math.min(4, sharp)) - mark) * 0.9;
          const face = (-dx * 0.62 - dy * 0.78) / g.r;
          // The light it gathers, warm, on the side away from the lamp.
          const pool = ease(0.05, 0.95, -face) ** 1.5 * ease(1, 0.94, rim);
          warm = Math.max(warm, pool);
          tone += 0.03 + 0.05 * dome + 0.4 * pool + ease(0.55, 0.98, face) * 0.3 * ease(1, 0.93, rim);
          tone +=
            ease(0.86, 1, rim) * (0.05 + 0.13 * clamp(-face)) -
            ease(0.7, 0.97, rim) * 0.05 * clamp(face + 0.4);
          break;
        }
        // The soft shadow it throws, down and to the right.
        const sx = dx - g.r * 0.08;
        const sy = dy - g.r * 0.12;
        const shadow = ease(1.22, 0.92, Math.sqrt(sx * sx + sy * sy) / g.r);
        // And what it throws through that shadow: a bright spot close by its foot.
        const thrown = ease(0.42, 0, far(dx - g.r * 0.72, dy - g.r * 0.9) / g.r);
        warm = Math.max(warm, thrown);
        tone += 0.24 * thrown;
        tone *= 1 - 0.34 * shadow;
      }
      if (!inside) mark = line(x, y, 1 / k);
      own[px] = tone + mark * (0.085 + day1 * 0.11 + (inside ? 0.09 : 0)) * s.ink;
      second[px] = warm;
    }
  };
};

export const light = { fluted, thermal, grainy, water, silk, lens };
