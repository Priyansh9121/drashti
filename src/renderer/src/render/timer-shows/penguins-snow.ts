import { castOf, type Casting } from './cast';
import type { Box, ShowFrame } from './frame';
import {
  between,
  type Cell,
  chance,
  clear,
  digitWidth,
  glow,
  labelled,
  light,
  mix,
  picture,
  put,
  fontOf,
  smooth,
  unit,
} from './kit';
import { ART, type Ctx } from './penguins-bird';
import { LINE, MOMENTS, RIM, WATER, WATER_UNIT } from './penguins-sheet';

/*
 * The place of the penguins (alpha.31): the night with its moon, the hill and its slide (rendered once, in Blender), the
 * pool with its splashes, and numbers that the snow has settled on.
 */

/** From the hill's own picture (1920 x 1080) to the canvas; `k` is how large a bird's pixel is. */
export interface Place {
  x: (v: number) => number;
  y: (v: number) => number;
  k: number;
  /** Where the time stands, usual and alone in the last ten seconds, in the hill's own pixels but as the canvas has them. */
  time: Box;
  great: Box;
  /** Where a label's lines end, 0 without one: no number reaches above it. */
  lid: number;
  tall: boolean;
}

export function placeOf(f: ShowFrame): Place {
  const { w, h, numbers: n } = f;
  const lid = labelled(f) ? 0.26 * h : 0;
  // The digits' height where they stand on `foot`: under a label, with their snow and their fall, clear of it.
  const under = (foot: number, tall: number): number => Math.min(tall, (foot - lid) / 1.2);
  if (w > h * 0.8) {
    const [kx, ky] = [w / 1920, h / 1080];
    const foot = 0.752 * h;
    // The 0:00 that stays is higher: the row in the pool wants its room, and a beam below may want its own.
    const rest = f.past === null ? foot : 0.655 * h;
    return {
      x: (v) => v * kx,
      y: (v) => v * ky,
      k: Math.min(ky, kx * 1.12),
      // Digits are eight tenths of their place.
      time: box(0.372 * w, 0.958 * w, rest - under(rest, Math.min(n.h, 0.47 * h) * 0.8), rest),
      great: box(0.4 * w, 0.71 * w, foot - under(foot, 0.552 * h), foot),
      lid,
      tall: false,
    };
  }
  // A tall picture: the hill along its foot, the time over it.
  const kx = w / 1920;
  const ky = Math.min(kx * 1.35, h / 1500);
  const top = 0.94 * h - 1080 * ky;
  const [foot, low] = [top + 220 * ky, top + 290 * ky];
  return {
    x: (v) => v * kx,
    y: (v) => top + v * ky,
    k: Math.min(ky, kx * 1.3),
    time: box(n.x, n.x + n.w, foot - under(foot, Math.min(n.h, 0.42 * w) * 0.95 - 50 * ky), foot),
    great: box(n.x, n.x + n.w, low - under(low, 0.44 * w), low),
    lid,
    tall: true,
  };
}
/** The box for `cells` whose digits, drawn, reach from `top` to `foot`. */
const box = (x: number, to: number, top: number, foot: number): Box => ({
  x,
  w: to - x,
  y: top - (foot - top) * 0.125,
  h: (foot - top) * 1.25,
});

/** A place on the slide, 0 its top, 1 its lip: and the way it goes there. */
export function slideAt(s: number): { x: number; y: number; dx: number; dy: number } {
  const at = unit(s) * (LINE.length - 1.001);
  const i = Math.floor(at);
  const a = LINE[i] ?? [0, 0];
  const b = LINE[i + 1] ?? a;
  const z = LINE[Math.max(0, i - 1)] ?? a;
  const y = LINE[Math.min(LINE.length - 1, i + 2)] ?? b;
  const [dx, dy] = [y[0] - z[0], y[1] - z[1]];
  const long = Math.hypot(dx, dy) || 1;
  return { x: mix(a[0], b[0], at - i), y: mix(a[1], b[1], at - i), dx: dx / long, dy: dy / long };
}

