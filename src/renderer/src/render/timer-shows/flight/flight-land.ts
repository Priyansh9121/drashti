import { ART, lit, tinted } from './flight-pictures';
import { AIR } from './flight-sky';
import { coming, hueAt, LONG, river, type Way, WIDE } from './flight-way';
import { bench, between, chance, mix, picture, smooth, staying, unit } from '../kit';
import { rough, shadeInto, spark } from '../others/matter';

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
  const w = Math.max(1, from.width / Math.SQRT2 ** level);
  const h = Math.max(1, from.height / 2 ** level);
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

/** Its sheet is wider than the picture, which leans, and as high as the floor ever is: the horizon is never above 0.39. */
const ROOM = 0.03;
const HIGH = 0.64 + ROOM;

/** The valley's floor. `flood`: how far the sun's light has come over it, from the horizon (0) to the eye (1). */
export function layFloor(ctx: Ctx, way: Way, hour: number, flood: number, a: number): void {
  const { w, h, horizon, up, along, aside, near } = way;
  const left = Math.round(w * ROOM);
  const on = bench('flight', w + 2 * left, Math.ceil(h * HIGH));
  if (!on) return;
  const from = Math.max(1, Math.floor((up * near) / FAR));
  const top = Math.round(horizon);
  const to = Math.ceil(h * (1 + ROOM)) - top;
  const middle = w / 2;
  on.setTransform(1, 0, 0, 1, left, -top);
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
  // Their sizes are read once: a canvas is slow to say them.
  const floors = Array.from({ length: LEVELS + 1 }, (_, level) => {
    const floor = floorAt(level);
    return { floor, width: floor.width, height: floor.height };
  });
  const tall = ART.ground.height;
  // Near the eye two and three lines of a large picture are as good as one: they show less than one of the floor's.
  for (let y = from, thick: number; y < to; y += thick) {
    thick = h < 700 || y < 0.09 * h ? 1 : y < 0.27 * h ? 2 : 3;
    const far = (up * near) / (y + thick / 2);
    // How many rows of the picture lie in this one.
    const rows = ((thick * far * far) / (up * near) / LONG) * tall;
    const level = Math.max(0, Math.min(LEVELS, Math.round(Math.log2(rows / thick))));
    const { floor, width, height } = floors[level] ?? {
      floor: ART.ground,
      width: ART.ground.width,
      height: tall,
    };
    const deep = Math.min(height, Math.max(0.5, rows / 2 ** level));
    const at = (1 - (((along + far) / LONG) % 1)) * height - deep / 2;
    const k = near / far;
    on.drawImage(
      floor,
      0,
      Math.max(0, Math.min(height - deep, at)),
      width,
      deep,
      middle - (WIDE / 2 + aside) * k,
      top + y,
      WIDE * k,
      thick,
    );
  }
  // The dark on it, less with the dawn; the sun's light comes over it from the horizon to the eye.
  const dark = mix(0.72, 0.56, smooth(unit(hour)));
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
  // Only as much of the sheet as the floor is.
  const { width, height } = on.canvas;
  const high = Math.min(to, height);
  ctx.globalAlpha = a;
  ctx.drawImage(on.canvas, 0, 0, width, high, -left, top, width, high);
  ctx.globalAlpha = 1;
}
/** How much of what is so far away is lost in the air. */
const hazeAt = (far: number): number => unit(1.04 * (1 - Math.exp(-((far / 17) ** 1.5))));

/** A piece of the river's face: so long, and as wide as the river ever swings. */
const REACH = 1.6;
const SWING = 9;
const ripples = (): HTMLCanvasElement =>
  picture('flight ripples', 1280, 120, (on, wide, high) => {
    shadeInto(on, (x, y, out) => {
      const [u, v] = [(x / wide) * SWING, (y / high) * REACH];
      // Long across, short along, and broad quiet places between them.
      const wave = rough(u * 7 + 3, v * 21 + 5, 4) + 1.1 * (rough(u * 1.7 + 9, v * 1.9 + 1, 2) - 0.5);
      const light = smooth(unit((wave - 0.55) * 3.6));
      const dark = smooth(unit((0.5 - wave) * 3.2));
      out[0] = light > 0 ? 255 : 10;
      out[1] = light > 0 ? 244 : 18;
      out[2] = light > 0 ? 226 : 44;
      out[3] = 255 * (0.5 * light + 0.62 * dark);
    });
  });
