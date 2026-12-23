import { drawCarved, drawQuiet } from './carved';
import { type DrawShow, END_MS, type ShowFrame } from './frame';
import { between, chance, glow, METALS, metalFor, mix, remembered, settle, smooth, unit } from './kit';
import {
  BAYS,
  CROWN,
  crown,
  drawInside,
  drawn,
  FLOOR,
  HALF,
  LAMP_AT,
  type Laying,
  LAYINGS,
  NECK,
  type Plane,
  PLANES,
  STEPS,
  stepWide,
} from './mandir-stone';

/*
 * The mandir rises (alpha.31): before the dawn its whole shape stands in the sky in fine gold lines, and stone by stone,
 * two and two, it is laid out of the light until the last ten seconds, when the crown of the great shikhar comes together
 * piece by piece. At zero the kalash takes the sun, the flag flies, and lamps light down the steps. mandir-stone.ts
 * draws the building; here it is laid, lit and shown.
 */

/** A stone's way down, and how long its carving shines after it, ms. */
const FALL = 2600;
const SHINE = 2000;
/** The great crown's pieces, one for each of the last ten seconds: where each ends, over the neck. */
const PIECES = [-4, 18, 43, 68, 77, 98, 111, 132, 154, 170, CROWN + 4];

function sheet(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return [c, c.getContext('2d')];
}
const kept = remembered<HTMLCanvasElement>(24);
/** A picture made once for its key. */
const once = (
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): HTMLCanvasElement =>
  kept(key, () => {
    const [c, ctx] = sheet(w, h);
    if (ctx) draw(ctx);
    return c;
  });

/** Marble in full light, its shade deepened once more over itself, so that the carving stands out to the back row. */
function deepened(day: HTMLCanvasElement): HTMLCanvasElement {
  const [c, ctx] = sheet(day.width, day.height);
  if (!ctx) return day;
  ctx.drawImage(day, 0, 0);
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = 0.7;
  ctx.drawImage(day, 0, 0);
  return c;
}

