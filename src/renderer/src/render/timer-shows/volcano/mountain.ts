import { between, chance, mix, picture, smooth, unit } from '../kit';
import { crest, grainOf, noise, rough, shadeInto, type Star, tint } from '../others/matter';
import { inParts } from '../store';

/*
 * The volcano's mountain and sky (alpha.31): worked out by the pixel once, at one size, for every size it is drawn at.
 * Each picture has what the night lights in its upper half and what the fire lights in its lower half, so a frame can turn
 * the fire up and down. All of the mountain is measured in its own pixels, from the middle of the crater's lip.
 */

export type Point = readonly [x: number, y: number];

/** From the crater's lip to the foot of the picture; half the picture's width; how far it reaches above the lip. */
export const TALL = 220;
export const SIDE = 3 * TALL;
export const ABOVE = 32;
/** The crater: half its width, and half its depth as it is seen. */
export const MOUTH = 0.36 * TALL;
export const DEEP = 0.24 * MOUTH;
const FOOT = 2.3 * TALL;
/** The sky's picture, and how far down it the lip stands. */
export const SKY = { w: 480, h: 240, lip: 192 };

/** Half the mountain's width `v` of the way down, on one side, its edge broken. */
const halfAt = (v: number, side: number): number =>
  (MOUTH + (FOOT - MOUTH) * (0.42 * v + 0.58 * v ** 1.9)) *
  (1 + 0.12 * unit(v * 5) * (rough(v * 6 + side * 40, 3.3, 4) - 0.5));
/** Half the open shaft's width: a neck, a wide hall at its foot, broken edges. */
const shaftAt = (v: number, side: number): number =>
  MOUTH *
  (0.2 + 0.16 * (1 - unit(v * 6)) + 0.92 * Math.exp(-(((v - 0.86) / 0.2) ** 2))) *
  (1 + 0.5 * (rough(v * 11 + side * 23, 8.1, 3) - 0.5));
/** The front edge of the crater, `x` from its middle. */
const frontAt = (x: number): number =>
  Math.abs(x) < MOUTH
    ? DEEP * Math.sqrt(1 - (x / MOUTH) ** 2) * (0.92 + 0.3 * (noise(x / (MOUTH * 0.2) + 50, 2) - 0.5))
    : 0;
/** The top of the near rock, a heap on each side. */
const heap = (x: number, at: number, wide: number): number => Math.exp(-(((x / TALL - at) / wide) ** 2));
const nearTop = (x: number): number =>
  TALL -
  TALL *
    (0.03 +
      0.5 * heap(x, -2.08, 0.45) +
      0.3 * heap(x, -1.37, 0.3) +
      0.44 * heap(x, 2.14, 0.47) +
      0.24 * heap(x, 1.37, 0.3)) *
    (0.68 + 0.75 * rough((x / TALL) * 4.4 + 16, 9.5, 5));
/** Far ridges, one before the other in the haze. */
const ridge = (x: number, n: number): number =>
  TALL -
  TALL *
    ((n ? 0.3 : 0.5) +
      (n ? 0.4 : 0.55) * (rough((x / TALL) * (n ? 1.1 : 0.8) + 10 + 30 * n, 1.7 + n, 6) - 0.42));

