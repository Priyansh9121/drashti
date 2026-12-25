import { type ART, type Light, lit } from './flight-pictures';
import { coming, hueAt, type Way } from './flight-way';
import { between, chance, glow, light, mix, picture, rays, METALS, smooth, unit } from '../kit';
import { rough, shadeInto, spark } from '../others/matter';

/*
 * The sky of the flight to sunrise (alpha.31): its colours from the night to the sun, the stars and the moon, the clouds
 * one flies over and down through, which hang overhead in the end and take the first light from below, and the sun.
 */

type Ctx = CanvasRenderingContext2D;
type Row = readonly (readonly [number, string])[];

/** From the top (0) to the horizon (1), each from the night (0) over the last of the dawn (1) to the sun (2). */
const SKY: readonly (readonly [number, Row])[] = [
  [
    0,
    [
      [0, '#040919'],
      [0.4, '#07123a'],
      [0.8, '#0e2356'],
      [1, '#142d66'],
      [2, '#2a62a8'],
    ],
  ],
  [
    0.38,
    [
      [0, '#081333'],
      [0.4, '#0f2055'],
      [0.8, '#223f78'],
      [1, '#2f4d84'],
      [2, '#5f97cc'],
    ],
  ],
  [
    0.66,
    [
      [0, '#0f1f4a'],
      [0.4, '#22376c'],
      [0.7, '#4f5f80'],
      [0.9, '#8c7a72'],
      [1, '#a08068'],
      [2, '#c2bfa6'],
    ],
  ],
  [
    0.86,
    [
      [0, '#1a3060'],
      [0.35, '#3b4d7c'],
      [0.6, '#94786a'],
      [0.8, '#d08e62'],
      [1, '#e8935a'],
      [2, '#ffcf82'],
    ],
  ],
  [
    1,
    [
      [0, '#2b487a'],
      [0.3, '#5c6a88'],
      [0.5, '#b48c6e'],
      [0.75, '#f0a660'],
      [1, '#ffb257'],
      [2, '#ffe3a0'],
    ],
  ],
];
/** What the air is filled with, far away. */
export const AIR: Row = [
  [0, '#14244e'],
  [0.3, '#22376a'],
  [0.5, '#5a6070'],
  [0.7, '#a48468'],
  [0.85, '#d3906f'],
  [1, '#eba25c'],
  [2, '#ffd68c'],
];

/** The sky down to the horizon, a little below it, and as wide as its lean needs. */
export function laySky(ctx: Ctx, way: Way, hour: number): void {
  const { w, h, horizon } = way;
  const over = ctx.createLinearGradient(0, horizon - 0.72 * h, 0, horizon);
  for (const [at, row] of SKY) over.addColorStop(at, hueAt(row, hour));
  ctx.fillStyle = over;
  ctx.fillRect(-0.05 * w, -0.05 * h, 1.1 * w, horizon + 0.07 * h);
}

/** Water under this sky: what it mirrors, brightest where it is far; by night the moon's silver. */
export function layWater(ctx: Ctx, way: Way, hour: number): void {
  const { w, h, horizon, dawn } = way;
  const down = ctx.createLinearGradient(0, horizon, 0, horizon + 0.7 * h);
  for (const [at, row] of SKY) if (at > 0.3) down.addColorStop(unit((1 - at) / 0.7), hueAt(row, hour * 1.04));
  ctx.fillStyle = down;
  ctx.fillRect(-0.05 * w, horizon, 1.1 * w, h);
  ctx.globalAlpha = 0.45 * (1 - smooth(unit((dawn - 0.4) / 0.4)));
  ctx.fillStyle = '#8fa8e0';
  ctx.fillRect(-0.05 * w, horizon, 1.1 * w, h);
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = hueAt(AIR, hour);
  ctx.fillRect(-0.05 * w, horizon, 1.1 * w, h);
  ctx.globalAlpha = 1;
}

const stars = (w: number, h: number): HTMLCanvasElement =>
  picture(`flight stars ${String(w)} ${String(h)}`, w, h, (ctx) => {
    // The Milky Way, no more than a breath of light.
    const band = picture('flight milk', 320, 180, (on, bw, bh) => {
      shadeInto(on, (x, y, out) => {
        const [u, v] = [x / bw, y / bh];
        const away = (v - 0.62 + 0.55 * u + 0.1 * (rough(u * 3, v * 3, 3) - 0.5)) / 0.2;
        const n = rough(u * 9 + 3, v * 6 + 7, 5);
        out[0] = 150;
        out[1] = 172;
        out[2] = 226;
        out[3] = 255 * 0.34 * Math.exp(-away * away) * unit(2.6 * n - 0.75);
      });
    });
    ctx.drawImage(band, 0, 0, w, h);
    for (let i = 0; i < 620; i++) {
      const big = chance(i, 3) ** 7;
      ctx.globalAlpha = 0.25 + 0.7 * chance(i, 4) * (0.4 + big);
      ctx.fillStyle = chance(i, 5) < 0.2 ? '#ffe9c8' : '#dbe6ff';
      ctx.beginPath();
      ctx.arc(
        chance(i, 1) * w,
        chance(i, 2) ** 1.15 * h,
        Math.max(0.55, (h / 700) * (0.6 + 1.3 * big)),
        0,
        7,
      );
      ctx.fill();
    }
  });

