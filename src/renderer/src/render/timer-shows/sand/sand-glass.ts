import { chance, glow, METALS, type Metal, mix, picture, smooth, tone, unit } from '../kit';
import { inParts } from '../store';

/*
 * The hourglass of the sand timer (sand.ts), worked out once and kept as pictures: every part is turned on a lathe, each
 * point of it lit by where it faces, so gold is gold and glass is glass. Lengths are shares of the whole glass's height,
 * from its neck, down the picture.
 */

/** How far down the camera looks: every round edge is an ellipse this flat. */
export const TILT = 0.13;
/** The neck to the end of a bulb, and to the ground. */
export const BULB = 0.4;
const GROUND = 0.5;
/** The pictures reach this far from the neck, across and down. */
export const REACH = { x: 0.33, y: 0.56 } as const;

type Line = readonly (readonly [at: number, r: number])[];

/** A smooth line through points. */
function along(line: Line, at: number): number {
  let i = 1;
  while (i < line.length - 1 && at > (line[i]?.[0] ?? 0)) i++;
  const a = line[i - 1] ?? [0, 0];
  const b = line[i] ?? a;
  const before = line[i - 2] ?? a;
  const after = line[i + 1] ?? b;
  const wide = b[0] - a[0] || 1;
  const p = unit((at - a[0]) / wide);
  const from = ((b[1] - before[1]) / (b[0] - before[0] || 1)) * wide;
  const to = ((after[1] - a[1]) / (after[0] - a[0] || 1)) * wide;
  const [p2, p3] = [p * p, p * p * p];
  return a[1] * (2 * p3 - 3 * p2 + 1) + from * (p3 - 2 * p2 + p) + b[1] * (3 * p2 - 2 * p3) + to * (p3 - p2);
}

const WALL: Line = [
  [0, 0.011],
  [0.05, 0.015],
  [0.11, 0.034],
  [0.2, 0.076],
  [0.32, 0.124],
  [0.46, 0.163],
  [0.6, 0.183],
  [0.72, 0.186],
  [0.84, 0.173],
  [0.93, 0.15],
  [1, 0.118],
];
/** The glass's inside, `s` from the neck. */
export const wallAt = (s: number): number => along(WALL, s / BULB);

/** The foot of the frame, from the ground up; the head is the same upside down. */
const FOOT: Line = [
  [0, 0.258],
  [0.004, 0.27],
  [0.013, 0.276],
  [0.022, 0.27],
  [0.026, 0.25],
  [0.034, 0.241],
  [0.046, 0.246],
  [0.055, 0.258],
  [0.058, 0.265],
  [0.064, 0.269],
  [0.07, 0.265],
  [0.073, 0.25],
  [0.079, 0.2],
  [0.082, 0.156],
  [0.09, 0.15],
  [0.098, 0.146],
  [0.103, 0.13],
];
const COLUMN: Line = [
  [0, 0.024],
  [0.03, 0.023],
  [0.05, 0.013],
  [0.075, 0.018],
  [0.1, 0.0145],
  [0.3, 0.0165],
  [0.53, 0.0145],
  [0.56, 0.013],
  [0.6, 0.022],
  [0.64, 0.012],
  [0.73, 0.02],
  [0.84, 0.013],
  [0.88, 0.023],
  [0.92, 0.014],
  [0.95, 0.027],
  [1, 0.028],
];
const COLUMN_TALL = 0.42;

type Ink = [r: number, g: number, b: number, a: number];
/** Where a point of a turned thing faces (across, up, towards us), how far round it is, and where along it. */
type Paint = (ink: Ink, x: number, y: number, z: number, round: number, at: number) => void;

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** A metal from its darkest to its light, 256 steps. */
function ramp(metal: Metal): number[][] {
  const at = [0, 0.26, 0.48, 0.7, 0.88, 1];
  const inks = [tone(metal[4], -0.82), metal[4], metal[3], metal[1], metal[0], tone(metal[0], 0.75)].map(rgb);
  return Array.from({ length: 256 }, (_, n) => {
    let i = 1;
    while (i < 5 && n / 255 > (at[i] ?? 1)) i++;
    const p = unit((n / 255 - (at[i - 1] ?? 0)) / ((at[i] ?? 1) - (at[i - 1] ?? 0)));
    return [0, 1, 2].map((c) => mix(inks[i - 1]?.[c] ?? 0, inks[i]?.[c] ?? 0, p));
  });
}