/** The cone, its open shaft and near rock before the far ridges; under it, the fire on them. */
export const ground = (): HTMLCanvasElement =>
  picture('volcano ground', 2 * SIDE, 2 * (ABOVE + TALL), (ctx, gw, both) => {
    const gh = both / 2;
    const { stone, sand, rock, far, farther, front, rim, halves, shafts } = inParts('volcano lines', () => {
      const across = <T>(of: (x: number) => T): T[] => Array.from({ length: gw }, (_, i) => of(i - SIDE));
      const down = <T>(of: (v: number) => T): T[] => Array.from({ length: TALL + 1 }, (_, j) => of(j / TALL));
      const onEachSide = (of: typeof halfAt) => [down((v) => of(v, 0)), down((v) => of(v, 1))] as const;
      return {
        stone: grainOf(16, 4),
        sand: grainOf(64, 2),
        rock: across(nearTop),
        far: across((x) => ridge(x, 1)),
        farther: across((x) => ridge(x, 0)),
        front: across(frontAt),
        rim: across(
          (x) =>
            DEEP *
            (Math.sqrt(Math.max(0, 1 - (x / MOUTH) ** 2)) +
              0.9 * (rough(x / (MOUTH * 0.24) + 70, 4, 3) - 0.35)),
        ),
        halves: onEachSide(halfAt),
        shafts: onEachSide(shaftAt),
      };
    });
    // First how high the ground stands at each pixel, and where on the cone that is; then its light.
    const start = () => ({ high: new Float32Array(gw * gh).fill(NaN), spot: new Float32Array(gw * gh) });
    const { high, spot } = inParts('volcano heights', start, gh, ({ high, spot }, j) => {
      for (let i = 0, at = j * gw; i < gw; i++, at++) {
        const x = i - SIDE;
        const y = j - ABOVE;
        if (y > (rock[i] ?? 0)) {
          const a = (x / TALL) * 5 + 40;
          const b = (y / TALL) * 5 + 12;
          high[at] =
            TALL * 0.075 * (crest(noise(a + 0.8 * noise(a, b), b)) + 0.9 * rough(a * 2.2, b * 2.2, 4));
          continue;
        }
        const before = front[i] ?? 0;
        const v = (y - before) / (TALL - before);
        if (v < 0) continue;
        const u = x / (halves[x < 0 ? 0 : 1][Math.round(v * TALL)] ?? 1);
        if (Math.abs(u) >= 1) continue;
        const turn = Math.asin(u);
        const bend = noise(v * 2.8 + 5, turn * 2 + 9) * 1.3;
        const gully = crest(noise(turn * 2.3 + bend + 30, v * 1.1 + 3)) ** 1.3;
        const rill = crest(noise(turn * 6 + bend * 2.4 + 60, v * 2.6 + 11));
        high[at] = TALL * (0.03 + 0.12 * unit(v * 2.5)) * (gully + rill * 0.42 + stone(i, j) * 0.62);
        spot[at] = u;
      }
    });
    const slope = (at: number, step: number): number => {
      const by = ((high[at + step] ?? NaN) - (high[at - step] ?? NaN)) / 2;
      return Number.isNaN(by) ? 0 : Math.max(-2, Math.min(2, by));
    };
    shadeInto(ctx, (i, row, out) => {
      const lit = row >= gh;
      const j = lit ? row - gh : row;
      const at = j * gw + i;
      const x = i - SIDE;
      const y = j - ABOVE;
      const v = y / TALL;
      const foot = smooth(between(TALL - y, 0, TALL * 0.14));
      // How solid the far ridges stand here: what is before them has no gap at its edge.
      const behind = foot * unit(y - Math.min(far[i] ?? TALL, farther[i] ?? TALL));
      if (Number.isNaN(high[at] ?? NaN)) {
        // Inside the crater: its far wall, burning from below.
        const inside = 1 - Math.sqrt((x / MOUTH) ** 2 + (y / DEEP) ** 2);
        if (Math.abs(x) <= MOUTH && (inside >= 0 || (y <= 0 && -y <= (rim[i] ?? 0)))) {
          const wall = unit(0.3 + 0.7 * unit(inside * 1.6) + (rough(x / 6 + 40, y / 9 + 9, 3) - 0.5));
          if (lit) tint(out, 255, mix(64, 160, wall), mix(8, 60, wall ** 2));
          else tint(out, 44, 20, 14);
          out[3] = 255 * (lit ? 0.7 * wall : 1);
          return;
        }
        // The far ridges, warmer near the mountain.
        if (lit) return;
        const n = y > (far[i] ?? TALL) ? 1 : 0;
        const under = y - ((n ? far : farther)[i] ?? TALL);
        if (under < 0) return;
        const warm = Math.exp(-((x / (TALL * 1.5)) ** 2));
        const face = 0.6 + 0.75 * stone(i, j + 90 * n);
        const edge = 0.5 * Math.exp(-under / (TALL * 0.02));
        const p = (n ? 0.6 : 0.85) * (face + edge) + unit(under / (TALL * 0.42)) * 0.3;
        tint(out, (26 + 50 * warm) * p, (36 + 12 * warm) * p, (70 - 18 * warm) * p);
        out[3] = 255 * behind;
        return;
      }
      const near = y - (rock[i] ?? TALL);
      const stony = near > 0;
      const u = spot[at] ?? 0;
      const side = x < 0 ? 0 : 1;
      const rowAt = Math.max(0, Math.min(TALL, Math.round(y)));
      const crown = stony ? 1.6 * Math.exp(-near / (TALL * 0.022)) : 0;
      const nx = (stony ? 0 : u * 0.85) - slope(at, 1) * 1.25;
      const ny = (stony ? -0.25 - crown : -0.4) - slope(at, gw) * 1.25;
      const nz = stony ? 0.8 : 0.3 + 0.5 * Math.sqrt(1 - u * u);
      const long = Math.sqrt(nx * nx + ny * ny + nz * nz);
      const solid = foot * unit(stony ? near : (1 - Math.abs(u)) * (halves[side][rowAt] ?? 0) * 0.45);
      const open = stony ? -TALL : (shafts[side][rowAt] ?? 0) - Math.abs(x);
      const grain = sand(i, j);
      if (lit) {
        // The fire stands over the crater, in its smoke, and falls down the slopes; the shaft's edges have their own.
        const ly = -TALL * (stony ? 0.1 : 0.5) - y;
        const lz = TALL * (stony ? 0.1 : 0.3);
        const facing = Math.max(
          0,
          (ny * ly + nz * lz - nx * x) / (long * Math.sqrt(x * x + ly * ly + lz * lz)),
        );
        const away = Math.sqrt(x * x + 1.2 * y * y) / TALL;
        const falls = stony
          ? (0.95 * Math.exp(-near / (TALL * 0.16))) / (0.5 + away * 0.5)
          : 1 / (1 + (away / 0.5) ** 2);
        const lips = open > 0 ? 0.2 : Math.exp(open / (MOUTH * 0.13)) * 0.7;
        const p = unit(facing ** 1.7 * falls * 1.35 * (0.5 + grain) + lips * (0.4 + grain) * 0.62);
        tint(out, 255, mix(78, 142, p), mix(14, 44, p));
        out[3] = 255 * p * solid;
        return;
      }
      if (open > 0) {
        const wall = Math.exp(-open / (MOUTH * 0.09));
        tint(out, mix(12, 74, wall), mix(6, 44, wall), mix(6, 36, wall));
      } else {
        const moon = Math.max(0, (nx * -0.66 + ny * -0.6 + nz * 0.36) / long);
        const hidden = stony ? Math.exp(-near / (TALL * 0.22)) : mix(1, 0.6, v);
        const p = (0.1 + 1.05 * moon ** 2) * (0.55 + 0.8 * grain) * hidden;
        tint(out, 62 * p + 7, 74 * p + 6, 116 * p + 9);
      }
      out[3] = 255 * Math.max(solid, behind);
    });
  });

