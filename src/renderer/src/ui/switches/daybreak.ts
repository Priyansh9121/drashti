import {
  blend,
  clamp,
  cloud,
  css,
  disc,
  down,
  framed,
  glide,
  glow,
  hex,
  knob,
  mix,
  part,
  pixels,
  round,
  speck,
  type Drawing,
  type Face,
  type Rgb,
} from './kit';

/*
 * Daybreak: off, the moon stands at the left of a snow mountain, and the stars are out. On, it goes down behind the hills,
 * the sun comes up from behind them at the right, and the snow turns to gold. The two never meet: each has its own side.
 */

const GOLD: Rgb = [255, 186, 60];
/** The mountain's ridge from the left hill to the right one, across (of its width) and up (of its height). */
const RIDGE = [
  [0, 0.18],
  [0.12, 0.2],
  [0.27, 0.34],
  [0.33, 0.32],
  [0.42, 0.58],
  [0.455, 0.55],
  [0.5, 0.76],
  [0.535, 0.64],
  [0.57, 0.62],
  [0.66, 0.36],
  [0.72, 0.37],
  [0.86, 0.2],
  [1, 0.17],
] as const;
/** Where its snow ends, the same way: its teeth hang down the gullies. */
const SNOW = [
  [0.57, 0.62],
  [0.6, 0.46],
  [0.565, 0.5],
  [0.545, 0.38],
  [0.515, 0.5],
  [0.49, 0.4],
  [0.465, 0.48],
  [0.44, 0.42],
  [0.42, 0.58],
] as const;

function trace({ g, w, h }: Face, points: readonly (readonly [number, number])[]): void {
  for (const [x, up] of points) g.lineTo(x * w, h * (1 - up));
}

/** The mountain with its snow, light on the side the sun comes up on. */
function mountain(f: Face, day: number): void {
  const { g, w, h } = f;
  g.beginPath();
  g.moveTo(0, h);
  trace(f, RIDGE);
  g.lineTo(w, h);
  g.closePath();
  g.fillStyle = down(g, h * 0.24, h, [
    [0, css(blend(hex('#1c2547'), hex('#5a7dbd'), day))],
    [1, css(blend(hex('#0b1024'), hex('#a9bfe6'), day))],
  ]);
  g.fill();
  const peak = 6;
  // The snow in shade, then its lit half, to the right of the summit.
  g.beginPath();
  trace(f, [...RIDGE.slice(4, 9), ...SNOW]);
  g.closePath();
  g.fillStyle = css(blend(hex('#56658f'), hex('#d5e0f6'), day));
  g.fill();
  g.beginPath();
  trace(f, [...RIDGE.slice(peak, 9), ...SNOW.slice(0, 5)]);
  g.closePath();
  g.fillStyle = css(blend(hex('#7383ad'), hex('#ffd98f'), day));
  g.fill();
  // The rock's lit side under it.
  g.beginPath();
  trace(f, [...SNOW.slice(0, 5), [0.54, 0.12], [0.8, 0.12], [0.72, 0.37], [0.66, 0.36]]);
  g.closePath();
  const rock = blend(hex('#26315a'), hex('#eab583'), day);
  g.fillStyle = down(g, h * 0.45, h * 0.86, [
    [0, css(rock, 0.7)],
    [1, css(rock, 0)],
  ]);
  g.fill();
}

/** The near hills, over the foot of all: what the moon goes down behind, and the sun comes up from. */
function hills({ g, w, h, large }: Face, day: number): void {
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= w; x += w / 44) {
    const at = x / w;
    g.lineTo(x, h * ((large ? 0.86 : 0.88) - 0.045 * Math.sin(at * 9.4 + 0.5) - 0.02 * Math.sin(at * 23)));
  }
  g.lineTo(w, h);
  g.closePath();
  g.fillStyle = down(g, h * 0.8, h, [
    [0, css(blend(hex('#0b1026'), hex('#3a5f9f'), day))],
    [1, css(blend(hex('#05070f'), hex('#22406f'), day))],
  ]);
  g.fill();
}