/** Turns a thing on the lathe: `r` of a height, drawn from `low` up to `high` (heights grow upwards). */
function turned(
  ctx: CanvasRenderingContext2D,
  px: number,
  low: number,
  high: number,
  r: (y: number) => number,
  paint: Paint,
  top?: Paint,
): void {
  const { width, height } = ctx.canvas;
  const [cx, cy] = [width / 2, height / 2];
  const start = () => ({ img: ctx.createImageData(width, height), lowest: new Int16Array(width).fill(-1) });
  const ink: Ink = [0, 0, 0, 0];
  const set = ({ data }: ImageData, x: number, y: number) => {
    const i = (y * width + x) * 4;
    for (let c = 0; c < 3; c++) data[i + c] = ink[c] ?? 0;
    data[i + 3] = ink[3] * 255;
  };
  const steps = Math.ceil((high - low) * px * 1.6);
  const { img } = inParts(ctx.canvas.id, start, steps + 1, ({ img, lowest }, n) => {
    const y = mix(low, high, n / steps);
    const wide = r(y) * px;
    const lean = -(r(y + 0.001) - r(y - 0.001)) / 0.002;
    const flat = 1 / Math.hypot(1, lean);
    const last = n === steps;
    for (let x = 0; x < width; x++) {
      const side = (x - cx) / wide;
      if (Math.abs(side) > 1) {
        // Nothing of it stands here now: what comes over it later starts anew.
        lowest[x] = -1;
        continue;
      }
      const front = Math.sqrt(Math.max(0, 1 - side * side));
      const row = Math.round(cy - y * px + TILT * wide * front);
      const from = lowest[x] ?? -1;
      lowest[x] = row;
      if (row !== from || last) {
        paint(ink, side * flat, lean * flat, front * flat, Math.asin(side), y);
        // Softer at its side edge, where a picture has stairs.
        ink[3] *= unit((wide - Math.abs(x - cx)) * 0.6 + 0.1);
        const [a, b] = from < 0 ? [row, row] : row < from ? [row, from] : [from, row];
        for (let line = a; line <= b; line++) set(img, x, line);
      }
      if (last && top)
        for (let line = Math.round(cy - y * px - TILT * wide * front); line < row; line++) {
          const deep = (line - (cy - y * px)) / (TILT * wide);
          top(ink, side, 0, deep, Math.hypot(side, deep), y);
          set(img, x, line);
        }
    }
  });
  ctx.putImageData(img, 0, 0);
}

/** What a polished thing sees where it faces: a soft lamp at the upper left, a strip at the right, a warm ground. */
function seen(x: number, y: number, z: number): [light: number, across: number, up: number] {
  const to = 2 * (y * TILT + z);
  const [rx, ry, rz] = [to * x, to * y - TILT, to * z - 1];
  const lamp = Math.max(0, -0.56 * rx + 0.6 * ry + 0.57 * rz);
  const strip = Math.max(0, 0.93 * rx + 0.1 * ry + 0.34 * rz);
  const light =
    0.13 +
    0.8 * lamp ** 16 +
    0.42 * lamp ** 2.4 +
    0.42 * strip ** 14 +
    0.16 * Math.max(0, -ry) +
    0.07 * (ry + 1);
  return [light - 0.16 * Math.exp(-((ry * 5) ** 2)), rx, ry];
}