/** The night's clouds and stars, the fire on the clouds under them, and the clouds in gold for the wave of light. */
export const sky = (): HTMLCanvasElement =>
  picture('volcano sky', SKY.w, 3 * SKY.h, (ctx) => {
    const start = () => new Float32Array(SKY.w * SKY.h);
    const clouds = inParts('volcano clouds', start, SKY.h, (thick, j) => {
      for (let i = 0; i < SKY.w; i++) {
        const a = (i / SKY.w) * 6;
        const b = (j / SKY.h) * 5.3;
        const bend = rough(a, b * 1.3, 2);
        thick[j * SKY.w + i] = rough(a + 1.3 * bend + 40, b * 1.5 + 1.3 * bend, 5);
      }
    });
    const cloud = (x: number, y: number): number =>
      clouds[
        Math.max(0, Math.min(SKY.h - 1, Math.round(y))) * SKY.w +
          Math.max(0, Math.min(SKY.w - 1, Math.round(x)))
      ] ?? 0;
    shadeInto(ctx, (x, row, out) => {
      const y = row % SKY.h;
      const c = cloud(x, y);
      const top = smooth(between(y, 0, SKY.h * 0.23));
      const kind = Math.floor(row / SKY.h);
      if (kind === 0) {
        const thick = smooth(between(c, 0.46, 0.7));
        const lit = unit(0.42 + (c - cloud(x - 3, y - 6)) * 5);
        const low = Math.min(1, (y / SKY.lip) ** 2);
        out[0] = mix(mix(7, 30, low), mix(16, 74, lit), thick);
        out[1] = mix(mix(14, 28, low), mix(22, 86, lit), thick);
        out[2] = mix(mix(46, 58, low), mix(44, 128, lit), thick);
        out[3] = 255 * top * mix(0.62, 0.86, thick);
      } else if (kind === 1) {
        const away = Math.sqrt(
          ((x - SKY.w / 2) / (SKY.w * 0.31)) ** 2 + ((y - SKY.lip) / (SKY.lip * 0.84)) ** 2,
        );
        if (away >= 1) return;
        const lit = unit(0.35 + (c - cloud(x + (SKY.w / 2 - x) * 0.03, y + 7)) * 6);
        const hot = Math.exp(-((away / 0.36) ** 2)) * 0.62;
        const p = hot + smooth(between(c, 0.42, 0.66)) * lit * smooth(1 - away) * 0.95;
        tint(out, 255, mix(70, 140, unit(p * 1.2)), mix(10, 44, unit(p)));
        out[3] = 255 * unit(p) * smooth(unit((1 - away) * 2));
      } else {
        const thick = smooth(between(c, 0.4, 0.66));
        tint(out, 255, mix(124, 176, thick), mix(36, 78, thick));
        out[3] = 255 * top * mix(0.2, 0.95, thick) * smooth(between(SKY.lip - y, 0, SKY.lip * 0.35));
      }
    });
  });