const daybreak: Drawing = {
  ms: { small: 560, large: 900 },
  room: [hex('#0a0d18'), hex('#45598f')],
  around(f) {
    const at = knob(f, 1, 1);
    glow(f.g, at.x, at.y, f.h * 1.6, GOLD, 0.42 * part(f.p, 0.3, 1));
  },
  paint(f) {
    const { g, w, h, p, large } = f;
    const size = large ? 0.8 : 0.9;
    const [left, right] = [knob(f, 0, large ? 2 : 0.8), knob(f, 1, large ? 2 : 0.8)];
    const r = left.r * size;
    const high = h * (large ? 0.44 : 0.47);
    // Just out of sight behind the hills: as the one is gone the other shows.
    const under = h + r * 0.92;
    const moon = { x: left.x, y: mix(high, under, glide(part(p, 0, 0.58))) };
    const sun = { x: right.x, y: mix(under, high, glide(part(p, 0.24, 1))) };
    const day = glide(part(p, 0.16, 0.94));
    framed(f, ['#7b85a6', '#444c68', '#20253a'], () => {
      g.fillStyle = down(g, 0, h, [
        [0, css(blend(hex('#04050c'), hex('#2f63c9'), day))],
        [0.5, css(blend(hex('#0b1026'), hex('#8fb3f0'), day))],
        [0.86, css(blend(hex('#1a2244'), hex('#ffd9a0'), day))],
      ]);
      g.fillRect(0, 0, w, h);
      const stars = large ? 34 : 6;
      for (let i = 0; i < stars; i++) {
        disc(g, 5 + speck(i, 11) * (w - 10), 3 + speck(i, 13) * h * 0.6, 0.35 + speck(i, 17) * 0.45);
        g.fillStyle = css([255, 255, 255], (0.35 + 0.6 * speck(i, 19)) * (1 - part(day, 0, 0.55)));
        g.fill();
      }

      // The moon: silver, not bright, its light from above.
      if (moon.y < under) {
        glow(g, moon.x, moon.y, r * 2.1, [150, 176, 235], 0.34 * (1 - day));
        pixels(f, { x: moon.x - r - 1, y: moon.y - r - 1, w: 2 * r + 2, h: 2 * r + 2 }, (px, py, rgba) => {
          const [u, v] = [(px - moon.x) / r, (py - moon.y) / r];
          const far = Math.hypot(u, v);
          const cover = clamp((1 - far) * r * f.dpr + 0.5);
          if (cover <= 0) return;
          const nz = Math.sqrt(Math.max(0, 1 - far * far));
          let ground = 0.84 + 0.24 * cloud(u * 3.4 + 7, v * 3.4 + 2);
          let slope = 0;
          for (const [cx, cy, wide] of large ? CRATERS : CRATERS.slice(0, 4)) {
            const away = Math.hypot(u - cx, v - cy) / wide;
            if (away > 1.25) continue;
            slope += (Math.exp(-(((away - 0.95) / 0.17) ** 2)) * ((u - cx) * 0.6 + (v - cy) * 0.8)) / wide;
            if (away < 0.95) ground *= 0.82;
          }
          const shine = ground * (0.12 + 0.56 * clamp(0.72 * nz - 0.28 * u - 0.42 * v + slope * 0.34));
          rgba[0] = 255 * shine * 0.92;
          rgba[1] = 255 * shine * 0.98;
          rgba[2] = 255 * shine * 1.16;
          rgba[3] = 255 * cover;
        });
      }

      // The sun, with its rays, and its light over the sky before it is up.
      const near = part(p, 0.2, 0.9);
      glow(g, sun.x, Math.min(sun.y, h), r * 3.1, GOLD, 0.8 * near);
      if (sun.y < under) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.translate(sun.x, sun.y);
        const rays = large ? 26 : 0;
        g.fillStyle = round(g, 0, 0, r * 0.9, r * 2.5, [
          [0, css([255, 206, 110], 0.34 * near)],
          [0.45, css([255, 186, 84], 0.13 * near)],
          [1, css([255, 180, 70], 0)],
        ]);
        for (let i = 0; i < rays; i++) {
          const at = (i / rays) * Math.PI * 2 + p * 0.5;
          const long = r * (1.9 + 0.9 * speck(i, 23));
          const wide = 0.07 + 0.06 * speck(i, 29);
          g.beginPath();
          g.moveTo(Math.cos(at - wide) * r * 0.9, Math.sin(at - wide) * r * 0.9);
          g.lineTo(Math.cos(at) * long, Math.sin(at) * long);
          g.lineTo(Math.cos(at + wide) * r * 0.9, Math.sin(at + wide) * r * 0.9);
          g.fill();
        }
        g.restore();
        disc(g, sun.x, sun.y, r);
        g.fillStyle = round(g, sun.x, sun.y, 0, r * 1.03, [
          [0, '#fffbe6'],
          [0.5, '#ffe37a'],
          [0.85, '#ffb52e'],
          [1, '#ff9a1a'],
        ]);
        g.fill();
      }
      if (large) mountain(f, day);
      hills(f, day);
    });
  },
};
/** Where the moon's craters are and how large, its own half width being 1. */
const CRATERS = [
  [-0.36, -0.4, 0.27],
  [0.3, -0.12, 0.2],
  [-0.3, 0.32, 0.18],
  [0.2, 0.5, 0.24],
  [0.42, -0.58, 0.13],
  [-0.68, 0.02, 0.12],
  [0.66, 0.24, 0.12],
] as const;

export default daybreak;