/** Every part, by its place in the frame: `back` stands behind the sand, `front` before it. */
export function glassPictures(
  px: number,
  chosen: Metal,
): { back: HTMLCanvasElement; front: HTMLCanvasElement } {
  const size = Math.round(px);
  const [w, h] = [2 * REACH.x * size, 2 * REACH.y * size];
  const name = `${String(size)}|${chosen.join()}`;
  const make = (part: string, draw: (ctx: CanvasRenderingContext2D) => void, wide = w) =>
    picture(`glass|${part}|${name}`, wide, h, draw);
  const parts = () => {
    const metal = ramp(chosen);
    const gold = (ink: Ink, light: number) => {
      const c = metal[Math.round(255 * unit(light))];
      for (let i = 0; i < 3; i++) ink[i] = c?.[i] ?? 0;
      ink[3] = 1;
    };
    // Dark rosewood, varnished: its grain runs round it.
    const wood = (ink: Ink, light: number, grain: number) => {
      const vein = 0.8 + 0.2 * Math.sin(grain * 9 + 2.5 * Math.sin(grain * 2.3)) + 0.1 * Math.sin(grain * 41);
      const lit = (0.25 + 1.05 * light) * vein;
      const shine = 190 * Math.max(0, light - 0.62);
      ink[0] = 104 * lit + shine;
      ink[1] = 43 * lit + shine * 0.86;
      ink[2] = 19 * lit + shine * 0.66;
      ink[3] = 1;
    };
    /** Lobes carved round a rim: each turns the metal's face from side to side, dark between them. */
    const carved = (
      ink: Ink,
      x: number,
      y: number,
      z: number,
      round: number,
      lobes: number,
      deep: number,
    ) => {
      const p = (round * lobes) / Math.PI;
      const turn = (p - Math.floor(p) - 0.5) * 2;
      const side = turn * deep;
      const [sx, sz] = [x + side * Math.cos(round), z - side * Math.sin(round)];
      const long = Math.hypot(sx, y, sz);
      gold(ink, seen(sx / long, y / long, sz / long)[0] * (1 - 0.75 * Math.abs(turn) ** 5));
    };
    const frame =
      (from: (y: number) => number): Paint =>
      (ink, x, y, z, round, at) => {
        const d = from(at);
        if (d < 0.024) carved(ink, x, y, z, round, 34, 0.75);
        else if (d < 0.056) wood(ink, seen(x, y, z)[0], round * 2 + d * 60);
        else if (d < 0.0725) carved(ink, x, y, z, round, 68, 0.9);
        else if (d < 0.0815) wood(ink, seen(x, y, z)[0], d * 300 + round);
        else gold(ink, seen(x, y, z)[0]);
      };
    // The head's upper side: wood with rings of gold laid in, a rosette in its middle.
    const lid: Paint = (ink, x, _y, z, out) => {
      const light = 0.52 - 0.2 * x - 0.12 * z;
      const petal = 0.42 + 0.14 * Math.abs(Math.cos(Math.atan2(z, x) * 6));
      if (out > 0.95 || (out > 0.76 && out < 0.82) || out < petal)
        gold(
          ink,
          light + 0.3 * smooth(unit(1 - Math.abs(x + 0.4) * 1.6)) + (out < petal ? 0.25 * (out - 0.3) : 0),
        );
      else wood(ink, light, out * 14);
    };
    const foot = make('foot', (ctx) => {
      turned(
        ctx,
        size,
        -GROUND,
        0.103 - GROUND,
        (y) => along(FOOT, y + GROUND),
        frame((y) => y + GROUND),
        lid,
      );
    });
    const head = make('head', (ctx) => {
      turned(
        ctx,
        size,
        GROUND - 0.103,
        GROUND,
        (y) => along(FOOT, GROUND - y),
        frame((y) => GROUND - y),
        lid,
      );
    });
    const column = make(
      'column',
      (ctx) => {
        const paint: Paint = (ink, x, y, z, round, at) => {
          const d = Math.abs(at) / COLUMN_TALL;
          if (d > 0.09 && d < 0.54) carved(ink, x, y, z, round + at * 40, 3, 0.8);
          else if (d > 0.65 && d < 0.83) wood(ink, seen(x, y, z)[0], round + at * 70);
          else gold(ink, seen(x, y, z)[0]);
        };
        turned(ctx, size, -COLUMN_TALL, COLUMN_TALL, (y) => along(COLUMN, Math.abs(y) / COLUMN_TALL), paint);
      },
      0.07 * size,
    );
    const glass = make('bulbs', (ctx) => {
      const thick = 0.009;
      const paint: Paint = (ink, x, y, z) => {
        const [, rx, ry] = seen(x, y, z);
        // A window with its cross at the upper left, bent by the bulb; the ground's warm light at the lower right.
        const pane = (v: number, middle: number, half: number) => unit((half - Math.abs(v - middle)) * 14);
        const window =
          pane(rx, -0.6, 0.2) *
          pane(ry, 0.3, 0.34) *
          (1 - 0.8 * pane(rx, -0.6, 0.015)) *
          (1 - 0.8 * pane(ry, 0.3, 0.02));
        const strip = pane(rx, 0.86, 0.07) * pane(ry, -0.1, 0.5);
        const inside = 0.4 * pane(rx, 0.42, 0.12) * pane(ry, -0.5, 0.16);
        const edge = 1 - z;
        const rim = unit((edge - 0.72) * 5) * (1 - 0.7 * unit((edge - 0.88) * 14)) + unit((edge - 0.93) * 18);
        const a = unit(0.035 + 0.2 * edge ** 2 + 0.42 * rim + 0.78 * window + 0.4 * strip + 0.3 * inside);
        const warm = unit(strip + inside);
        const lit = 0.55 + 0.45 * unit(window + strip + rim * (0.65 - 0.5 * x));
        ink[0] = 255 * lit;
        ink[1] = mix(246, 214, warm) * lit;
        ink[2] = mix(238, 150, warm) * lit;
        ink[3] = a;
      };
      turned(ctx, size, -BULB, BULB, (y) => wallAt(Math.abs(y)) + thick, paint);
    });
    return { foot, head, column, glass };
  };
  const columns = (ctx: CanvasRenderingContext2D, column: HTMLCanvasElement, x: number, deep: number) => {
    for (const side of [-1, 1])
      ctx.drawImage(column, (REACH.x + side * x) * size - column.width / 2, deep * TILT * size);
  };
  return {
    back: make('back', (ctx) => {
      const { foot, column, glass } = parts();
      ctx.drawImage(foot, 0, 0);
      columns(ctx, column, 0.115, -0.2);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = 'rgba(8, 4, 2, 0.5)';
      ctx.fillRect(0, 0, w, h * 0.89);
      ctx.globalCompositeOperation = 'source-over';
      // The bulbs' own dark, so what is in them stands out, and their far wall.
      ctx.save();
      ctx.scale(size, size);
      ctx.translate(REACH.x, REACH.y);
      const dark = ctx.createLinearGradient(-0.18, 0, 0.18, 0);
      dark.addColorStop(0, 'rgba(34, 26, 22, 0.62)');
      dark.addColorStop(0.35, 'rgba(20, 17, 20, 0.4)');
      dark.addColorStop(1, 'rgba(6, 6, 10, 0.66)');
      ctx.fillStyle = dark;
      ctx.fill(bulbPath(1));
      ctx.fill(bulbPath(-1));
      ctx.restore();
      ctx.globalAlpha = 0.3;
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(glass, 0, 0);
    }),
    front: make('front', (ctx) => {
      const { head, column, glass } = parts();
      ctx.drawImage(glass, 0, 0);
      columns(ctx, column, 0.222, 0.09);
      ctx.drawImage(head, 0, 0);
    }),
  };
}