const NIGHT = ['#040a22', '#0a1b52', '#1c469f', '#5f95e6'] as const;
/** The night, drawn small: it is soft everywhere but at its moon and its stars. */
const night = (tall: boolean, long: number): HTMLCanvasElement =>
  picture(`penguins night ${String(long)}`, 960, long, (ctx, w, h) => {
    const low = tall ? 0.79 : 0.72;
    const g = ctx.createLinearGradient(0, 0, 0, h * low);
    NIGHT.forEach((ink, i) => {
      g.addColorStop([0, 0.4, 0.78, 1][i] ?? 1, ink);
    });
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const [mx, my, r] = [w * 0.185, h * (tall ? 0.44 : 0.265), w * (tall ? 0.12 : 0.082)];
    ctx.globalCompositeOperation = 'lighter';
    for (const [far, a] of [
      [7, 0.42],
      [3, 0.5],
    ] as const) {
      ctx.globalAlpha = a;
      ctx.drawImage(light('#7fb0ff'), mx - far * r, my - far * r, 2 * far * r, 2 * far * r);
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 90; i++) {
      const [x, y] = [chance(i, 1) * w, chance(i, 2) ** 1.4 * h * low * 0.8];
      if (Math.hypot(x - mx, y - my) < r * 1.25) continue;
      ctx.globalAlpha = 0.25 + 0.6 * chance(i, 3);
      ctx.fillStyle = '#e6eeff';
      ctx.beginPath();
      ctx.arc(x, y, 0.5 + 0.9 * chance(i, 4) ** 3, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    const moon = ctx.createRadialGradient(mx - r * 0.35, my - r * 0.4, r * 0.1, mx, my, r);
    moon.addColorStop(0, '#fdfcf4');
    moon.addColorStop(0.7, '#dfe8fb');
    moon.addColorStop(1, '#b4c8f0');
    ctx.fillStyle = moon;
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(140, 165, 215, 0.35)';
    for (const [x, y, s] of [
      [0.3, -0.25, 0.17],
      [-0.35, 0.2, 0.23],
      [0.18, 0.42, 0.13],
      [-0.1, -0.5, 0.1],
      [0.55, 0.15, 0.1],
    ] as const) {
      ctx.beginPath();
      ctx.arc(mx + x * r, my + y * r, s * r, 0, 7);
      ctx.fill();
    }
    // Far mountains, each range nearer and darker, the moon on their left sides and snow on their heads.
    for (const [n, dark, lit, many, high] of [
      [0, '#3d70c4', '#6c9ce4', 9, 0.2],
      [1, '#1f479a', '#3e70c6', 8, 0.13],
    ] as const) {
      for (let i = 0; i < many; i++) {
        const x = ((i + 0.2 + 0.6 * chance(i, 7 + n)) / many) * w;
        const up = h * high * (0.5 + 0.5 * chance(i, 17 + n));
        const half = up * (1.15 + 0.5 * chance(i, 27 + n));
        const [top, base, lean] = [h * low - up, h * low + 2, half * 0.16];
        ctx.fillStyle = lit;
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x - half, base);
        ctx.lineTo(x + half, base);
        ctx.fill();
        // The side that is turned away, its ridge not quite straight.
        ctx.fillStyle = dark;
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x + lean * 0.5, top + up * 0.33);
        ctx.lineTo(x - lean * 0.2, top + up * 0.6);
        ctx.lineTo(x + lean, base);
        ctx.lineTo(x + half, base);
        ctx.fill();
        const head = 0.26 + 0.12 * chance(i, 37 + n);
        ctx.fillStyle = n === 0 ? '#c4d9fb' : '#9dbff2';
        ctx.beginPath();
        ctx.moveTo(x, top - 1);
        for (let k = 0; k <= 6; k++)
          ctx.lineTo(x + half * head * (1 - k / 3), top + up * head * (k % 2 ? 1.2 : 0.86));
        ctx.fill();
      }
    }
    // A pale breath of snow over their feet.
    const mist = ctx.createLinearGradient(0, h * (low - 0.14), 0, h * low);
    mist.addColorStop(0, 'rgba(150, 190, 245, 0)');
    mist.addColorStop(1, 'rgba(150, 190, 245, 0.5)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, h * (low - 0.14), w, h * 0.14 + 1);
    // Nothing at its foot and towards its top corners: never a box.
    ctx.globalCompositeOperation = 'destination-out';
    const foot = ctx.createLinearGradient(0, h * low, 0, h * (low + 0.07));
    foot.addColorStop(0, 'rgba(0, 0, 0, 0)');
    foot.addColorStop(1, 'rgba(0, 0, 0, 1)');
    ctx.fillStyle = foot;
    ctx.fillRect(0, h * low, w, h);
  });

/** The hill as large as it is drawn, and by itself what stands in front of one who slides. */
const hill = (w: number, h: number): HTMLCanvasElement =>
  picture(`penguins hill ${String(w)} ${String(h)} ${String(ART.hill.width)}`, w, h, (ctx) => {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(ART.hill, 0, 0, w, h);
  });
/** The hill's picture begins this far down (of 1080), and ends here. */
const HILL = { top: 400, foot: 1060 } as const;
/** The near rim of the slide, from one place of its line to another: the upper run, the lower, the lower with its lip. */
const RIMS = { upper: [16, 30], lower: [34, 58] } as const;
const brink = (w: number, h: number, run: keyof typeof RIMS): HTMLCanvasElement =>
  picture(`penguins brink ${String(w)} ${String(h)} ${run} ${String(ART.hill.width)}`, w, h, (ctx) => {
    ctx.beginPath();
    const at = (p: readonly [number, number] | undefined, down: number): void => {
      if (p) ctx.lineTo((p[0] / 1920) * w, ((p[1] + down - HILL.top) / (HILL.foot - HILL.top)) * h);
    };
    const [from, to] = RIMS[run];
    for (let i = from; i <= to; i++) at(RIM[i], 0);
    for (let i = to; i >= from; i--) at(RIM[i], 62);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(hill(w, h), 0, 0);
  });

const hillBox = (p: Place, w: number): [number, number, number, number] => [
  0,
  Math.round(p.y(HILL.top)),
  Math.round(w),
  Math.round(p.y(HILL.foot) - p.y(HILL.top)),
];
export function drawNight(ctx: Ctx, f: ShowFrame, p: Place): void {
  const { w, h, t } = f;
  ctx.globalAlpha = 1;
  ctx.drawImage(night(p.tall, Math.round((960 * h) / w)), 0, 0, w, h);
  // Snow, far off and slow.
  flakes(ctx, f, 46, 0.6, 91, t);
}
export function drawHill(ctx: Ctx, f: ShowFrame, p: Place): void {
  const [x, y, w, h] = hillBox(p, f.w);
  ctx.drawImage(hill(w, h), x, y);
}
export function drawBrink(ctx: Ctx, f: ShowFrame, p: Place, run: keyof typeof RIMS): void {
  const [x, y, w, h] = hillBox(p, f.w);
  ctx.drawImage(brink(w, h, run), x, y);
}

const flake = (): HTMLCanvasElement =>
  picture('penguins flake', 32, 32, (ctx) => {
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.45, 'rgba(236, 244, 255, 0.75)');
    g.addColorStop(1, 'rgba(210, 228, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
  });
/** Falling snow: `many` flakes, `size` times as large. */
export function flakes(ctx: Ctx, f: ShowFrame, many: number, size: number, salt: number, t: number): void {
  const { w, h } = f;
  const pic = flake();
  for (let i = 0; i < many; i++) {
    const r = h * (0.0022 + 0.0046 * chance(i, salt) ** 2) * size;
    const fall = (t / (15_000 - 7000 * chance(i, salt + 1))) * (0.6 + size * 0.5) + chance(i, salt + 2);
    const y = (fall % 1) * 1.04 - 0.02;
    const x = chance(i + 97 * Math.floor(fall), salt + 3) + 0.018 * Math.sin(t / 1700 + i);
    ctx.globalAlpha = 0.75 * unit(y * 9) * unit((1 - y) * 6) * unit(x * 14) * unit((1 - x) * 14);
    ctx.drawImage(pic, x * w - r, y * h - r, 2 * r, 2 * r);
  }
  ctx.globalAlpha = 1;
}

/** Where the water begins, as the hill's own numbers have it: along the ice in front, and far back at the right. */
const near = (x: number): number => {
  const X = x / 100;
  const Y =
    -0.94 - 0.1 * Math.sin(X * 1.3) - 0.07 * Math.sin(X * 3.1 + 1) - 0.6 * (1 - smooth(between(X, 3.4, 4.8)));
  return 914 - 40.7 * Y;
};
const far = (x: number): number => 914 - 40.7 * (2.3 + 0.25 * Math.sin(x * 0.017));
const SIDE = 1424;
/** The pool's foot, where one who bobs in it stands out of the water. */
export function drawWater(ctx: Ctx, f: ShowFrame, p: Place): void {
  const { w, h, t } = f;
  const shape = (down: number, close: boolean): void => {
    ctx.beginPath();
    for (let x = -20; x <= SIDE; x += 34) ctx.lineTo(p.x(x), p.y(near(x) + down));
    ctx.lineTo(p.x(SIDE), p.y(near(SIDE) + down));
    ctx.lineTo(p.x(SIDE + 10), p.y(far(SIDE + 10) + down + 4));
    for (let x = SIDE + 20; x <= 1950; x += 34) ctx.lineTo(p.x(x), p.y(far(x) + down));
    if (!close) return;
    ctx.lineTo(w + 9, h + 9);
    ctx.lineTo(-9, h + 9);
    ctx.closePath();
  };
  const ink = ctx.createLinearGradient(0, p.y(800), 0, h);
  ink.addColorStop(0, '#5fa4f5');
  ink.addColorStop(0.22, '#2c6fe0');
  ink.addColorStop(0.55, '#123f9f');
  ink.addColorStop(1, '#081d5c');
  ctx.fillStyle = ink;
  shape(0, true);
  ctx.fill();
  ctx.lineWidth = 3.4 * p.k;
  ctx.strokeStyle = 'rgba(222, 238, 255, 0.85)';
  shape(1.5 + 1.2 * Math.sin(t / 900), false);
  ctx.stroke();
  ctx.lineWidth = 1.8 * p.k;
  ctx.strokeStyle = 'rgba(190, 220, 255, 0.45)';
  shape(10 + 3 * Math.sin(t / 900 + 1.4), false);
  ctx.stroke();
  // Light on the water: broad and slow, then the moon line by line.
  const pic = streaks();
  const lay = (x: number, y: number, wide: number, high: number, by: number, a: number): void => {
    ctx.globalAlpha = a;
    const off = (((by % 1) + 1) % 1) * pic.width;
    const part = pic.width - off;
    const share = part / pic.width;
    ctx.drawImage(
      pic,
      off,
      0,
      part,
      pic.height,
      p.x(x),
      p.y(y),
      p.x(wide * share) - p.x(0),
      p.y(high) - p.y(0),
    );
    if (off > 1)
      ctx.drawImage(
        pic,
        0,
        0,
        off,
        pic.height,
        p.x(x + wide * share),
        p.y(y),
        p.x(wide * (1 - share)) - p.x(0),
        p.y(high) - p.y(0),
      );
  };
  lay(0, 984, 1920, p.tall ? 210 : 100, t / 61_000, 0.75);
  lay(0, 996, 1920, p.tall ? 250 : 110, -t / 83_000, 0.55);
  lay(SIDE + 11, 836, 1920 - SIDE - 11, 172, t / 47_000, 0.6);
  ctx.fillStyle = '#d8e9ff';
  ctx.beginPath();
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 70; i++) {
    const x = chance(i, 31) * 1920 + 14 * Math.sin(t / 2100 + i);
    const top = x > SIDE + 20 ? far(x) : near(x);
    const y = mix(top + 16, 1080, chance(i, 32) ** 1.2);
    const long =
      (8 + 40 * chance(i, 33) ** 2) * unit(0.5 + 0.5 * Math.sin(t / (620 + 500 * chance(i, 34)) + i));
    if (long < 3) continue;
    ctx.ellipse(p.x(x), p.y(y), long * p.k, (0.9 + 1.5 * chance(i, 35)) * p.k, 0, 0, 7);
    ctx.closePath();
  }
  ctx.fill();
  ctx.globalAlpha = 1;
}
/** Soft streaks of light and dark, that join themselves at their sides; nothing at their head and foot. */
const streaks = (): HTMLCanvasElement =>
  picture('penguins water', 960, 96, (ctx, w, h) => {
    for (let i = 0; i < 120; i++) {
      const [x, y] = [chance(i, 41) * w, h * (0.08 + 0.84 * chance(i, 42))];
      const [long, thin] = [
        w * (0.02 + 0.07 * chance(i, 43)),
        h * (0.012 + 0.03 * chance(i, 44)) * (0.5 + y / h),
      ];
      ctx.fillStyle = i % 3 === 0 ? 'rgba(4, 18, 74, 0.5)' : 'rgba(120, 178, 255, 0.42)';
      for (const by of [0, -w, w]) {
        ctx.beginPath();
        ctx.ellipse(x + by, y, long, thin, 0, 0, 7);
        ctx.fill();
      }
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    for (const [at, a] of [
      [0, 0],
      [0.25, 1],
      [0.6, 1],
      [1, 0],
    ] as const)
      g.addColorStop(at, `rgba(0, 0, 0, ${String(a)})`);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

/** Lamps in the snow along the slide: `lit` of them are on; each flares as `passes` goes by (0 to 1 on the slide). */
const LAMPS = [
  [655, 560],
  [520, 580],
  [385, 604],
  [420, 802],
  [560, 812],
  [700, 818],
  [850, 822],
  [1000, 822],
  [1150, 816],
  [1290, 796],
] as const;
export function lamps(ctx: Ctx, p: Place, lit: number, t: number, near: readonly number[]): void {
  LAMPS.forEach(([x, y], i) => {
    const on = unit(lit - i);
    const flare = near.reduce((most, at) => Math.max(most, 1 - Math.abs(at - x) / 170), 0) * on;
    const [px, py] = [p.x(x), p.y(y)];
    if (on > 0) {
      ctx.globalCompositeOperation = 'lighter';
      glow(
        ctx,
        '#ffb22e',
        px,
        py - 3 * p.k,
        (44 + 5 * Math.sin(t / 700 + i * 2) + 34 * flare) * p.k,
        on * (0.8 + 0.2 * flare),
      );
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.fillStyle = on > 0.5 ? '#ffe9ad' : '#b98a3c';
    ctx.beginPath();
    ctx.arc(px, py, 7.5 * p.k, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fill();
  });
}

/** One drop of water, 48 px across, lit from the upper left. */
const drop = (): HTMLCanvasElement =>
  picture('penguins drop', 48, 48, (ctx) => {
    const g = ctx.createRadialGradient(18, 15, 1, 24, 24, 23);
    ['#ffffff', '#dcebff', '#8fc0fd', 'rgba(74, 138, 238, 0.95)'].forEach((ink, i) => {
      g.addColorStop([0, 0.4, 0.82, 1][i] ?? 1, ink);
    });
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(24, 24, 22.5, 0, 7);
    ctx.fill();
  });
/** Rings that run out over the water from where something went in. */
export function rings(ctx: Ctx, p: Place, x: number, y: number, age: number, size: number): void {
  for (const late of [0, 170, 340]) {
    const q = (age - late) / 1300;
    if (q <= 0 || q >= 1) continue;
    const r = size * (0.25 + 1.05 * (1 - (1 - q) ** 2));
    ctx.globalAlpha = 0.75 * (1 - q) ** 1.4;
    ctx.strokeStyle = '#e3f0ff';
    ctx.lineWidth = 4 * p.k * (1 - 0.6 * q);
    ctx.beginPath();
    ctx.ellipse(p.x(x), p.y(y), r * p.k, r * 0.26 * p.k, 0, 0, 7);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/**
 * A splash `age` ms old, `size` px high (the hill's own): a crown of water, its drops, and `front` what falls before the
 * one who went in. Nothing of it flies further left than the pool: the numbers stand there.
 */
export function splash(
  ctx: Ctx,
  p: Place,
  x: number,
  y: number,
  age: number,
  size: number,
  front: boolean,
  salt: number,
): void {
  const life = 640 + size * 0.7;
  const u = age / life;
  if (u <= 0 || u >= 1.25) return;
  const [cx, cy, k] = [p.x(x), p.y(y), p.k];
  // Between two moments of it both are laid down, each stretched to where the water is just then.
  const q = Math.min(u, 0.98);
  const last = MOMENTS.length - 1;
  const after = MOMENTS.findIndex((at) => at > q);
  const i = after < 0 ? last : Math.max(0, after - 1);
  const s = after <= 0 ? 0 : between(q, MOMENTS[i] ?? 0, MOMENTS[after] ?? 1);
  const crown = (n: number, a: number): void => {
    const part = WATER[`${front ? 'f' : 's'}${String(n)}`];
    const at = MOMENTS[n];
    if (!part || at === undefined || a <= 0) return;
    const [sx, sy, w, h, ox, oy] = part;
    const wide = ((size * k) / WATER_UNIT) * (spread(q) / spread(at)) * (salt % 20 < 10 ? 1 : -1);
    const high = ((size * k) / WATER_UNIT) * Math.max(0.06, (q * (1 - q)) / (at * (1 - at)));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(wide, high);
    ctx.globalAlpha = a;
    ctx.drawImage(ART.water, sx, sy, w, h, -ox, -oy, w, h);
    ctx.restore();
  };
  const fade = unit((1.02 - u) * 7);
  crown(i, fade * unit(2 - 2 * s));
  if (s > 0) crown(after, fade * unit(2 * s));
  // The spray it throws, long as it flies and round at its highest.
  const one = drop();
  const count = Math.round(8 + size * 0.05);
  for (let j = front ? 0 : 1; j < count; j += 2) {
    const v = 0.7 + 0.7 * chance(j, salt + 3);
    const on = u * (1.15 - 0.2 * chance(j, salt + 4));
    const high = 4 * on * (1 - on) * size * v - (on > 1 ? (on - 1) * size : 0);
    if (high < -10) continue;
    const out = (chance(j, salt + 5) * 2 - 1) * size * 0.7 * on ** 0.8;
    const r = Math.min(10, size * (0.009 + 0.02 * chance(j, salt + 6) ** 2) + 1.5) * (1.1 - 0.5 * on) * k;
    const long = 1 + 0.9 * Math.abs(1 - 2 * on);
    // At first it is still one with the crown.
    ctx.globalAlpha = unit((1.2 - on) * 4) * unit((on - 0.07) * 9);
    ctx.drawImage(one, cx + Math.max(-240, out) * k - r, cy - high * k - r * long, 2 * r, 2 * r * long);
  }
  ctx.globalAlpha = 1;
}
/** How wide the crown is at a moment of its flight. */
const spread = (q: number): number => 0.45 + 1.25 * q;

/** Loose snow thrown up `age` ms ago. */
export function powder(
  ctx: Ctx,
  p: Place,
  x: number,
  y: number,
  age: number,
  size: number,
  salt: number,
): void {
  const q = age / 620;
  if (q <= 0 || q >= 1) return;
  const pic = flake();
  for (let i = 0; i < 16; i++) {
    const side = chance(i, salt) * 2 - 1;
    const r = size * (0.05 + 0.1 * chance(i, salt + 1)) * (1 + q);
    const px = x + side * size * (0.3 + 0.9 * Math.sqrt(q));
    const py = y - size * (0.2 + 0.8 * chance(i, salt + 2)) * 3.4 * q * (1 - q) * 0.9 + size * 0.08 * q;
    ctx.globalAlpha = 0.95 * (1 - q) ** 1.1;
    ctx.drawImage(pic, p.x(px) - r * p.k, p.y(py) - r * p.k, 2 * r * p.k, 2 * r * p.k);
  }
  ctx.globalAlpha = 1;
}

/** Room round a number's picture for its dark and its snow, a share of its height: `castOf` has as much. */
const ROOM = 0.24;
/** A number cast in metal with snow on all of it that faces up. */
export function snowed(ctx: Ctx, f: ShowFrame, cell: Cell, ch: string, cast: Casting): HTMLCanvasElement {
  const h = Math.round(cell.h);
  const room = Math.round(ROOM * h);
  const [w, tall] = [Math.round(cell.w) + 2 * room, h + 2 * room];
  const key = ['penguins number', ch, h, w, f.font, digitWidth(ctx, f), cast.metal[1], cast.sides[0]].join(
    '|',
  );
  return picture(key, w, tall, (on) => {
    on.drawImage(castOf(f, ch, cell, cast), 0, 0, w, tall, 0, 0, w, tall);
    const read = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!read) return;
    read.canvas.width = w;
    read.canvas.height = tall;
    read.font = fontOf(f, h);
    put(read, ch, { x: room, y: room, w: w - 2 * room, h });
    const data = read.getImageData(0, 0, w, tall).data;
    const solid = (x: number, y: number): boolean => (data[(y * w + x) * 4 + 3] ?? 0) > 120;
    // Every edge that faces up, as runs from left to right; a steep one holds none.
    interface Run {
      from: number;
      line: number[];
    }
    const runs: Run[] = [];
    let open: Run[] = [];
    for (let x = 0; x < w; x++) {
      const tops: number[] = [];
      let free = 0;
      for (let y = 0; y < tall; y++) {
        if (!solid(x, y)) free++;
        else {
          if (free > h * 0.09) tops.push(y);
          free = 0;
        }
      }
      const next: Run[] = [];
      for (const y of tops) {
        const run = open.find((r) => Math.abs((r.line.at(-1) ?? 0) - y) < Math.max(2.2, h * 0.012));
        if (run) {
          run.line.push(y);
          next.push(run);
        } else {
          const made = { from: x, line: [y] };
          runs.push(made);
          next.push(made);
        }
      }
      open = next;
    }
    on.lineJoin = 'round';
    for (const { from, line } of runs) {
      const n = line.length;
      if (n < h * 0.05) continue;
      const deep = h * 0.074 * Math.min(1, (n / h) * 3.6) ** 0.6;
      const at = (i: number): { x: number; top: number; foot: number } => {
        const p = i / (n - 1);
        const round = (1 - Math.abs(2 * p - 1) ** 3.2) ** 0.55;
        const y = line[i] ?? 0;
        const lumps =
          1 + 0.16 * Math.sin(i / (h * 0.045) + from) + 0.08 * Math.sin(i / (h * 0.02) + from * 3);
        const drips = 0.5 + 0.5 * Math.sin(i / (h * 0.035) + from * 0.7);
        return {
          x: from + i,
          top: y - deep * round * lumps,
          foot: y + h * 0.008 + deep * round * (0.18 + 0.42 * drips ** 2),
        };
      };
      const trace = (): void => {
        on.beginPath();
        for (let i = 0; i < n; i++) on.lineTo(at(i).x, at(i).top);
        for (let i = n - 1; i >= 0; i--) on.lineTo(at(i).x, at(i).foot);
        on.closePath();
      };
      const lowest = Math.max(...line);
      const highest = Math.min(...line) - deep;
      on.save();
      on.shadowColor = 'rgba(20, 12, 4, 0.55)';
      on.shadowBlur = h * 0.02;
      on.shadowOffsetY = h * 0.012;
      on.fillStyle = '#bcd4fb';
      trace();
      on.fill();
      on.restore();
      on.save();
      trace();
      on.clip();
      const ink = on.createLinearGradient(0, highest, 0, lowest + deep * 0.5);
      ink.addColorStop(0, '#ffffff');
      ink.addColorStop(0.55, '#f1f6ff');
      ink.addColorStop(1, '#a9c6f6');
      on.strokeStyle = ink;
      on.fillStyle = ink;
      on.fill();
      // Round: a light along its upper side, blue along its foot.
      on.lineWidth = deep * 0.5;
      on.strokeStyle = 'rgba(120, 164, 236, 0.5)';
      on.beginPath();
      for (let i = 0; i < n; i++) on.lineTo(at(i).x, at(i).foot);
      on.stroke();
      on.lineWidth = deep * 0.3;
      on.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      on.beginPath();
      for (let i = 0; i < n; i++) on.lineTo(at(i).x - deep * 0.05, at(i).top + deep * 0.18);
      on.stroke();
      on.restore();
    }
  });
}
/** Lays a snowed number in its place: `size` about its foot, pressed flat by `flat`, `up` above it. */
export function layNumber(
  ctx: Ctx,
  pic: HTMLCanvasElement,
  cell: Box,
  how: { a?: number; up?: number; flat?: number; turn?: number } = {},
): void {
  const { a = 1, up = 0, flat = 0, turn = 0 } = how;
  if (a <= 0) return;
  ctx.globalAlpha = unit(a);
  const room = Math.round(ROOM * Math.round(cell.h));
  if (up === 0 && flat === 0 && turn === 0) {
    ctx.drawImage(pic, Math.round(cell.x - room), Math.round(cell.y - room));
  } else {
    const foot = cell.y + cell.h * 0.9;
    ctx.save();
    ctx.translate(cell.x + cell.w / 2, foot - up);
    ctx.rotate(turn);
    ctx.scale(1 + flat * 0.6, 1 - flat);
    ctx.drawImage(pic, -cell.w / 2 - room, cell.y - room - foot);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/** A golden glint in the snow and in the air, `a` strong. */
export function glitter(ctx: Ctx, f: ShowFrame, a: number, calm: number, salt = 51): void {
  if (a <= 0.01) return;
  const { w, h, t } = f;
  for (let i = 0; i < 90; i++) {
    const fall = t / (5200 + 3800 * chance(i, salt)) + chance(i, salt + 1);
    const n = i + 90 * (Math.floor(fall) % 50);
    const [x, y] = [chance(n, salt + 2), fall % 1];
    // Fewer in the middle, where words may stand.
    const middle = Math.exp(-(((x - 0.5) / 0.34) ** 4) - ((y - 0.52) / 0.24) ** 4);
    const shine = unit(Math.sin(t / (130 + 150 * chance(i, salt + 3)) + i * 2.1) * 1.4) ** 2;
    const seen =
      a * shine * (1 - calm * middle) * unit(y * 7) * unit((1 - y) * 5) * unit(x * 12) * unit((1 - x) * 12);
    if (seen < 0.03) continue;
    glow(
      ctx,
      i % 3 === 0 ? '#ffd166' : '#dceaff',
      x * w,
      y * h,
      h * (0.006 + 0.011 * chance(i, salt + 4)),
      seen,
    );
  }
}
/** Takes the whole picture to nothing at its edges: never a hard box, in a corner or over the wallpaper. */
export function fade(ctx: Ctx, f: ShowFrame): void {
  const pic = picture('penguins edge', 384, 216, (c, w, h) => {
    const side = (from: number, to: number, x: number, y: number): void => {
      const g = c.createLinearGradient(
        x === 0 ? 0 : from,
        y === 0 ? 0 : from,
        x === 0 ? 0 : to,
        y === 0 ? 0 : to,
      );
      for (let i = 0; i <= 5; i++) g.addColorStop(i / 5, `rgba(0, 0, 0, ${String(smooth(i / 5))})`);
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      c.globalCompositeOperation = 'destination-in';
    };
    side(0, w * 0.032, 1, 0);
    side(w, w * 0.968, 1, 0);
    side(0, h * 0.06, 0, 1);
    side(h, h * 0.972, 0, 1);
  });
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(pic, 0, 0, f.w, f.h);
  ctx.globalCompositeOperation = 'source-over';
}
export const veil = (ctx: Ctx, f: ShowFrame, a: number): void => {
  if (a <= 0) return;
  const pic = picture('penguins veil', 128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, clear('#050d2c', 0.86 * (1 - smooth(i / 6))));
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  ctx.globalAlpha = a;
  ctx.drawImage(pic, f.w * 0.0, f.h * 0.2, f.w, f.h * 0.62);
  ctx.globalAlpha = 1;
};