const moonFace = (): HTMLCanvasElement =>
  picture('flight moon', 160, 160, (ctx) => {
    shadeInto(ctx, (x, y, out) => {
      const [u, v] = [(x - 79.5) / 74, (y - 79.5) / 74];
      const r = Math.hypot(u, v);
      if (r > 1.03) return;
      // Its seas, soft at their shores, more of them on one side.
      const seas = smooth(unit((rough(u * 1.15 + 5.3, v * 1.15 + 2.1, 3) - 0.47 - 0.12 * u) * 3.2));
      const fine = rough(u * 7 + 3, v * 7 + 9, 4) - 0.5;
      const shine = (0.8 + 0.2 * Math.sqrt(Math.max(0, 1 - r * r))) * (1 - 0.2 * seas) + 0.09 * fine;
      out[0] = 255 * shine;
      out[1] = 250 * shine;
      out[2] = 236 * shine;
      out[3] = 255 * unit((1.01 - r) * 30);
    });
  });

/** The stars, and the moon: they pale as the day comes. */
export function layNight(ctx: Ctx, way: Way, t: number): void {
  const { w, h, horizon, dawn } = way;
  const strong = 1 - smooth(unit(dawn / 0.75));
  const high = Math.round(0.66 * h);
  const top = horizon - high;
  if (strong > 0.01) {
    ctx.globalAlpha = strong;
    ctx.drawImage(stars(Math.round(1.06 * w), high), Math.round(-0.03 * w), top);
    ctx.globalCompositeOperation = 'lighter';
    const star = spark('#cfe0ff');
    for (let i = 0; i < 26; i++) {
      const r = h * (0.006 + 0.007 * chance(i, 13));
      ctx.globalAlpha = strong * (0.45 + 0.4 * Math.sin(t / (600 + 900 * chance(i, 14)) + i * 2.4));
      ctx.drawImage(star, chance(i, 11) * w - r, top + chance(i, 12) * 0.8 * high - r, 2 * r, 2 * r);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.globalAlpha = 1;
}
export function layMoon(ctx: Ctx, way: Way): void {
  const { w, h, horizon, dawn } = way;
  const pale = 1 - smooth(unit((dawn - 0.35) / 0.6));
  if (pale > 0.01) {
    const [x, y, r] = [0.835 * w, horizon - 0.43 * h, 0.036 * h];
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, '#7f9ee0', x, y, 9 * r, 0.34 * pale);
    glow(ctx, '#c4d6ff', x, y, 3.2 * r, 0.6 * pale);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = pale;
    ctx.drawImage(moonFace(), x - r, y - r, 2 * r, 2 * r);
  }
  ctx.globalAlpha = 1;
}

/** A layer of clouds: how high it lies, how many there are and how wide they are. */
interface Deck {
  up: number;
  many: number;
  every: number;
  wide: number;
  apart: number;
  seed: number;
  strong: number;
}
const DECKS: readonly Deck[] = [
  { up: 13, many: 9, every: 64, wide: 17, apart: 28, seed: 71, strong: 0.6 },
  { up: 6.6, many: 64, every: 84, wide: 10, apart: 30, seed: 41, strong: 1 },
  { up: 5.0, many: 22, every: 50, wide: 11, apart: 18, seed: 57, strong: 0.85 },
];
const KINDS = [
  ['heapHigh', 'heapLow'],
  ['bankHigh', 'bankLow'],
  ['tornHigh', 'tornLow'],
  ['bankHigh', 'bankLow'],
  ['heapHigh', 'heapLow'],
  ['tornHigh', 'tornLow'],
  ['heapHigh', 'heapLow'],
] as const satisfies readonly (readonly [keyof typeof ART, keyof typeof ART])[];
/** The clouds' lights and shades: by the moon, deeper down, from beneath by night, at dawn, and in the sun. */
const MOONLIT: Light = ['#7f8794', '#152247'];
const DEEPER: Light = ['#3c4a70', '#0e1838'];
const SHADED: Light = ['#26365f', '#111d3f'];
const ROSY: Light = ['#cd8218', '#2f3c64'];
const GOLDEN: Light = ['#b58f3c', '#4a4a62'];

/** The clouds of these layers that are below the eye, or those over it: these lie behind the mountains. */
export function layClouds(ctx: Ctx, way: Way, layers: readonly number[], below: boolean, sun: number): void {
  const { near, w, h, horizon, along, aside, up, dawn } = way;
  const rosy = smooth(unit((dawn - 0.32) / 0.5));
  for (const layer of layers) {
    const deck = DECKS[layer];
    if (!deck) continue;
    const edge = 0.75 * deck.every;
    for (const { far, n } of coming(deck.many, deck.every, along * 0.9, deck.seed)) {
      if (far < 1 || far > edge) continue;
      const rise = deck.up + 0.7 * (chance(n, deck.seed + 1) - 0.5) - up;
      if (rise < 0 !== below) continue;
      const k = near / far;
      const wide = deck.wide * (0.7 + 0.7 * chance(n, deck.seed + 2)) * k;
      const x = w / 2 + ((2 * chance(n, deck.seed + 3) - 1) * deck.apart - aside) * k;
      if (x + wide / 2 < -0.04 * w || x - wide / 2 > 1.04 * w) continue;
      const y = horizon - rise * k;
      const high = wide / 2;
      if (y - high / 2 > 1.04 * h || y + high / 2 < -0.04 * h) continue;
      // Out of the haze, and gone again before it is at the eye.
      let seen = deck.strong * smooth(between(far, edge, 0.6 * edge)) * smooth(between(far, 1, 4.5));
      // Toward the morning they draw apart, most of all where the sun is to come.
      if (rise > 0) {
        const open = Math.hypot((x - w / 2) / (0.36 * w), (y - horizon) / (0.3 * h));
        seen *= 1 - rosy * (1 - 0.9 * smooth(unit(open - 0.35))) * (n % 5 === 0 ? 1 : 0.92);
        if (n % 3 === 1) seen *= 1 - rosy;
      }
      if (seen < 0.01) continue;
      const [top, foot] = KINDS[n % KINDS.length] ?? KINDS[0];
      const lay = (made: HTMLCanvasElement, a: number): void => {
        if (a < 0.01) return;
        ctx.globalAlpha = unit(a);
        if (n % 2 === 0) {
          ctx.drawImage(made, x - wide / 2, y - high / 2, wide, high);
          return;
        }
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(-1, 1);
        ctx.drawImage(made, -wide / 2, -high / 2, wide, high);
        ctx.restore();
      };
      // Seen from above they lie in the moon's light; from below they are dark until the dawn is under them.
      const under = smooth(unit(rise / 1.4 + 0.35));
      lay(lit(top, layer === 2 ? DEEPER : MOONLIT), seen * (1 - under));
      lay(lit(foot, SHADED), seen * under * (1 - rosy) * 0.9);
      lay(lit(foot, ROSY), seen * under * rosy * (1 - sun) * 0.9);
      lay(lit(foot, GOLDEN), seen * under * rosy * sun * 0.9);
    }
  }
  ctx.globalAlpha = 1;
}

/** The sea of cloud far out, where one cloud is no more told from the next, and the grey of being within them. */
export function laySea(ctx: Ctx, way: Way): void {
  const { w, h, horizon, up } = way;
  const over = smooth(between(up, 6.6, 7.8));
  if (over > 0) {
    // It begins above the horizon, out of nothing: no line is ruled across the night.
    const soft = 0.07 * h;
    const sea = ctx.createLinearGradient(0, horizon - soft, 0, h);
    sea.addColorStop(0, 'rgb(54 82 138 / 0)');
    sea.addColorStop(0.15, 'rgb(50 77 131 / 0.9)');
    sea.addColorStop(0.27, '#2a4377');
    sea.addColorStop(0.5, '#132450');
    sea.addColorStop(1, '#0a1534');
    ctx.globalAlpha = over;
    ctx.fillStyle = sea;
    ctx.fillRect(-0.05 * w, horizon - soft, 1.1 * w, h);
    ctx.globalAlpha = 1;
  }
}
/** Within a cloud: moonlight through it from above, the dark of it below, and rags of both that fly past. */
export function layGrey(ctx: Ctx, way: Way): void {
  const { w, h, up, near, horizon, along, aside } = way;
  const thick = Math.exp(-(((up - 6.5) / 0.62) ** 2));
  const thin = 0.45 * Math.exp(-(((up - 5.0) / 0.4) ** 2));
  const deep = thick + thin;
  if (deep < 0.02) return;
  const veil = ctx.createLinearGradient(0, horizon - 0.45 * h, 0, h);
  veil.addColorStop(0, 'rgb(74 98 158 / 0.1)');
  veil.addColorStop(0.45, 'rgb(62 84 142 / 0.4)');
  veil.addColorStop(0.7, 'rgb(20 32 72 / 0.62)');
  veil.addColorStop(1, 'rgb(6 12 34 / 0.86)');
  // The land shows through the second, the thin one.
  ctx.globalAlpha = unit(thick + 0.4 * thin);
  ctx.fillStyle = veil;
  ctx.fillRect(-0.05 * w, -0.05 * h, 1.1 * w, 1.1 * h);
  for (const { far, n } of coming(14, 11, along * 2.4, 91)) {
    if (far < 0.8 || far > 11) continue;
    const k = near / far;
    const wide = (2.6 + 2.2 * chance(n, 92)) * k;
    const x = w / 2 + (8 * (chance(n, 93) - 0.5) - 0.3 * aside) * k;
    const low = chance(n, 94) - 0.42;
    const y = horizon + 2.9 * low * k;
    const seen = deep * smooth(between(far, 11, 6)) * smooth(between(far, 0.8, 2.6));
    // What is over the eye has the moon in it, what is under it lies in the shade of the rest.
    const moon = 1 - smooth(unit(low * 2.2 + 0.25));
    const kind = n % 2 ? 'tornHigh' : 'heapHigh';
    for (const [tint, a] of [
      [MOONLIT, 0.62 * moon],
      [DEEPER, 0.7 * (1 - moon)],
    ] as const) {
      if (a * seen < 0.01) continue;
      ctx.globalAlpha = unit(a * seen);
      ctx.drawImage(lit(kind, tint), x - wide / 2, y - wide / 4, wide, wide / 2);
    }
  }
  ctx.globalAlpha = 1;
}

/** What comes before the sun: light behind the edge of the land, `burn` 0 to 1, more with each of the last ten seconds. */
export function layGlow(ctx: Ctx, way: Way, burn: number, beat: number): void {
  const { w, h, horizon, dawn } = way;
  const early = smooth(unit((dawn - 0.45) / 0.55));
  if (early <= 0) return;
  ctx.globalCompositeOperation = 'screen';
  const wide = w * (0.34 + 0.3 * burn + 0.03 * beat);
  const high = h * (0.09 + 0.15 * burn + 0.02 * beat);
  ctx.globalAlpha = unit(early * (0.35 + 0.5 * burn));
  ctx.drawImage(light('#ff7a22'), w / 2 - wide, horizon - high, 2 * wide, 2 * high);
  ctx.globalAlpha = unit(burn * (0.75 + 0.25 * beat));
  ctx.drawImage(light('#ffb04a'), w / 2 - 0.42 * wide, horizon - 0.5 * high, 0.84 * wide, high);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** The sun, `up` of its way over the edge (0 to 1). */
export function laySun(ctx: Ctx, way: Way, up: number): void {
  if (up <= 0) return;
  const { w, h, horizon } = way;
  const r = 0.052 * h;
  const y = horizon + mix(1.0, -0.55, up) * r;
  ctx.globalCompositeOperation = 'screen';
  glow(ctx, '#ff8a30', w / 2, y, 0.5 * h * up, 0.75 * up);
  glow(ctx, '#ffcf7c', w / 2, y, 0.2 * h, 0.95 * up);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#fffbe6';
  ctx.globalAlpha = smooth(unit(up * 3));
  ctx.beginPath();
  ctx.arc(w / 2, y, r, 0, 2 * Math.PI);
  ctx.fill();
  ctx.globalAlpha = 1;
}
/** Its light over all there is, and long rays of it, as the eye has it: strongest as it comes. */
export function layBloom(ctx: Ctx, way: Way, sun: number, flood: number, t: number): void {
  if (sun <= 0) return;
  const { w, h, horizon } = way;
  const [x, y] = [w / 2, horizon - 0.02 * h];
  const come = 4 * flood * (1 - flood);
  const far = 0.9 * Math.max(w, h);
  ctx.globalCompositeOperation = 'screen';
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.3 + t / 60_000);
  ctx.globalAlpha = unit(0.42 * sun + 0.3 * come);
  ctx.drawImage(rays(METALS.gold), -far, -far, 2 * far, 2 * far);
  ctx.restore();
  glow(ctx, '#ff9238', x, y, 0.95 * h, 0.34 * sun + 0.22 * come);
  glow(ctx, '#ffdc96', x, y, 0.34 * h, 0.5 * sun);
  ctx.globalCompositeOperation = 'source-over';
}