const paths = new Map<number, Path2D>();
/** The inside of the lower bulb (1) or the upper one (-1), closed by its round end. */
export function bulbPath(way: 1 | -1): Path2D {
  const made = paths.get(way);
  if (made) return made;
  const path = new Path2D();
  const n = 40;
  for (let i = 0; i <= n; i++) path.lineTo(wallAt((BULB * i) / n), (way * BULB * i) / n);
  path.ellipse(0, way * BULB, wallAt(BULB), wallAt(BULB) * TILT, 0, 0, Math.PI, way < 0);
  for (let i = n; i >= 0; i--) path.lineTo(-wallAt((BULB * i) / n), (way * BULB * i) / n);
  path.closePath();
  paths.set(way, path);
  return path;
}

/** Golden sand, grain by grain, 256 px square. */
export const sandTile = (): HTMLCanvasElement =>
  picture('sand', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d69b34';
    ctx.fillRect(0, 0, w, h);
    const inks = ['#f7d47c', '#8a5312', '#e8b24a', '#b87820', '#ffe9ae', '#c98d2c', '#6d3f0c'];
    for (let i = 0; i < 26000; i++) {
      ctx.fillStyle = inks[Math.floor(chance(i, 1) * 7)] ?? METALS.gold[1];
      const r = 0.8 + 1.3 * chance(i, 2);
      ctx.fillRect(chance(i, 3) * w, chance(i, 4) * h, r, r);
    }
    ctx.fillStyle = '#fffdf0';
    for (let i = 0; i < 260; i++) ctx.fillRect(chance(i, 5) * w, chance(i, 6) * h, 1.8, 1.8);
  });