/** Stars, as they stand in the sky: where (0 to 1 across and down to the lip), how large, how bright. */
export const STARS: Star[] = Array.from({ length: 70 }, (_, i) => ({
  x: chance(i, 71),
  y: 0.04 + 0.76 * chance(i, 72),
  r: 0.7 + 1.5 * chance(i, 74) ** 3,
  a: 0.3 + 0.7 * chance(i, 73),
}));

/** The cracks: from the shaft out and up through the rock, each with a branch or two, burning. */
export const VEINS = { w: 6 * MOUTH, h: ABOVE + TALL };
export const veins = (): HTMLCanvasElement =>
  picture('volcano veins', VEINS.w, VEINS.h, (ctx) => {
    // Every piece of a crack, by how thick it is, so that each thickness is drawn at one stroke.
    const pieces = Array.from({ length: 5 }, () => new Path2D());
    const grow = (n: number, from: Point, side: number, many: number, thick: number): void => {
      let [x, y] = from;
      let heading = 0.1 + 0.55 * chance(n, 31);
      for (let k = 0; k < many; k++) {
        heading += (chance(n * 97 + k, 32) - 0.5) * 1.5 - (heading - 0.35) * 0.3;
        const step = TALL * 0.032 * (0.5 + chance(n * 97 + k, 33));
        const path = pieces[Math.min(4, Math.floor(thick * (1 - (k / many) * 0.85) * 5))];
        path?.moveTo(x, y);
        x += Math.cos(heading) * step * side;
        y -= Math.sin(heading) * step;
        path?.lineTo(x, y);
        if (
          y < 0.1 * TALL ||
          Math.abs(x) > Math.min(VEINS.w * 0.48, halfAt(y / TALL, side < 0 ? 0 : 1) * 0.86)
        )
          return;
        if (k > 1 && thick > 0.6 && chance(n * 97 + k, 34) > 0.72)
          grow(n * 13 + k, [x, y], side, many * 0.5, thick * 0.5);
      }
    };
    for (let n = 0; n < 15; n++) {
      const v = 0.2 + 0.72 * ((n + 0.6 * chance(n, 35)) / 15);
      const side = n % 2 ? 1 : -1;
      grow(n + 1, [side * shaftAt(v, side < 0 ? 0 : 1) * 0.96, v * TALL], side, 8 + 10 * chance(n, 36), 1);
    }
    ctx.translate(VEINS.w / 2, ABOVE);
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [ink, wide] of [
      ['rgba(255, 84, 10, 0.05)', 20],
      ['rgba(255, 96, 14, 0.10)', 9.5],
      ['rgba(255, 116, 22, 0.8)', 3.2],
      ['rgba(255, 214, 130, 0.95)', 1.4],
    ] as const)
      pieces.forEach((path, i) => {
        ctx.strokeStyle = ink;
        ctx.lineWidth = Math.max(0.6, (wide * (i + 0.7)) / 5);
        ctx.stroke(path);
      });
  });

/** The open shaft, for what is drawn in it. */
export const SHAFT = (): Path2D => {
  const path = new Path2D();
  const DOWN = 40;
  const y = (k: number): number => Math.max(DEEP * 0.6, (TALL * k) / DOWN);
  for (let k = 0; k <= DOWN; k++) path.lineTo(-shaftAt(k / DOWN, 0), y(k));
  for (let k = DOWN; k >= 0; k--) path.lineTo(shaftAt(k / DOWN, 1), y(k));
  path.closePath();
  return path;
};
/** The ways the lava runs down, from the lip to where the near rock hides them. */
export const WAYS = [-1.05, -0.68, -0.4, 0.42, 0.72, 1.08].map((turn, n) => {
  const way: Point[] = [];
  for (let v = 0; v < 0.97; v += 0.033) {
    const a = turn * (0.95 + 0.1 * v) + 0.24 * (rough(v * 4 + 20 * n, 6.6, 3) - 0.5) * unit(v * 4);
    const at: Point = [Math.sin(a) * halfAt(v, a < 0 ? 0 : 1), DEEP * Math.cos(a) * (1 - v) * 0.9 + v * TALL];
    if (at[1] > nearTop(at[0])) break;
    way.push(at);
  }
  return way;
});

/** Where the mountain stands in a picture `w` by `h`: its lip, and how large its pixels are there. */
export interface Stand {
  x: number;
  lip: number;
  tall: number;
  mouth: number;
  deep: number;
  across: number;
  down: number;
}
export function stand(w: number, h: number, lip: number): Stand {
  const tall = h - lip;
  const down = tall / TALL;
  // A little narrower or wider than it is, for a tall or a very wide picture; the rest runs out at its sides.
  const across = down * Math.max(0.62, Math.min(1.25, w / (2 * SIDE * down)));
  return { x: w / 2, lip, tall, mouth: MOUTH * across, deep: DEEP * down, across, down };
}