/** Stone before the sun is on it: blue from the sky above, warm from the ground. */
function dusk(day: HTMLCanvasElement): HTMLCanvasElement {
  const [c, ctx] = sheet(day.width, day.height);
  if (!ctx) return c;
  const g = ctx.createLinearGradient(0, 0, 0, day.height);
  g.addColorStop(0, '#7f8fb4');
  g.addColorStop(0.6, '#958f9c');
  g.addColorStop(1, '#a68b7e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, day.width, day.height);
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(day, 0, 0);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(day, 0, 0);
  return c;
}

const NAMES = ['back', 'middle', 'front', 'steps'] as const satisfies readonly Plane[];
type Cut = Record<Plane, HTMLCanvasElement>;
/** Everything cut for one size, and the building as far as it has been laid. */
interface Yard {
  day: Cut;
  dusk: Cut;
  inside: HTMLCanvasElement;
  lamplight: HTMLCanvasElement;
  lines: HTMLCanvasElement;
  crown: HTMLCanvasElement;
  crownDusk: HTMLCanvasElement;
  built: Cut;
  laid: number;
  light: number;
}
const LINES_TOP = NECK + CROWN + 6;
const yards = remembered<Yard>(3);
const yardOf = (k: number): Yard => yards(String(k), () => cutFor(k));
function cutFor(k: number): Yard {
  const each = (one: (p: Plane) => HTMLCanvasElement): Cut => ({
    back: one('back'),
    middle: one('middle'),
    front: one('front'),
    steps: one('steps'),
  });
  const day = each((p) => deepened(drawn(k, PLANES[p].half, PLANES[p].top, PLANES[p].draw)));
  const top = drawn(k, 110, CROWN + 6, (m) => {
    crown(m, 0, 0, 1);
  });
  return {
    day,
    dusk: each((p) => dusk(day[p])),
    inside: drawn(k, HALF, 400, (m) => {
      drawInside(m, false);
    }),
    lamplight: drawn(k, HALF, 400, (m) => {
      drawInside(m, true);
    }),
    lines: drawn(
      k,
      HALF,
      LINES_TOP,
      (m) => {
        PLANES.back.draw(m);
        crown(m, 0, NECK - 2, 1);
        PLANES.middle.draw(m);
        PLANES.front.draw(m);
        PLANES.steps.draw(m);
      },
      true,
    ),
    crown: top,
    crownDusk: dusk(top),
    built: each((p) => sheet(day[p].width, day[p].height)[0]),
    laid: -1,
    light: -1,
  };
}

/** The pixels of a laying on its plane: one stone in the middle, or one on each side. */
function stones(l: Laying, k: number, wide: number): [number, number, number, number][] {
  const top = Math.round(PLANES[l.plane].top * k);
  const [y, h] = [top - Math.round(l.y1 * k), Math.round(l.y1 * k) - Math.round(l.y0 * k)];
  const [a, b] = [Math.round(l.x0 * k), Math.round(l.x1 * k)];
  const mid = wide / 2;
  return l.x0 === 0
    ? [[mid - b, y, 2 * b, h]]
    : [
        [mid - b, y, b - a, h],
        [mid + a, y, b - a, h],
      ];
}

/** The building with its first `n` layings, `light` (0 to 1) of the day on it: added to as stones come, not made anew. */
function build(yard: Yard, k: number, n: number, light: number): void {
  if (yard.laid === n && yard.light === light) return;
  const anew = yard.light !== light || yard.laid > n || yard.laid < 0;
  const brush = {} as Record<Plane, CanvasRenderingContext2D | null>;
  for (const p of NAMES) {
    brush[p] = yard.built[p].getContext('2d');
    if (anew) brush[p]?.clearRect(0, 0, yard.built[p].width, yard.built[p].height);
  }
  if (n === LAYINGS.length && anew) {
    for (const p of NAMES) {
      const ctx = brush[p];
      if (!ctx) continue;
      ctx.globalAlpha = 1;
      ctx.drawImage(yard.dusk[p], 0, 0);
      ctx.globalAlpha = light;
      ctx.drawImage(yard.day[p], 0, 0);
    }
  } else
    for (const l of LAYINGS.slice(anew ? 0 : yard.laid, n)) {
      const ctx = brush[l.plane];
      if (!ctx) continue;
      for (const [x, y, w, h] of stones(l, k, yard.day[l.plane].width)) {
        ctx.globalAlpha = 1;
        ctx.drawImage(yard.dusk[l.plane], x, y, w, h, x, y, w, h);
        ctx.globalAlpha = light;
        ctx.drawImage(yard.day[l.plane], x, y, w, h, x, y, w, h);
      }
    }
  yard.laid = n;
  yard.light = light;
}

/** The sky at an hour, from the top down to the far edge of the land, open towards the corners. */
const SKIES = {
  night: ['#0a1631', '#14284f', '#27406c', '#5c6a82', '#b98a5c', '#e0a055'],
  dawn: ['#1b3a6b', '#3b6296', '#7f9bb8', '#d8bf9c', '#f5c078', '#ffcf86'],
  sunrise: ['#3b74b4', '#7eabd2', '#cfdcdf', '#f8dfa9', '#ffd27a', '#ffe2a4'],
} as const;
const sky = (hour: keyof typeof SKIES, w: number, h: number, far: number): HTMLCanvasElement =>
  once([hour, w, h, far].join(' '), w / 2, h / 2, (ctx) => {
    ctx.scale(0.5, 0.5);
    const g = ctx.createLinearGradient(0, 0, 0, far);
    SKIES[hour].forEach((c, i) => {
      g.addColorStop([0, 0.25, 0.5, 0.72, 0.9, 1][i] ?? 1, c);
    });
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // The land: low trees far off, one row behind the other, then the floor before the plinth.
    for (const [salt, tall, color] of [
      [2, 0.085, hour === 'night' ? '#3c4a63' : hour === 'dawn' ? '#8d95a0' : '#c9bd9f'],
      [7, 0.055, hour === 'night' ? '#26324a' : hour === 'dawn' ? '#5f6a7c' : '#9c8f78'],
    ] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, far);
      const n = Math.round((w / h) * 130);
      const high = tall * Math.min(h, w * 0.6);
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const y =
          0.5 + 0.28 * Math.sin(u * 17 + salt) + 0.12 * Math.sin(u * 61 + salt) + 0.2 * chance(i, salt);
        ctx.quadraticCurveTo(((i - 0.5) / n) * w, far - (y + 0.12) * high, u * w, far - y * high);
      }
      ctx.lineTo(w, far);
      ctx.fill();
    }
    // Mist at their feet.
    const mist = ctx.createLinearGradient(0, far - 0.1 * h, 0, far);
    mist.addColorStop(0, `${SKIES[hour][5]}00`);
    mist.addColorStop(1, `${SKIES[hour][5]}a0`);
    ctx.fillStyle = mist;
    ctx.fillRect(0, far - 0.1 * h, w, 0.1 * h);
    const floor = ctx.createLinearGradient(0, far, 0, h);
    const [near, deep] =
      hour === 'night'
        ? ['#6f5a4c', '#231b1f']
        : hour === 'dawn'
          ? ['#b99a78', '#4d3a33']
          : ['#f0d3a2', '#8c6a4c'];
    floor.addColorStop(0, near);
    floor.addColorStop(1, deep);
    ctx.fillStyle = floor;
    ctx.fillRect(0, far, w, h - far);
    // Nothing at the sides and in the corners.
    ctx.globalCompositeOperation = 'destination-in';
    const sides = ctx.createLinearGradient(0, 0, w, 0);
    for (const [at, a] of [
      [0, 0],
      [0.08, 0.7],
      [0.17, 1],
      [0.83, 1],
      [0.92, 0.7],
      [1, 0],
    ] as const)
      sides.addColorStop(at, `rgba(0, 0, 0, ${String(a)})`);
    ctx.fillStyle = sides;
    ctx.fillRect(0, 0, w, h);
    const ends = ctx.createLinearGradient(0, 0, 0, h);
    ends.addColorStop(0, 'rgba(0, 0, 0, 0.1)');
    ends.addColorStop(0.3, '#000');
    ends.addColorStop(0.94, '#000');
    ends.addColorStop(1, 'rgba(0, 0, 0, 0.15)');
    ctx.fillStyle = ends;
    ctx.fillRect(0, 0, w, h);
  });

