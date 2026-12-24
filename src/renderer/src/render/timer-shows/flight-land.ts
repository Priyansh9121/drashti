import { ART, lit, tinted } from './flight-pictures';
import { AIR } from './flight-sky';
import { coming, hueAt, LONG, river, type Way, WIDE } from './flight-way';
import { bench, between, chance, mix, picture, smooth, unit } from './kit';
import { spark } from './matter';

/*
 * The land of the flight to sunrise (alpha.31): the valley's floor laid down line by line as the eye has it, with its
 * river open to the sky's light beneath; mountains at its sides, each behind so much air; mist between them, and the
 * lamps of the villages.
 */

type Ctx = CanvasRenderingContext2D;

/** Beyond this far the air is all there is. */
const FAR = 34;
/** The floor's picture made smaller for what is far, again and again: half as high, and as much narrower as it is seen. */
const LEVELS = 6;
function floorAt(level: number): CanvasImageSource & { width: number; height: number } {
  if (level === 0) return ART.ground;
  const from = ART.ground;
  const w = from.width / Math.SQRT2 ** level;
  const h = from.height / 2 ** level;
  return picture(`flight floor ${String(level)} ${String(from.width)}`, w, h, (ctx, wide, high) => {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(floorAt(level - 1), 0, 0, wide, high);
  });
}

/** The dark that lies on the land, from the night to the sun: blue, for the sky alone lights it until then. */
const SHADE = [
  [0, '#050b20'],
  [0.5, '#101d42'],
  [1, '#263056'],
  [2, '#7a4a20'],
] as const;

/** Over what was drawn on a sheet so far, its colour and how much of it. */
function veil(on: Ctx, ink: string | CanvasGradient, y: number, high: number): void {
  on.globalCompositeOperation = 'source-atop';
  on.fillStyle = ink;
  // Its leaning edges too.
  on.fillRect(-0.1 * on.canvas.width, y, 1.2 * on.canvas.width, high);
  on.globalCompositeOperation = 'source-over';
}

/** The sheet the land is laid together on: larger than the picture, which leans. */
const ROOM = 0.03;
function sheetFor({ w, h }: Way): Ctx | null {
  const on = bench('flight', Math.round(w * (1 + 2 * ROOM)), Math.round(h * (1 + 2 * ROOM)));
  on?.setTransform(1, 0, 0, 1, Math.round(w * ROOM), Math.round(h * ROOM));
  return on;
}
const laid = (ctx: Ctx, on: Ctx, { w, h }: Way, a: number): void => {
  ctx.globalAlpha = a;
  ctx.drawImage(on.canvas, -Math.round(w * ROOM), -Math.round(h * ROOM));
  ctx.globalAlpha = 1;
};