/** What two round bulbs gather of a light on the ground: rays bent by a lens, counted where they fall. */
const caustic = (): HTMLCanvasElement =>
  picture('sand caustic', 280, 110, (ctx, w, h) => {
    const start = () => new Float32Array(w * h);
    const sum = inParts('sand rays', start, 5000, (sum, i) => {
      const v = 2 * chance(i, 130) - 1;
      const bend = -v * (0.42 + 0.5 * v * v) * (i % 2 ? 0.62 : 1.1);
      for (let p = 0.012 * chance(i, 131); p < 1; p += 0.012) {
        const x = (0.12 + 0.1 * Math.sqrt(1 - v * v) + 0.8 * p) * w;
        const y = h * (0.5 + 0.08 * p + 0.4 * (v + 1.5 * bend * p));
        const n = Math.floor(y) * w + Math.floor(x);
        if (x < w && y > 0 && y < h) sum[n] = (sum[n] ?? 0) + (1 - p) ** 1.5 * smooth(unit(p * 3));
      }
    });
    const img = ctx.createImageData(w, h);
    sum.forEach((light, n) => {
      const strong = 1 - Math.exp(-((light * 0.045) ** 1.6));
      img.data.set([255, 168 + 66 * strong, 62 + 110 * strong, 190 * strong], n * 4);
    });
    ctx.putImageData(img, 0, 0);
  });

/** The light from the upper left, its pool on the ground, and what the glass gathers of it: made once, soft. */
export function hall(u: number): HTMLCanvasElement {
  const px = Math.max(80, Math.min(520, u * 0.5));
  return picture(`sand hall|${String(Math.round(px))}`, 1.8 * px, 1.4 * px, (ctx) => {
    ctx.scale(px, px);
    ctx.translate(0.85, 0.72);
    const oval = (x: number, y: number, r: number, ink: string, a: number, flat = 0.2) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, flat);
      glow(ctx, ink, 0, 0, r, a);
      ctx.restore();
    };
    // The shaft: a fan of light from beyond the upper left, soft at its edges and spent where it lands.
    const [sx, sy, reach] = [-0.74, -1.02, 1.85];
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(1.06);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, reach, -0.16, 0.16);
    ctx.clip();
    const across = ctx.createConicGradient(-0.16, 0, 0);
    for (let i = 0; i <= 12; i++) {
      const strong = 0.3 * Math.sin((Math.PI * i) / 12) ** 1.6 * (0.8 + 0.2 * Math.cos(i * 2.6));
      across.addColorStop((0.32 / (2 * Math.PI)) * (i / 12), `rgba(255, 214, 140, ${String(strong)})`);
    }
    ctx.fillStyle = across;
    ctx.fillRect(0, -1, reach, 2);
    ctx.globalCompositeOperation = 'destination-out';
    const spent = ctx.createRadialGradient(0, 0, 0.2, 0, 0, reach);
    spent.addColorStop(0.08, '#000000');
    spent.addColorStop(0.25, 'rgba(0, 0, 0, 0.1)');
    spent.addColorStop(1, '#000000');
    ctx.fillStyle = spent;
    ctx.fillRect(0, -1, reach, 2);
    ctx.restore();
    oval(0.02, 0, 0.62, '#b3701c', 0.42, 1.1);
    oval(0.06, 0.535, 0.82, '#e09a34', 0.62, 0.17);
    // The frame's shade on the ground, and in it the caustic: rays bent by a round glass, drawn one by one.
    ctx.globalCompositeOperation = 'destination-out';
    oval(0.2, 0.535, 0.42, '#000000', 0.75, 0.13);
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(caustic(), 0, 0.445, 0.93, 0.21);
  });
}

/** The cloud of gold at the end, one soft picture for the whole of it, its puffs summed point by point. */
export const cloud = (): HTMLCanvasElement =>
  picture('sand cloud', 160, 90, (ctx, w, h) => {
    const puffs = Array.from({ length: 14 }, (_, i) => {
      const round = (2 * Math.PI * i) / 14 + chance(i, 58);
      const far = 0.1 + 0.18 * chance(i, 59);
      return { x: 0.5 + far * Math.cos(round), y: 0.52 + far * Math.sin(round), r: 90 + 120 * chance(i, 57) };
    });
    const img = ctx.createImageData(w, h);
    for (let n = 0; n < w * h; n++) {
      const [x, y] = [(n % w) / w, Math.floor(n / w) / h];
      const far = (px: number, py: number) => (x - px) ** 2 + (0.62 * (y - py)) ** 2;
      let light = 0.62 * Math.exp(-far(0.5, 0.5) * 34);
      for (const puff of puffs) light += 0.12 * Math.exp(-far(puff.x, puff.y) * puff.r);
      const edge = unit(8 * Math.min(x, y, 1 - x, 1 - y));
      img.data.set([255, 158 + 40 * light, 48 + 60 * light, 255 * unit(light) * edge], n * 4);
    }
    ctx.putImageData(img, 0, 0);
  });