/** What moves on the water, under the floor, which is open where the river is. */
export function layRipples(ctx: Ctx, way: Way, t: number, a: number): void {
  const { w, h, horizon, up, along, aside, near } = way;
  const made = ripples();
  const { width, height } = made;
  // The water goes the way the eye does, slower.
  const flown = t / 9000;
  const at = along - flown;
  const lowest = (up * near) / (1.04 * h - horizon);
  for (let i = Math.floor((at + lowest) / REACH); i * REACH - at < 13; i++) {
    const [close, off] = [Math.max(0.5, i * REACH - at), (i + 1) * REACH - at];
    const mid = (close + off) / 2;
    const [foot, top] = [horizon + (up * near) / close, horizon + (up * near) / off];
    const k = near / mid;
    const x = river(along + mid) - 1.7;
    const from = ((x + SWING / 2) / SWING) * width;
    // Gone before its lines are too fine to stand still.
    ctx.globalAlpha = a * 0.62 * smooth(between(mid, 13, 5));
    ctx.save();
    ctx.translate(w / 2 + (x - aside) * k, i % 2 === 0 ? top : foot);
    // Every other one upside down: so each goes over into the next.
    ctx.scale(1, i % 2 === 0 ? 1 : -1);
    ctx.drawImage(made, from, 0, (3.4 / SWING) * width, height, 0, 0, 3.4 * k, foot - top);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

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
  // The water's ripples, and glints on them now here, now there.
  const glint = spark(sun > 0.3 ? '#fff0c4' : dawn > 0.55 ? '#ffd0a0' : '#dfe8ff');
  for (const { far, n } of coming(170, 26, along, 211)) {
    if (far < 1.8 || far > 20) continue;
    const twinkle = unit(Math.sin(t / (380 + 500 * chance(n, 212)) + n * 2.1)) ** 2;
    const x = river(along + far) + 0.52 * (chance(n, 213) - 0.5);
    const r = (0.09 + 0.16 * chance(n, 214)) * (near / far);
    put(x, far, r, a * (0.16 + 0.84 * twinkle) * (1 - hazeAt(far)) * (0.6 + 0.4 * sun), glint, 0.13);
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
  [0, '#b4bfdc'],
  [0.4, '#a3a9bf'],
  [0.7, '#a08066'],
  [1, '#e08f52'],
  [2, '#ffe2b0'],
] as const;
const SHADES = [
  [0, '#040a1e'],
  [0.5, '#0e1838'],
  [1, '#18253e'],
  [2, '#2c2a30'],
] as const;
/** How much air is before a mountain so far away: less than before the floor, for it stands out of the mist. */
const airAt = (far: number): number => 1 - 0.92 * Math.exp(-0.036 * Math.max(0, far - 3.6));
/** The air before the range, but at its foot: by night darker than the sky behind it, or one would see through it. */
const RANGE = [
  [0, '#0a1433'],
  [0.4, '#101d47'],
  [0.56, '#38435f'],
  [0.7, '#a48468'],
  [0.85, '#d3906f'],
  [1, '#eba25c'],
  [2, '#ffd68c'],
] as const;
type Hill = 'one' | 'two' | 'three' | 'range';
/** A mountain as light as the hour has it. */
const hill = (name: Hill, hour: number): HTMLCanvasElement | null => {
  const from = ART[name];
  const { width, height } = from;
  return staying(`flight ${name}`, width, height, String(hour), (on) => {
    on.drawImage(from, 0, 0);
    tinted(on, from, [hueAt(LIGHTS, hour), hueAt(SHADES, hour)]);
    if (name !== 'range') return;
    // The range at the valley's end has its air with it: most at its foot, where the sky begins.
    const air = on.createLinearGradient(0, 0, 0, height * GAP);
    air.addColorStop(0, hueAt(RANGE, hour, 0.55));
    air.addColorStop(0.55, hueAt(RANGE, hour, 0.6));
    air.addColorStop(0.85, hueAt(AIR, hour, 0.82));
    air.addColorStop(1, hueAt(AIR, hour, 0.99));
    on.globalCompositeOperation = 'source-atop';
    on.fillStyle = air;
    on.fillRect(0, 0, width, height);
  });
};
/** The air in a mountain's own shape: laid over it as strong as it is far. */
const airOf = (name: Hill, hour: number): HTMLCanvasElement | null => {
  const from = ART[name];
  // Soft enough at half its size.
  const [w, h] = [Math.max(1, from.width / 2), Math.max(1, from.height / 2)];
  return staying(`flight air ${name}`, w, h, String(hour), (on) => {
    on.drawImage(from, 0, 0, w, h);
    on.globalCompositeOperation = 'source-in';
    on.fillStyle = hueAt(AIR, hour);
    on.fillRect(0, 0, w, h);
  });
};
/** So far down its picture lies the range's gap. */
const GAP = 0.79;
/** The range at the valley's end, the mountains at its sides from far to near, and mist before each. */
export function layMountains(ctx: Ctx, way: Way, now: number, t: number, a: number): void {
  const { w, h, horizon, up, along, aside, near } = way;
  // Their colours go over in steps too small to see.
  const hour = Math.round(now * 160) / 160;
  const broad = 1.3 * Math.max(w, 1.5 * h);
  const tall = (GAP * broad * ART.range.height) / ART.range.width;
  const range = hill('range', hour);
  ctx.globalAlpha = a;
  // Its gap lies at the horizon: the sun comes up in it.
  if (range) {
    const { width, height } = range;
    const x = w / 2 - broad / 2 - aside * 0.012 * w;
    ctx.drawImage(range, 0, 0, width, height * GAP, x, horizon - tall, broad, tall);
  }
  // The land's far edge goes over into it with nothing to see between them; by night the sky's edge is lost in it too.
  const soft = 0.05 * h * (1 - smooth(between(hour, 0.4, 0.62)));
  const seam = ctx.createLinearGradient(0, horizon - soft, 0, horizon + 0.07 * h);
  if (soft > 0) seam.addColorStop(0, hueAt(AIR, hour, 0));
  seam.addColorStop(soft / (soft + 0.07 * h), hueAt(AIR, hour, 0.98));
  seam.addColorStop(1, hueAt(AIR, hour, 0));
  ctx.fillStyle = seam;
  ctx.fillRect(-0.05 * w, horizon - soft - 1, 1.1 * w, soft + 0.08 * h);
  const hills = new Map(HILLS.map((name) => [name, [hill(name, hour), airOf(name, hour)] as const]));
  const mists = MISTS.map((name) => [lit(name, MIST.night), lit(name, MIST.dawn)] as const);
  for (const { far, n } of coming(12, 45, along, 307)) {
    if (far > 33 || far < 3.6) continue;
    const k = near / far;
    const foot = horizon + up * k;
    const wide = BROAD * k;
    const seen = a * smooth(between(far, 33, 26)) * smooth(between(far, 3.7, 5.4));
    for (const side of [-1, 1]) {
      const own = n * 2 + (side + 1) / 2;
      const x = side * (10.4 + 2.6 * chance(own, 311)) - aside;
      const middle = w / 2 + x * k;
      if (Math.abs(middle - w / 2) - wide / 2 > w * 0.54) continue;
      const [made, air] = hills.get(HILLS[own % HILLS.length] ?? 'one') ?? [];
      if (!made || !air) continue;
      const high = (wide * made.height) / made.width;
      const size = 0.86 + 0.3 * chance(own, 312);
      ctx.save();
      ctx.translate(middle, foot + FOOT * high);
      ctx.scale(-side * size, size);
      ctx.globalAlpha = seen;
      ctx.drawImage(made, -wide / 2, -high, wide, high);
      ctx.globalAlpha = seen * airAt(far);
      ctx.drawImage(air, -wide / 2, -high, wide, high);
      ctx.restore();
    }
    mist(ctx, way, far, n, hour, t, a, mists);
  }
  ctx.globalAlpha = 1;
}
/** The mist's lights and shades, by night and at dawn. */
const MIST = { night: ['#5a6c9e', '#1c2b58'], dawn: ['#a0722a', '#515a7c'] } as const;
const MISTS = ['tornHigh', 'bankHigh', 'heapHigh'] as const;
function mist(
  ctx: Ctx,
  way: Way,
  far: number,
  n: number,
  hour: number,
  t: number,
  a: number,
  mists: readonly (readonly [HTMLCanvasElement, HTMLCanvasElement])[],
): void {
  const { w, horizon, up, aside, near } = way;
  const k = near / far;
  const rosy = smooth(unit((hour - 0.4) / 0.45));
  for (const side of [-1, 1]) {
    const own = n * 2 + (side + 1) / 2;
    const x = side * (2.4 + 6 * chance(own, 321)) + 0.7 * Math.sin(t / 23_000 + own) - aside;
    const wide = (6 + 9 * chance(own, 322)) * k;
    const high = wide * (0.12 + 0.13 * chance(own, 323));
    const y = horizon + (up - 0.3) * k;
    const seen =
      a *
      (0.3 + 0.4 * chance(own, 324)) *
      smooth(between(far, 3.6, 8)) *
      smooth(between(far, 32, 22)) *
      (1 - 0.5 * airAt(far));
    for (const [i, cloud] of (mists[own % mists.length] ?? []).entries()) {
      const strong = seen * (i === 0 ? 1 - rosy : rosy);
      if (strong < 0.01) continue;
      ctx.globalAlpha = strong;
      ctx.drawImage(cloud, w / 2 + x * k - wide / 2, y - high / 2, wide, high);
    }
  }
}