/** The valley's floor. `flood`: how far the sun's light has come over it, from the horizon (0) to the eye (1). */
export function layFloor(ctx: Ctx, way: Way, hour: number, flood: number, a: number): void {
  const on = sheetFor(way);
  if (!on) return;
  const { w, h, horizon, up, along, aside, near } = way;
  const from = Math.max(1, Math.floor((up * near) / FAR));
  const top = Math.round(horizon);
  const to = Math.ceil(h * (1 + ROOM)) - top;
  const middle = w / 2;
  on.fillStyle = '#4a4432';
  on.fillRect(-0.05 * w, top, 1.1 * w, from + 1);
  // Woods beyond its sides, where the mountains stand.
  on.fillStyle = '#2c2a1c';
  for (const side of [-1, 1]) {
    const edge = middle + (side * (WIDE / 2 - 0.1) - aside) * (to / up);
    const out = side < 0 ? -0.05 * w : 1.05 * w;
    on.beginPath();
    on.moveTo(middle, top);
    on.lineTo(edge, top + to);
    on.lineTo(side < 0 ? Math.min(out, edge) : Math.max(out, edge), top + to);
    on.lineTo(out, top);
    on.fill();
  }
  const floors = Array.from({ length: LEVELS + 1 }, (_, level) => floorAt(level));
  // Near the eye two lines of a large picture are as good as one: they show less than one line of the floor's.
  for (let y = from, thick = 1; y < to; y += thick) {
    thick = h > 700 && y > 0.09 * h ? 2 : 1;
    const far = (up * near) / (y + thick / 2);
    // How many rows of the picture lie in this one.
    const rows = ((thick * far * far) / (up * near) / LONG) * ART.ground.height;
    const level = Math.max(0, Math.min(LEVELS, Math.round(Math.log2(rows / thick))));
    const floor = floors[level] ?? ART.ground;
    const deep = Math.min(floor.height, Math.max(0.5, rows / 2 ** level));
    const at = (1 - (((along + far) / LONG) % 1)) * floor.height - deep / 2;
    const k = near / far;
    on.drawImage(
      floor,
      0,
      Math.max(0, Math.min(floor.height - deep, at)),
      floor.width,
      deep,
      middle - (WIDE / 2 + aside) * k,
      top + y,
      WIDE * k,
      thick,
    );
  }
  // The dark on it, less with the dawn; the sun's light comes over it from the horizon to the eye.
  const dark = mix(0.8, 0.56, smooth(unit(hour)));
  const down = on.createLinearGradient(0, top, 0, h);
  for (let i = 0; i <= 8; i++) {
    const lit = smooth(unit(flood * 1.8 - 0.8 * (i / 8)));
    down.addColorStop(i / 8, hueAt(SHADE, Math.min(1, hour), dark * mix(1, 0.1, lit)));
  }
  veil(on, down, top, to);
  // Air before what is far.
  const air = on.createLinearGradient(0, top, 0, top + 0.62 * h);
  for (let i = 0; i <= 10; i++) {
    const y = Math.max(from, (i / 10) ** 1.8 * 0.62 * h);
    air.addColorStop((i / 10) ** 1.8, hueAt(AIR, hour, hazeAt((up * near) / y)));
  }
  veil(on, air, top, to);
  laid(ctx, on, way, a);
}
/** How much of what is so far away is lost in the air. */
const hazeAt = (far: number): number => unit(1.04 * (1 - Math.exp(-((far / 17) ** 1.5))));