/** A long thin cloud, lit from below by the sun to come. */
const cloud = (salt: number): HTMLCanvasElement =>
  once(`cloud ${String(salt)}`, 512, 96, (ctx) => {
    for (let i = 0; i < 46; i++) {
      const u = chance(i, salt);
      const x = 40 + 432 * u;
      const y = 48 + (chance(i, salt + 1) - 0.5) * 34 * Math.sin(u * Math.PI);
      const r = (14 + 46 * chance(i, salt + 2)) * (0.35 + Math.sin(u * Math.PI));
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, 0.16);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      const warm = y > 50;
      g.addColorStop(0, warm ? 'rgba(255, 206, 140, 0.34)' : 'rgba(214, 208, 210, 0.24)');
      g.addColorStop(1, warm ? 'rgba(255, 190, 120, 0)' : 'rgba(200, 200, 210, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(-r, -r, 2 * r, 2 * r);
      ctx.restore();
    }
  });

/** Light that falls in a shaft: strongest at its foot. */
const shaft = (): HTMLCanvasElement =>
  once('shaft', 64, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    for (let i = 0; i <= 8; i++)
      g.addColorStop(i / 8, `rgba(255, 226, 160, ${String(Math.sin((i / 8) * Math.PI) ** 2 * 0.8)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
    ctx.globalCompositeOperation = 'destination-in';
    const up = ctx.createLinearGradient(0, 0, 0, 256);
    up.addColorStop(0, 'rgba(0, 0, 0, 0)');
    up.addColorStop(0.8, '#000');
    up.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = up;
    ctx.fillRect(0, 0, 64, 256);
  });

/** The sun's slow rays, broad and narrow. */
const rays = (): HTMLCanvasElement =>
  once('rays', 1024, 1024, (ctx) => {
    ctx.translate(512, 512);
    const g = ctx.createRadialGradient(0, 0, 40, 0, 0, 512);
    g.addColorStop(0, 'rgba(255, 236, 178, 0.85)');
    g.addColorStop(0.4, 'rgba(255, 220, 140, 0.34)');
    g.addColorStop(1, 'rgba(255, 205, 110, 0)');
    ctx.fillStyle = g;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * 2 * Math.PI + chance(i, 61) * 0.12;
      const half = 0.022 + 0.05 * chance(i, 62);
      for (const wide of [1, 0.6, 0.3]) {
        ctx.globalAlpha = 0.34;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 512, a - half * wide, a + half * wide);
        ctx.fill();
      }
    }
  });

/** A small clay lamp alight. */
const diya = (): HTMLCanvasElement =>
  once('diya', 64, 80, (ctx) => {
    glow(ctx, '#ff9a2e', 32, 42, 32, 0.75);
    const g = ctx.createLinearGradient(14, 58, 50, 74);
    g.addColorStop(0, '#e79a52');
    g.addColorStop(1, '#5a2510');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(14, 58);
    ctx.quadraticCurveTo(18, 75, 32, 75);
    ctx.quadraticCurveTo(46, 75, 50, 57);
    ctx.quadraticCurveTo(32, 64, 14, 58);
    ctx.fill();
    for (const [k, color] of [
      [1, '#ffa02e'],
      [0.6, '#fff3cc'],
    ] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(32, 60 - 36 * k);
      ctx.bezierCurveTo(34 + 10 * k, 60 - 18 * k, 32 + 9 * k, 60, 32, 60);
      ctx.bezierCurveTo(32 - 9 * k, 60, 30 - 10 * k, 60 - 18 * k, 32, 60 - 36 * k);
      ctx.fill();
    }
  });

const MARIGOLDS = [
  ['#ffd45a', '#f08a12'],
  ['#ffb63a', '#e0640c'],
  ['#ffe27a', '#f5a51e'],
] as const;
/** A marigold petal, in one of three golds. */
const marigold = (n: number): HTMLCanvasElement =>
  once(`marigold ${String(n)}`, 40, 40, (ctx) => {
    const g = ctx.createLinearGradient(8, 6, 30, 36);
    const [light, deep] = MARIGOLDS[n] ?? MARIGOLDS[0];
    g.addColorStop(0, light);
    g.addColorStop(1, deep);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(20, 38);
    ctx.bezierCurveTo(13, 30, 8, 18, 12, 7);
    ctx.quadraticCurveTo(14, 4, 16, 6);
    ctx.quadraticCurveTo(19, 1, 22, 5);
    ctx.quadraticCurveTo(26, 2, 28, 8);
    ctx.bezierCurveTo(31, 18, 27, 30, 20, 38);
    ctx.fill();
    // The fold along it, dark on one side and light on the other.
    for (const [side, color] of [
      [1.2, 'rgba(255, 246, 190, 0.5)'],
      [-1.2, 'rgba(150, 56, 0, 0.42)'],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(20, 35);
      ctx.quadraticCurveTo(17 + side, 22, 20 + side, 9);
      ctx.stroke();
    }
  });

/** The lamps of the hall in the order they light: from the ends to the middle, left then right. */
const LAMPS = [...BAYS].reverse().flatMap((b) => (b.x === 0 ? [b] : [{ ...b, x: -b.x }, b]));
/** The little lamps of the end: down the steps from the door, out along the plinth, then before it on the floor. */
const DIYAS = (() => {
  const all: { x: number; y: number; size: number; at: number }[] = [];
  const line = (
    y: number,
    from: number,
    to: number,
    step: number,
    size: number,
    at: (x: number) => number,
  ): void => {
    const n = Math.round((to - from) / step);
    for (let i = 0; i <= n; i++) {
      const x = mix(from, to, i / n);
      all.push({ x, y, size, at: at(Math.abs(x)) });
    }
  };
  for (let i = STEPS - 1; i >= 0; i--) {
    const y = ((i + 0.66) * FLOOR) / STEPS;
    const half = stepWide(y) - 12;
    line(y, -half, half, 25, mix(27, 20, i / STEPS), (x) => 500 + (STEPS - i) * 75 + x * 1.1);
  }
  for (const s of [-1, 1]) line(FLOOR, s * 288, s * 782, s * 26, 21, (x) => 500 + (x - 288) * 1.9);
  line(-16, -790, 790, 44, 34, (x) => 1300 + x * 1.1);
  return all;
})();
const FIRST_ARCH = LAYINGS.findIndex((l) => l.plane === 'front' && l.x0 === 0 && l.y1 > 330);

/** The layings that are there from the start: the plinth's lowest course. */
const THERE = 6;
/** When each laying is down, in ms before zero: evenly through the time, the last one ten seconds before. */
const landsAt = (i: number, total: number): number =>
  10000 + Math.max(0, total - 10000) * (1 - Math.max(0, i + 1 - THERE) / (LAYINGS.length - THERE));

/** The flag on the wind, light and shade running through its folds; its fly is cut to two points. */
function flag(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, out: number, t: number): void {
  const n = 26;
  const long = 178 * k * out;
  const edge = (i: number, low: boolean): [number, number] => {
    const u = i / n;
    const wave = Math.sin(t / 210 - u * 7.5) * 10 * u ** 0.8 + Math.sin(t / 130 - u * 13) * 3 * u;
    const half = mix(33, 23, u);
    return [x + u * long, y + (wave + 30 + (low ? half : -half) + (1 - out) * 46 * u) * k];
  };
  const notch = (i: number): number => 0.5 * unit((i / n - 0.8) / 0.2);
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [edge(i, false), edge(i + 1, false), edge(i + 1, true), edge(i, true)];
    const slope = (b[1] - a[1]) / Math.max(0.5, b[0] - a[0]);
    const light = unit(0.55 - slope * 0.9);
    ctx.fillStyle = `rgb(${String(Math.round(mix(206, 255, light)))}, ${String(Math.round(mix(84, 172, light)))}, ${String(Math.round(mix(10, 52, light)))})`;
    for (const [p, q, o, e] of [
      [a, b, c, d],
      [d, c, b, a],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(...p);
      ctx.lineTo(q[0] + 0.7, q[1]);
      ctx.lineTo(q[0] + 0.7, mix(q[1], o[1], 0.52 - notch(i + 1)));
      ctx.lineTo(p[0], mix(p[1], e[1], 0.52 - notch(i)));
      ctx.fill();
    }
  }
  ctx.strokeStyle = '#ffe49a';
  ctx.lineWidth = Math.max(0.8, 2.6 * k);
  ctx.beginPath();
  for (const low of [false, true]) {
    ctx.moveTo(...edge(0, low));
    for (let i = 1; i <= n; i++) ctx.lineTo(...edge(i, low));
  }
  ctx.stroke();
}

export const mandir: DrawShow = (ctx, f) => {
  const { w, h, numbers: box } = f;
  const past = f.past ?? -1;
  const done = f.past !== null;
  const endless = f.left === null;
  const left = f.left ?? 0;
  const total = f.share > 0 && f.left !== null ? f.left / f.share : 0;
  const grown = endless || done ? 1 : 1 - f.share;
  const t = f.t;

  // Where it stands: as large as there is room under a label, on the ground; in a tall picture under the numbers.
  const label = (box.y + box.h / 2) / h > 0.525;
  const k = Math.round(Math.min(w / 1640, (h * (label ? 0.79 : 0.92)) / 1000) * 512) / 512;
  const above = { ...box, h: Math.min(box.h * 0.66, box.w * 0.5) };
  const ground = Math.round(Math.min(h * 0.955, above.y + above.h + 1060 * k));
  const cx = Math.round(w / 2);
  const top = ground - (NECK + CROWN) * k;
  const X = (x: number): number => cx + x * k;
  const Y = (y: number): number => ground - y * k;
  const yard = yardOf(k);

  // How far it is: stones down, the light of the day, the pieces of the crown.
  let n = LAYINGS.length;
  if (!done && !endless) {
    n = 0;
    while (n < LAYINGS.length && landsAt(n, total) >= left) n++;
  }
  const rise = done ? smooth(unit(past / 1700)) : 0;
  const daylight = endless ? 0.62 : Math.round(mix(0.42 * grown ** 1.4, 1, rise) * 48) / 48;
  build(yard, k, n, daylight);
  const last = f.left !== null && f.left <= 10000 && !done;
  const pieces = done || endless ? 10 : last ? Math.min(10, 11 - Math.ceil(left / 1000)) : 0;

  // The sky from night to dawn, then sunrise.
  const far = Math.round(ground - 30 * k);
  ctx.drawImage(sky('night', w, h, far), 0, 0, w, h);
  ctx.globalAlpha = endless ? 0.75 : smooth(grown) * 0.8;
  ctx.drawImage(sky('dawn', w, h, far), 0, 0, w, h);
  if (rise > 0) {
    ctx.globalAlpha = rise;
    ctx.drawImage(sky('sunrise', w, h, far), 0, 0, w, h);
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 9; i++) {
    const long = w * (0.24 + 0.3 * chance(i, 71));
    const x = ((chance(i, 72) + t / (260000 + 90000 * chance(i, 73))) % 1.4) * w - long * 0.7;
    // It is gone before it comes to a side of the picture.
    const inside = smooth(unit((Math.min(x, w - x - long) + long * 0.2) / (w * 0.14)));
    ctx.globalAlpha = (0.4 + 0.5 * chance(i, 74)) * mix(0.55, 1, grown) * inside;
    ctx.drawImage(cloud(i % 3), x, h * (0.05 + 0.5 * chance(i, 75)), long, long * 0.17);
  }
  ctx.globalAlpha = 1;

  // The sun, up behind the great shikhar, its rays turning slowly.
  if (rise > 0) {
    const sy = Y(mix(560, NECK + 62, settle(past / 2600)));
    const turn = past / 14000;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, far);
    ctx.clip();
    for (const [way, size, a] of [
      [1, 1.5, 0.95],
      [-0.7, 1.15, 0.7],
    ] as const) {
      ctx.save();
      ctx.translate(cx, sy);
      ctx.rotate(turn * way + way);
      ctx.globalAlpha = a * rise;
      const r = 700 * k * size;
      ctx.drawImage(rays(), -r, -r, 2 * r, 2 * r);
      ctx.restore();
    }
    ctx.restore();
    glow(ctx, '#ffd06a', cx, sy, 520 * k, 0.85 * rise);
    glow(ctx, '#fff0c0', cx, sy, 250 * k, rise);
  }

  birds(ctx, f, w, h);

  // The whole shape in gold lines, light going over it.
  if (n < LAYINGS.length || pieces < 10) {
    const lines = yard.lines;
    const strips = 30;
    const wide = lines.width / strips;
    for (let i = 0; i < strips; i++) {
      const wave = Math.sin(i * 0.36 - t / 1500) ** 8;
      ctx.globalAlpha = 0.34 + 0.5 * wave;
      const [a, b] = [Math.round(i * wide), Math.round((i + 1) * wide)];
      ctx.drawImage(
        lines,
        a,
        0,
        b - a,
        lines.height,
        cx - lines.width / 2 + a,
        ground - Math.round(LINES_TOP * k),
        b - a,
        lines.height,
      );
    }
    ctx.globalAlpha = 1;
  }

  // The building, far to near: what is laid, then what comes down to it and what has just come.
  const plane = (p: Plane): void => {
    const c = yard.built[p];
    const py = ground - Math.round(PLANES[p].top * k);
    ctx.drawImage(c, cx - c.width / 2, py);
    if (done || endless) return;
    LAYINGS.forEach((l, i) => {
      if (l.plane !== p) return;
      const age = landsAt(i, total) - left;
      if (age < -FALL || age > SHINE || total <= 10000) return;
      for (const [x, y, sw, sh] of stones(l, k, c.width)) {
        const dx = cx - c.width / 2 + x;
        if (age < 0) {
          const q = 1 + age / FALL;
          const up = 330 * k * (1 - q) ** 2.3;
          ctx.globalAlpha = 0.6 * Math.sin(q * Math.PI) ** 0.8;
          ctx.drawImage(shaft(), dx - sw * 0.2, py + y - up - 330 * k, sw * 1.4, 330 * k + sh * 0.5);
          ctx.globalAlpha = smooth(unit(q * 2.6));
          ctx.drawImage(yard.day[p], x, y, sw, sh, dx, py + y - up, sw, sh);
        } else {
          const fade = 1 - age / SHINE;
          ctx.globalAlpha = fade * (1 - yard.light);
          ctx.drawImage(yard.day[p], x, y, sw, sh, dx, py + y, sw, sh);
          ctx.globalAlpha = fade ** 0.7;
          const ly = Math.round(LINES_TOP * k) - Math.round(PLANES[p].top * k) + y;
          ctx.drawImage(yard.lines, x + (yard.lines.width - c.width) / 2, ly, sw, sh, dx, py + y, sw, sh);
          dust(ctx, i + x, dx, py + y + sh, sw, k, age / 1500);
        }
      }
    });
    ctx.globalAlpha = 1;
  };
  plane('back');
  crownOf(ctx, f, yard, k, cx, Y(NECK - 2), pieces, last, daylight, label ? h * 0.155 : -Infinity);
  plane('middle');
  // The deep of the hall comes with its roof; in the last minute its lamps, one by one.
  const roofed = smooth(between(n, FIRST_ARCH, FIRST_ARCH + 14));
  const iy = ground - Math.round(400 * k);
  if (roofed > 0) {
    ctx.globalAlpha = roofed;
    ctx.drawImage(yard.inside, cx - yard.inside.width / 2, iy);
  }
  const lamps = LAMPS.map((b, i) => {
    const on = done || endless ? 1 : smooth(unit((58000 - i * 3200 - left) / 1100));
    return { ...b, on: on * roofed, lick: 1 + 0.05 * Math.sin(t / 170 + i * 3) * Math.sin(t / 260 + i) };
  });
  for (const b of lamps) {
    if (b.on <= 0) continue;
    const [from, to] = b.x === 0 ? [-b.to, b.to] : b.x < 0 ? [-b.to, -b.from] : [b.from, b.to];
    const sx = Math.round(yard.lamplight.width / 2 + from * k);
    const sw = Math.round(yard.lamplight.width / 2 + to * k) - sx;
    ctx.globalAlpha = b.on * unit(0.92 * b.lick);
    ctx.drawImage(
      yard.lamplight,
      sx,
      0,
      sw,
      yard.lamplight.height,
      cx - yard.lamplight.width / 2 + sx,
      iy,
      sw,
      yard.lamplight.height,
    );
  }
  ctx.globalAlpha = 1;
  plane('front');
  for (const b of lamps) {
    if (b.on <= 0) continue;
    const y = Y(mix(FLOOR, b.top, LAMP_AT));
    ctx.strokeStyle = 'rgba(255, 206, 120, 0.7)';
    ctx.lineWidth = Math.max(0.6, 1.4 * k);
    ctx.beginPath();
    ctx.moveTo(X(b.x), Y(b.top - 40));
    ctx.lineTo(X(b.x), y);
    ctx.stroke();
    glow(ctx, '#ff9f38', X(b.x), y, (46 + b.w * 0.55) * k * b.lick, 0.55 * b.on);
    const size = 34 * k;
    ctx.globalAlpha = b.on;
    ctx.drawImage(diya(), X(b.x) - size * 0.5, y - size * 0.72, size, size * 1.25);
    ctx.globalAlpha = 1;
  }
  plane('steps');

  if (done || endless) end(ctx, f, k, X, Y, done ? past : Infinity, label);

  if (done && f.text === '') drawQuiet(ctx, f, '#1c1016', 0.62 * smooth(unit(past / 500)));

  // The numbers in the sky before it; in the last ten seconds one number alone; at zero it goes up into the light.
  const metal = metalFor(f, METALS.gold);
  const arrive = (p: number) => ({
    dy: -0.09 * (1 - settle(p * 1.5)),
    alpha: smooth(unit(p * 3.2 - 0.3)),
    scale: mix(1.05, 1, settle(p * 1.4)),
  });
  const leave = (p: number) => ({ dy: 0.03 * p, alpha: 1 - smooth(p), scale: mix(1, 0.96, p) });
  const bottom = top > box.y + box.h * 0.5 ? top - 14 * k : box.y + box.h * 1.04;
  const alone = { ...box, h: bottom - box.y };
  const second = Math.ceil(left / 1000);
  const away = f.text === '' ? 240 : 560;
  if (last && second === 10) {
    const gone = smooth(unit(f.since / 110));
    ctx.globalAlpha = 1 - gone;
    if (gone < 1) drawCarved(ctx, { ...f, text: f.was, since: Infinity }, above, metal, arrive, leave);
    ctx.globalAlpha = smooth(unit((f.since - 30) / 95));
    drawCarved(ctx, { ...f, text: '10', since: Infinity }, alone, metal, arrive, leave);
  } else if (last)
    drawCarved(ctx, { ...f, text: String(second), was: String(second + 1) }, alone, metal, arrive, leave);
  else if (!done) drawCarved(ctx, f, above, metal, arrive, leave);
  else if (past < away) {
    ctx.globalAlpha = 1 - smooth(past / away);
    drawCarved(
      ctx,
      { ...f, text: '1', since: Infinity },
      { ...alone, y: alone.y - box.h * 0.22 * (past / away) ** 1.6 },
      metal,
      arrive,
      leave,
    );
  } else {
    ctx.globalAlpha = smooth(unit((past - END_MS + 600) / 600));
    drawCarved(ctx, f, above, metal, arrive, leave);
  }
  ctx.globalAlpha = 1;
};

/** A few birds, far off, on their slow way over the sky. */
function birds(ctx: CanvasRenderingContext2D, f: ShowFrame, w: number, h: number): void {
  ctx.strokeStyle = 'rgba(22, 28, 44, 0.72)';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(0.7, h * 0.0021);
  ctx.beginPath();
  for (let i = 0; i < 13; i++) {
    const flock = i < 8 ? 0 : 1;
    const way = ((f.t / (flock === 0 ? 74000 : 98000) + (flock === 0 ? 0.16 : 0.62)) % 1) * 1.3 - 0.15;
    const place = i - (flock === 0 ? 0 : 8);
    const x = w * (way - Math.ceil(place / 2) * 0.017) + Math.sin(f.t / 1900 + i) * w * 0.003;
    const y =
      h *
        ((flock === 0 ? 0.17 : 0.27) -
          way * 0.05 +
          (place % 2 === 0 ? 1 : -1) * Math.ceil(place / 2) * 0.012) +
      Math.sin(f.t / 1300 + i * 2) * h * 0.004;
    const span = h * (flock === 0 ? 0.0125 : 0.0085);
    const beat = Math.sin(f.t / (150 + 14 * (i % 4)) + i * 1.9);
    const tip = y - span * (0.25 + 0.55 * beat);
    ctx.moveTo(x - span, tip);
    ctx.quadraticCurveTo(x - span * 0.45, y - span * 0.42, x, y);
    ctx.quadraticCurveTo(x + span * 0.45, y - span * 0.42, x + span, tip);
  }
  ctx.stroke();
}

/** The breath of dust a stone sends to both sides as it settles; `p` 0 to 1. */
function dust(
  ctx: CanvasRenderingContext2D,
  salt: number,
  x: number,
  y: number,
  wide: number,
  k: number,
  p: number,
): void {
  if (p <= 0 || p >= 1) return;
  for (let i = 0; i < 8; i++) {
    const s = i % 2 === 0 ? -1 : 1;
    const out = (12 + 34 * chance(i, salt)) * settle(p) * k;
    glow(
      ctx,
      '#e6d2b4',
      x + wide * (s < 0 ? 0.12 : 0.88) + s * out,
      y - 8 * k * p * chance(i, salt + 1),
      (7 + 16 * p + 8 * chance(i, salt + 2)) * k,
      0.3 * (1 - p) ** 1.4,
    );
  }
}

/** The great crown: the pieces that are down, the one that comes with this second, and the ring of light it sends out. */
function crownOf(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  yard: Yard,
  k: number,
  cx: number,
  y: number,
  pieces: number,
  last: boolean,
  light: number,
  /** Where the label above ends: nothing comes down through it. */
  under: number,
): void {
  if (pieces === 0) return;
  const c = yard.crown;
  const foot = Math.round((CROWN + 6) * k);
  const mid = c.width / 2;
  const half = Math.round(104 * k);
  const oy = Math.round(y) - foot;
  const part = (from: number, to: number, up: number, a: number): void => {
    const [sy, sh] = [foot - Math.round(to * k), Math.round(to * k) - Math.round(from * k)];
    for (const [pic, by] of [
      [yard.crownDusk, 1],
      [c, Math.max(0.35, light)],
    ] as const) {
      ctx.globalAlpha = a * by;
      ctx.drawImage(pic, mid - half, sy, 2 * half, sh, cx - half, oy + sy - up, 2 * half, sh);
    }
    ctx.globalAlpha = 1;
  };
  const since = last && Number.isFinite(f.since) ? f.since : 1000;
  const p = unit(since / 520);
  const down = p >= 1 ? pieces : pieces - 1;
  if (down > 0) part(PIECES[0] ?? 0, PIECES[down] ?? 0, 0, 1);
  if (p < 1) {
    const [from, to] = [PIECES[pieces - 1] ?? 0, PIECES[pieces] ?? 0];
    const up = mix(30, 150, unit((y - to * k - under) / (150 * k))) * k * (1 - p) ** 2.2;
    ctx.globalAlpha = 0.8 * Math.sin(p * Math.PI);
    const foot = y - to * k - up + 20 * k;
    const long = Math.min(260 * k, foot - under);
    if (long > 0) ctx.drawImage(shaft(), cx - 70 * k, foot - long, 140 * k, long);
    part(from, to, up, smooth(unit(p * 3)));
  } else if (last) {
    // It is home: gold runs over its carving, and light goes out from it.
    const q = unit((since - 520) / 480);
    const at = y - mix(PIECES[pieces - 1] ?? 0, PIECES[pieces] ?? 0, 0.5) * k;
    glow(ctx, '#ffdc8a', cx, at, (90 + 60 * q) * k, 0.55 * (1 - q));
    ctx.globalAlpha = 0.8 * (1 - q) ** 1.5;
    ctx.strokeStyle = '#ffe3a0';
    ctx.lineWidth = Math.max(0.8, 3.4 * k * (1 - q));
    ctx.beginPath();
    ctx.ellipse(cx, at, (90 + 170 * settle(q)) * k, (22 + 42 * settle(q)) * k, 0, 0, 7);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

/** Zero, and what it leaves standing: the kalash alight, the flag up and flying, lamps down the steps, marigolds. */
function end(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  k: number,
  X: (x: number) => number,
  Y: (y: number) => number,
  past: number,
  label: boolean,
): void {
  const { t, w, h } = f;
  const pole = settle(unit((past - 200) / 800));
  if (pole > 0) {
    const [x, foot] = [X(74), Y(NECK + 8)];
    const tall = (CROWN - 4) * k * pole;
    const g = ctx.createLinearGradient(x - 3 * k, 0, x + 3 * k, 0);
    ['#7a4a10', '#fff0b8', '#a8691a'].forEach((c, i) => {
      g.addColorStop(i / 2, c);
    });
    ctx.fillStyle = g;
    ctx.fillRect(x - 2.6 * k, foot - tall, 5.2 * k, tall);
    ctx.fillStyle = '#ffe08a';
    ctx.beginPath();
    ctx.arc(x, foot - tall, 5 * k, 0, 7);
    ctx.fill();
    const out = smooth(unit((past - 800) / 1000));
    if (out > 0) flag(ctx, x + 2 * k, foot - tall + 4 * k, k, out, t);
  }
  // The kalash takes the light.
  const shine = settle(past / 420) * mix(1, 0.6, unit((past - 700) / 1500)) * (1 + 0.08 * Math.sin(t / 500));
  const [kx, ky] = [X(-13), Y(NECK + 142)];
  ctx.globalCompositeOperation = 'lighter';
  // Under a label its light is kept from the words.
  glow(ctx, '#ffd879', kx, ky, (label ? 84 : 120) * k * shine, 0.8 * shine);
  for (const [long, thin] of [
    [190, 7],
    [7, label ? 80 : 150],
  ] as const) {
    ctx.globalAlpha = 0.8 * shine;
    ctx.drawImage(
      glint(),
      kx - long * k * shine,
      ky - thin * k * shine,
      2 * long * k * shine,
      2 * thin * k * shine,
    );
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  // What so many lamps throw up on the stone.
  glow(ctx, '#ff9d3a', X(0), Y(40), 520 * k, 0.34 * smooth(unit((past - 700) / 1500)));
  for (const [i, d] of DIYAS.entries()) {
    const on = unit((past - d.at) / 260);
    if (on <= 0) continue;
    const size = d.size * k * (0.6 + 0.4 * on);
    const lick = 1 + 0.08 * Math.sin(t / 120 + i * 2.7);
    ctx.globalAlpha = on;
    ctx.drawImage(diya(), X(d.x) - size / 2, Y(d.y) - size * 1.15 * lick, size, size * 1.25 * lick);
  }
  // Marigold petals, each on its own swaying way down; they keep coming, fewer.
  for (let i = 0; i < 110; i++) {
    const long = 4200 + 3200 * chance(i, 81);
    const from = 350 + 2600 * chance(i, 82);
    const age = Number.isFinite(past) ? past - from : t + long * chance(i, 82);
    if (age < 0 || (i % 3 !== 0 && age > long)) continue;
    const p = (age % long) / long;
    const size = h * (0.009 + 0.012 * chance(i, 83));
    const x = w * (0.04 + 0.92 * chance(i, 84)) + Math.sin(age / 640 + i) * h * 0.03;
    // Those in the middle come out from under the label, not through its words.
    const y = mix(-size, h + size, p);
    const seen = label && Math.abs(x - w / 2) < w * 0.3 ? between(y, h * 0.14, h * 0.22) : 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(age / (500 + 500 * chance(i, 85)) + i);
    ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(age / (260 + 200 * chance(i, 86)) + i)));
    ctx.globalAlpha = unit(p * 12) * unit((1 - p) * 8) * seen;
    ctx.drawImage(marigold(i % 3), -size, -size, 2 * size, 2 * size);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/** A thread of light, for the glint on the gold. */
const glint = (): HTMLCanvasElement =>
  once('glint', 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, '#fffbe8');
    g.addColorStop(0.2, 'rgba(255, 236, 170, 0.8)');
    g.addColorStop(1, 'rgba(255, 210, 110, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