/** Where the villages lie: across, along, and how large (blender/flight/ground.py). */
const VILLAGES = [
  [-3.3, 2.6, 34],
  [3.9, 6.4, 30],
  [-2.7, 10.6, 26],
  [2.0, 14.4, 38],
  [-4.4, 17.4, 24],
  [3.6, 21.0, 30],
] as const;
/** Lamps in their windows, until it is light; and what glitters on the river. */
export function layLamps(ctx: Ctx, way: Way, t: number, a: number, sun: number): void {
  const { w, horizon, up, along, aside, near, h, dawn } = way;
  const on = a * (1 - smooth(unit((dawn - 0.62) / 0.38)));
  ctx.globalCompositeOperation = 'lighter';
  const put = (x: number, far: number, r: number, seen: number, made: HTMLCanvasElement, flat = 1): void => {
    if (far < 1.5 || seen < 0.01) return;
    const k = near / far;
    const [px, py] = [w / 2 + (x - aside) * k, horizon + up * k];
    if (px < -r || px > w + r || py > h + r) return;
    ctx.globalAlpha = unit(seen);
    ctx.drawImage(made, px - r, py - r * flat, 2 * r, 2 * r * flat);
  };
  const first = Math.floor(along / LONG);
  const [hearth, lamp, pale] = [spark('#ff9a3c'), spark('#ffb45a'), spark('#ffe2ae')];
  if (on > 0.01)
    for (const round of [1, 0])
      for (const [v, [x, y, many]] of VILLAGES.entries()) {
        const base = (first + round) * LONG + y - along;
        if (base > 27 || base < 1) continue;
        const clear = on * (1 - hazeAt(base)) ** 0.8;
        // The light of all of them together in the mist, then each lamp.
        put(x, base, (1.7 * near) / base, 0.75 * clear, hearth, 0.42);
        for (let i = 0; i < many; i++) {
          const n = v * 50 + i;
          const far = base + 0.9 * (chance(n, 201) + chance(n, 202) - 1);
          const own = 0.7 + 0.3 * Math.sin(t / (700 + 900 * chance(n, 205)) + n);
          put(
            x + 1.05 * (chance(n, 203) + chance(n, 204) - 1),
            far,
            Math.max(0.0034 * h, (0.062 * near) / far),
            clear * own * (0.65 + 0.5 * chance(n, 206)),
            chance(n, 207) < 0.75 ? lamp : pale,
          );
        }
      }
  // Glints on the water: many where the light comes from, few at one's feet.
  const glint = spark(sun > 0.3 ? '#fff0c4' : dawn > 0.55 ? '#ffd0a0' : '#dfe8ff');
  for (const { far, n } of coming(110, 30, along, 211)) {
    if (far < 2 || far > 22) continue;
    const twinkle = unit(Math.sin(t / (380 + 500 * chance(n, 212)) + n * 2.1)) ** 2;
    const x = river(along + far) + 0.5 * (chance(n, 213) - 0.5);
    const r = (0.1 + 0.12 * chance(n, 214)) * (near / far);
    put(x, far, r, a * twinkle * (1 - hazeAt(far)) * (0.5 + 0.5 * sun), glint, 0.16);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

const HILLS = ['one', 'two', 'three', 'two', 'one', 'three'] as const;
/** How wide the picture of a mountain is, in the land's lengths; its foot lies this share of its height above the edge. */
const BROAD = 15;
const FOOT = 0.03;
/** The mountains' lights and shades. */
const LIGHTS = [
  [0, '#8088a0'],
  [0.4, '#7a8096'],
  [0.7, '#96786e'],
  [1, '#e08f52'],
  [2, '#ffe2b0'],
] as const;
const SHADES = [
  [0, '#070f2a'],
  [0.5, '#0f1b40'],
  [1, '#18253e'],
  [2, '#2c2a30'],
] as const;
/** A mountain as light as the hour has it, on a sheet of its own. */
function hill(name: 'one' | 'two' | 'three' | 'range', hour: number): HTMLCanvasElement | null {
  const from = ART[name];
  const on = bench(`flight ${name}`, from.width, from.height);
  if (!on) return null;
  on.drawImage(from, 0, 0);
  tinted(on, from, [hueAt(LIGHTS, hour), hueAt(SHADES, hour)]);
  if (name === 'range') return on.canvas;
  // Its foot stands in the valley's mist.
  on.globalCompositeOperation = 'destination-out';
  const foot = on.createLinearGradient(0, from.height * 0.66, 0, from.height * 0.95);
  foot.addColorStop(0, 'rgba(0, 0, 0, 0)');
  foot.addColorStop(1, 'rgba(0, 0, 0, 1)');
  on.fillStyle = foot;
  on.fillRect(0, from.height * 0.6, from.width, from.height);
  return on.canvas;
}
/** So far down its picture lies the range's gap. */
const GAP = 0.79;
/** The range at the valley's end, the mountains at its sides from far to near, and mist before each. */
export function layMountains(ctx: Ctx, way: Way, hour: number, t: number, a: number): void {
  const on = sheetFor(way);
  if (!on) return;
  const { w, h, horizon, up, along, aside, near } = way;
  const broad = 1.3 * Math.max(w, 1.5 * h);
  const tall = (GAP * broad * ART.range.height) / ART.range.width;
  const range = hill('range', hour);
  // Its gap lies at the horizon: the sun comes up in it.
  if (range) {
    const { width, height } = range;
    on.drawImage(
      range,
      0,
      0,
      width,
      height * GAP,
      w / 2 - broad / 2 - aside * 0.012 * w,
      horizon - tall,
      broad,
      tall,
    );
  }
  const air = on.createLinearGradient(0, horizon - tall, 0, horizon);
  air.addColorStop(0, hueAt(AIR, hour, 0.12));
  air.addColorStop(0.6, hueAt(AIR, hour, 0.5));
  air.addColorStop(1, hueAt(AIR, hour, 0.98));
  veil(on, air, -ROOM * h, 1.1 * h);
  // The land's far edge goes over into it with nothing to see between them.
  const seam = on.createLinearGradient(0, horizon, 0, horizon + 0.07 * h);
  seam.addColorStop(0, hueAt(AIR, hour, 0.98));
  seam.addColorStop(1, hueAt(AIR, hour, 0));
  on.fillStyle = seam;
  on.fillRect(-0.05 * w, horizon - 1, 1.1 * w, 0.08 * h);
  const hills = new Map(HILLS.map((name) => [name, hill(name, hour)]));
  let before = 24;
  for (const { far, n } of coming(12, 45, along, 307)) {
    if (far > 33 || far < 3.6) continue;
    const k = near / far;
    const foot = horizon + up * k;
    // All that is farther has the air between them before it.
    const more = 0.62 * (1 - Math.exp(-Math.max(0, before - far) / 17));
    veil(on, hueAt(AIR, hour, more), -ROOM * h, foot + 0.1 * h);
    before = far;
    const wide = BROAD * k;
    for (const side of [-1, 1]) {
      const own = n * 2 + (side + 1) / 2;
      const x = side * (10.4 + 2.6 * chance(own, 311)) - aside;
      const middle = w / 2 + x * k;
      if (Math.abs(middle - w / 2) - wide / 2 > w * 0.54) continue;
      const made = hills.get(HILLS[own % HILLS.length] ?? 'one');
      if (!made) continue;
      const high = (wide * made.height) / made.width;
      const size = 0.86 + 0.3 * chance(own, 312);
      on.globalAlpha = smooth(between(far, 33, 26)) * smooth(between(far, 3.7, 5.4));
      on.save();
      on.translate(middle, foot + FOOT * high);
      on.scale(-side * size, size);
      on.drawImage(made, -wide / 2, -high, wide, high);
      on.restore();
    }
    on.globalAlpha = 1;
    mist(on, way, far, n, hour, t);
  }
  veil(on, hueAt(AIR, hour, hazeAt(before) * 0.6), -ROOM * h, 1.1 * h);
  laid(ctx, on, way, a);
}
/** The mist's lights and shades, by night and at dawn. */
const MIST = { night: ['#5a6c9e', '#1c2b58'], dawn: ['#a0722a', '#515a7c'] } as const;
const MISTS = ['tornHigh', 'bankHigh', 'heapHigh'] as const;
function mist(on: Ctx, way: Way, far: number, n: number, hour: number, t: number): void {
  const { w, horizon, up, aside, near } = way;
  const k = near / far;
  const pink = smooth(unit((hour - 0.4) / 0.45));
  for (const side of [-1, 1]) {
    const own = n * 2 + (side + 1) / 2;
    const x = side * (2.4 + 6 * chance(own, 321)) + 0.7 * Math.sin(t / 23_000 + own) - aside;
    const wide = (6 + 9 * chance(own, 322)) * k;
    const high = wide * (0.12 + 0.13 * chance(own, 323));
    const y = horizon + (up - 0.3) * k;
    const seen = (0.3 + 0.4 * chance(own, 324)) * smooth(between(far, 3.6, 8)) * smooth(between(far, 32, 22));
    const cloud = MISTS[own % MISTS.length] ?? MISTS[0];
    for (const [ink, share] of [
      [MIST.night, 1 - pink],
      [MIST.dawn, pink],
    ] as const) {
      if (share * seen < 0.01) continue;
      on.globalAlpha = seen * share;
      on.drawImage(lit(cloud, ink), w / 2 + x * k - wide / 2, y - high / 2, wide, high);
    }
  }
  on.globalAlpha = 1;
}
