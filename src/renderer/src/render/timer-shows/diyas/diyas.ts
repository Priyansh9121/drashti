import { digitsSoon, drawTurning, layAsItGoes } from '../others/carved';
import { ART, type Diya, diyasLit, LAMPS, LIGHTS, ROWS, SCENE } from './diyas-steps';
import { flame, flameLight, flameOf, flames } from '../parts/flames';
import type { Box, DrawShow, ShowFrame } from '../frame';
import {
  chance,
  clear,
  fontOf,
  glow,
  LABEL_FOOT,
  labelled,
  type Metal,
  metalFor,
  mix,
  picture,
  put,
  quiet,
  remembered,
  resting,
  rises,
  settle,
  sheet,
  smooth,
  tone,
  unit,
} from '../kit';
import { rough, shadeInto, spark, tint } from '../others/matter';
import { soon } from '../store';

/*
 * The thousand diyas (alpha.31): a wide flight of old steps goes round still water at dusk, a clay lamp on every hand's
 * breadth of them. While the time falls they are lit, one flame from the next, in a wave from the water to the last step,
 * and the night comes down as their light takes over. In the last ten seconds, when all of them burn, a swell of light
 * goes up the steps with every second and gathers in the number; at zero every flame rises at once and holds, and a spark
 * of each goes up and stays in the sky.
 */

/** All of them burn by then: the last ten seconds are the swell's. */
const LAST = 10_000;
/** So many burn as the time begins. */
const BEGUN = 24;
/** Rows drawn flame by flame, near enough to be looked at; those behind them are drawn a row at a time. */
const NEAR = 8;
/** How a flame that has just been lit grows, and how long its spark is on its way before that, ms. */
const GROW = 700;
const FLIGHT = 900;
/** How tall a flame is, in metres. */
const FLAME = 0.066;

/** Where the scene lies on the canvas. */
interface Place {
  k: number;
  x: number;
  y: number;
  /** Where the last step ends, and where the sky for the time begins. */
  top: number;
  head: number;
}
/** How far the eye goes up from the steps, at the most: as a share of the height, there is so much more sky. */
const LIFT = 0.15;
function placeOf(f: ShowFrame, lift = 0): Place {
  const { w, h } = f;
  const wide = w >= h * 1.2;
  const k = wide
    ? Math.max(h / SCENE.foot, Math.min(w / SCENE.wide, (2.2 * h) / SCENE.foot))
    : (1.7 * w) / SCENE.wide;
  // In a tall picture they lie lower, with more sky.
  const top = Math.round(h * ((labelled(f) ? 0.56 : 0.46) + (wide ? 0 : 0.14) + lift));
  // A projector may cut a twentieth off.
  const head = h * (labelled(f) ? LABEL_FOOT : 0.06);
  return { k, x: w / 2 - (SCENE.wide / 2) * k, y: top - SCENE.top * k, top, head };
}

/** Between the label and the steps: as large as it may be there. */
function skyFor(ctx: CanvasRenderingContext2D, f: ShowFrame, lift: number, most: number): Box {
  const { top, head } = placeOf(f, lift);
  const [x, w] = [f.numbers.x, f.numbers.w];
  // Some fonts' digits are a good deal taller over their middle than others.
  const over = rises(ctx, f);
  const room = (top - head - 0.045 * f.h) / (over + 1.12 * 0.357);
  // In a small box, read from as far, as large as it can be; in a hall's whole picture with the sky about it.
  const h = Math.min(room, f.numbers.h * most * mix(1, 0.7, unit((f.h - 280) / 440)));
  return { x, y: Math.max((head + top) / 2 - 0.012 * f.h, head + over * h) - h / 2, w, h };
}
/** Where its time stands: in the sky over the steps. */
export const diyasTime = (f: ShowFrame, ctx: CanvasRenderingContext2D): Box => skyFor(ctx, f, 0, 1);

/** The time of the lighting: how many burn, and how long it takes from one to the next, ms. */
function lighting({ left, share }: ShowFrame): { many: number; each: number } {
  const all = LAMPS;
  const total = left !== null && share > 0 ? left / share : 0;
  if (left === null || total <= LAST || left <= LAST) return { many: all + 1e6, each: 1 };
  const each = (total - LAST) / (all - BEGUN);
  return { many: BEGUN + (total - left) / each, each };
}

/** The sky from above down to the last step: the end of dusk, then night. */
const DUSK = [
  [0, '#0a1838'],
  [0.45, '#15305f'],
  [0.74, '#2d4f80'],
  [0.9, '#7a7675'],
  [1, '#e39a52'],
] as const;
const NIGHT = [
  [0, '#02050f'],
  [0.45, '#050c20'],
  [0.74, '#0a1732'],
  [0.9, '#1a2138'],
  [1, '#4a321f'],
] as const;

const clouds = (): HTMLCanvasElement =>
  picture('diyas clouds', 512, 176, (ctx, w, h) => {
    shadeInto(ctx, (x, y, out) => {
      const [u, v] = [x / w, y / h];
      // Drawn out along the horizon, closer to each other the nearer they are to it.
      const deep = v ** 1.7;
      const n = rough(u * 5 + deep * 2 + 3, deep * 15 + 7, 4);
      const there =
        smooth(unit((n - 0.5) / 0.3)) * smooth(unit((v - 0.12) / 0.4)) * smooth(unit((1 - v) / 0.05));
      if (there <= 0) return;
      const low = unit((v - 0.45) / 0.5);
      tint(out, mix(104, 255, low), mix(118, 158, low), mix(168, 104, low));
      out[3] = 255 * there * mix(0.34, 0.62, low);
    });
  });
/** Low hills far behind the last step, the farther ones in the haze: at dusk and by night, their shade and the haze's. */
const HILLS = {
  dusk: [22, 25, 46, 58, 58, 92],
  night: [8, 12, 28, 15, 21, 44],
} as const;
const hills = (at: keyof typeof HILLS): HTMLCanvasElement =>
  picture(`diyas hills ${at}`, 1024, 64, (ctx, w, h) => {
    const [r, g, b, farR, farG, farB] = HILLS[at];
    shadeInto(ctx, (x, y, out) => {
      const [u, v] = [x / w, 1 - y / h];
      const ridge = (n: number, high: number): number => high * unit(1.9 * rough(u * 7 + n, n, 4) - 0.42);
      const near = smooth(unit((ridge(4, 0.72) - v) * 22 + 0.5));
      const far = smooth(unit((ridge(31, 0.95) - v) * 22 + 0.5));
      if (far + near <= 0) return;
      tint(out, mix(farR, r, near), mix(farG, g, near), mix(farB, b, near));
      out[3] = 255 * Math.max(near, 0.8 * far);
    });
  });
const soFar = remembered<{ made: HTMLCanvasElement; on: CanvasRenderingContext2D | null; many: number }>(2);
/** The light of so many steps in one picture: each goes in as its lamps burn, so that no step lays all of them anew. */
function litBy(many: number, wide: number, tall: number): HTMLCanvasElement {
  const so = soFar([wide, tall].join(), () => {
    const [made, on] = sheet(wide, tall);
    return { made, on, many: Infinity };
  });
  const { made, on } = so;
  if (!on) return made;
  if (many < so.many) {
    on.globalCompositeOperation = 'source-over';
    on.clearRect(0, 0, made.width, made.height);
    on.globalCompositeOperation = 'lighter';
    on.imageSmoothingQuality = 'high';
    on.globalAlpha = 0.8;
    so.many = 0;
  }
  for (const light of LIGHTS.slice(so.many, many)) on.drawImage(ART[light], 0, 0, wide, tall);
  so.many = many;
  return made;
}
const grounds = remembered<HTMLCanvasElement>(2);
/**
 * All that stands, once so many of its steps are lit: the sky over it and the stone, the water and the clay in the light
 * of those lamps. Taller than the picture by LIFT, so that the eye can go up.
 */
const ground = (f: ShowFrame, lit: number): HTMLCanvasElement => {
  const more = Math.ceil(LIFT * f.h);
  const p = placeOf(f);
  return grounds([f.w, f.h, p.top, lit].join('|'), () => {
    const [c, ctx] = sheet(f.w, f.h + more);
    if (!ctx) return c;
    const night = smooth(lit / LIGHTS.length);
    const foot = p.top + more;
    for (const [stops, a] of [
      [DUSK, 1],
      [NIGHT, night],
    ] as const) {
      const sky = ctx.createLinearGradient(0, 0, 0, foot);
      for (const [at, ink] of stops) sky.addColorStop(at, clear(ink, a));
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, f.w, foot + 2);
    }
    // The first stars, dim where words may stand.
    for (let i = 0; i < 190; i++) {
      const y = foot * 0.88 * chance(i, 61) ** 1.2;
      const size = Math.max(0.7, f.h * (0.0009 + 0.0013 * chance(i, 62) ** 3));
      ctx.globalAlpha = night * (0.12 + 0.3 * chance(i, 63)) * unit(2.4 - (2.4 * y) / foot);
      ctx.fillStyle = '#dfe8ff';
      ctx.fillRect(f.w * chance(i, 64), y, size, size);
    }
    ctx.globalAlpha = 1;
    // Thin clouds, lit from below as long as the dusk lasts; its afterglow goes as the lamps' own haze comes.
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = mix(0.9, 0.16, night);
    ctx.drawImage(clouds(), 0, 0, f.w, foot);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, '#ff8a30', f.w / 2, foot, f.w * 0.55, 0.26 * (1 - night));
    glow(ctx, '#ff6a08', f.w / 2, foot, f.w * 0.5, 0.2 * night ** 2);
    ctx.globalCompositeOperation = 'source-over';
    for (const [at, a] of [
      ['dusk', 1],
      ['night', night],
    ] as const) {
      ctx.globalAlpha = a;
      ctx.drawImage(hills(at), 0, foot - 0.052 * f.h, f.w, 0.054 * f.h);
    }
    ctx.globalAlpha = 1;
    const [x, y] = [p.x, p.y + more];
    const [wide, from] = [SCENE.wide * p.k, y + SCENE.from * p.k];
    const tall = (SCENE.foot - SCENE.from) * p.k;
    const [stone, on] = sheet(wide, tall);
    if (on) {
      on.imageSmoothingQuality = 'high';
      on.drawImage(ART.steps, 0, 0, wide, tall);
      // The night on them is blue, and deepest at the far ends.
      on.globalCompositeOperation = 'source-atop';
      on.fillStyle = `rgba(5, 11, 32, ${String(mix(0.03, 0.74, night))})`;
      on.fillRect(0, 0, wide, tall);
      on.globalCompositeOperation = 'lighter';
      on.drawImage(litBy(lit, wide, tall), 0, 0);
      on.globalCompositeOperation = 'destination-in';
      // To nothing at its ends where the picture is wider, and at its foot where it is taller.
      for (const [far, across] of [
        [wide, wide < f.w * 0.99],
        [tall, y + SCENE.foot * p.k < f.h + more - 2],
      ] as const) {
        if (!across) continue;
        const end =
          far === wide ? on.createLinearGradient(0, 0, wide, 0) : on.createLinearGradient(0, 0, 0, tall);
        end.addColorStop(0, far === wide ? 'rgba(0, 0, 0, 0)' : '#000');
        end.addColorStop(far === wide ? 0.2 : 0.6, '#000');
        end.addColorStop(0.8, far === wide ? '#000' : 'rgba(0, 0, 0, 0.6)');
        end.addColorStop(1, 'rgba(0, 0, 0, 0)');
        on.fillStyle = end;
        on.fillRect(0, 0, wide, tall);
      }
    }
    ctx.drawImage(stone, x, from);
    return c;
  });
};

/** The light of all the steps in one: at zero it is laid once, not once for each. */
const together = (): HTMLCanvasElement =>
  picture('diyas together', 960, 320, (ctx, w, h) => {
    ctx.globalCompositeOperation = 'lighter';
    for (const light of LIGHTS) ctx.drawImage(ART[light], 0, 0, w, h);
  });

/** How much of the picture is there from its edge inwards: open at its sides and above, what is behind it seen there. */
const mask = (wide: number, high: number): HTMLCanvasElement =>
  picture(`diyas edges ${String(wide)} ${String(high)}`, wide, high, (ctx, w, h) => {
    const tall = h > w;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'destination-in';
    for (const [x, y] of [
      [w, 0],
      [0, h],
    ] as const) {
      const g = ctx.createLinearGradient(0, 0, x, y);
      const [near, end] = x === 0 ? [0.12, 1] : [0.09, 0];
      g.addColorStop(0, 'rgba(0, 0, 0, 0)');
      g.addColorStop(near / 2, 'rgba(0, 0, 0, 0.7)');
      g.addColorStop(near, '#000');
      g.addColorStop(1 - near / (x === 0 ? 2 : 1), '#000');
      g.addColorStop(1, `rgba(0, 0, 0, ${String(end === 1 && !tall ? 0.45 : 0)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  });

const rows = remembered<HTMLCanvasElement>((ROWS - NEAR) * 4 + NEAR);
/** How many ways a row of flames far off burns, one after another; and the one in which all of them stand tall. */
const WAYS = 3;
/** How much taller and broader a flame stands at its highest: a lamp's still, never a candle's. */
const [RISEN, BROAD] = [1.4, 1.35];
/** The light of a near row alone: its flames are drawn one by one. */
const HALO = WAYS + 1;
/** A whole row of flames with their light about them, and where it begins. */
function rowOf(p: Place, w: number, row: number, way: number): { made: HTMLCanvasElement; y: number } {
  const own = diyasLit().rows[row] ?? [];
  const ys = own.map((d) => d.y);
  const [high, low] = [Math.min(...ys), Math.max(...ys)];
  const metre = own[0]?.metre ?? 1;
  const room = Math.ceil(metre * p.k * 0.17) + 2;
  const from = Math.floor(high * p.k) - room;
  const made = rows([w, p.k.toFixed(4), row, way].join('|'), () => {
    const [c, ctx] = sheet(w, Math.ceil(low * p.k) + Math.ceil(room * 0.6) - from);
    if (!ctx) return c;
    ctx.globalCompositeOperation = 'lighter';
    own.forEach((d, i) => {
      const [x, y, m] = [p.x + d.x * p.k, d.y * p.k - from, d.metre * p.k];
      const risen = way === WAYS;
      const tall = m * FLAME * (risen ? RISEN : 0.86 + 0.28 * chance(i * 7 + way, row));
      ctx.globalAlpha = risen ? 0.62 : 0.34;
      const r = m * (way === HALO ? 0.12 : risen ? 0.15 : 0.1);
      ctx.drawImage(flameLight(), x - r, y - m * 0.03 - r, 2 * r, 2 * r);
      ctx.globalAlpha = 1;
      if (way !== HALO) flameOf(ctx, i * 17 + way * 7, x, y, tall, risen ? BROAD : 1);
    });
    return c;
  });
  return { made, y: from };
}

/** A glint on the water, laid flat. */
const glint = (): HTMLCanvasElement =>
  picture('diyas glint', 64, 16, (ctx, w, h) => {
    ctx.fillStyle = '#ffb45a';
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w / 2 - 1, h / 2 - 1, 0, 0, 7);
    ctx.fill();
  });

/** Light behind a cut: white at its heart, gold at its edges. */
const LIGHT: Metal = ['#fffdf0', '#ffd15e', '#fff2bd', '#f8a626', '#8a4406'];
/** Room about a digit, as a share of its height. */
const ROOM = 0.16;
/** A character as if cut through the night into a room of light. */
const cutOut = (f: ShowFrame, ch: string, h: number, metal: Metal): HTMLCanvasElement =>
  picture(
    `cut ${ch} ${String(h)} ${f.font} ${metal.join()}`,
    h * (0.72 + 2 * ROOM),
    h * (1 + 2 * ROOM),
    (ctx, w, tall) => {
      const at = { x: (w - h * 0.7) / 2, y: (tall - h) / 2, w: h * 0.7, h };
      const [face, on] = sheet(w, tall);
      if (!on) return;
      for (const c of [ctx, on]) {
        c.font = fontOf(f, h);
        c.textAlign = 'center';
        c.textBaseline = 'alphabetic';
        c.lineJoin = 'round';
      }
      const line = (c: CanvasRenderingContext2D, wide: number, ink: string, dx = 0, dy = 0): void => {
        c.strokeStyle = ink;
        c.lineWidth = wide * h;
        c.strokeText(ch, at.x + at.w / 2 + dx * h, at.y + h / 2 + h * 1.12 * 0.357 + dy * h);
      };
      // A thin dark line about it, so that it is read over its own light.
      for (let wide = 0.045; wide > 0.01; wide -= 0.009) line(ctx, wide, 'rgba(40, 18, 6, 0.16)');
      // Its light: white hot, deeper towards the edge, more so at its foot.
      const body = on.createLinearGradient(0, at.y + h * 0.1, 0, at.y + h * 0.9);
      body.addColorStop(0, metal[0]);
      body.addColorStop(0.45, metal[2]);
      body.addColorStop(1, metal[1]);
      on.fillStyle = body;
      put(on, ch, at);
      on.globalCompositeOperation = 'source-atop';
      for (let wide = 0.085; wide > 0.004; wide -= 0.009) line(on, wide, clear(metal[3], 0.13));
      // The thickness of what it is cut in: its upper wall, seen from below, lit from within.
      const wall = sheet(w, tall);
      if (wall[1]) {
        wall[1].drawImage(face, 0, 0);
        wall[1].globalCompositeOperation = 'source-in';
        const g = wall[1].createLinearGradient(0, at.y + h * 0.1, 0, at.y + h * 0.9);
        g.addColorStop(0, tone(metal[4], 0.1));
        g.addColorStop(1, metal[3]);
        wall[1].fillStyle = g;
        wall[1].fillRect(0, 0, w, tall);
        ctx.drawImage(wall[0], 0, 0);
        on.globalCompositeOperation = 'destination-in';
        on.fillStyle = '#000';
        put(on, ch, { ...at, x: at.x + h * 0.012, y: at.y + h * 0.018 });
      }
      ctx.drawImage(face, 0, 0);
    },
  );
/** How much smaller its light on the air is made than it is laid. */
const SOFT = 8;
/** The same light coming down out of it towards the steps, with no edge of its own. */
const streaming = (f: ShowFrame, ch: string, h: number, metal: Metal): HTMLCanvasElement =>
  picture(
    `cut light ${ch} ${String(h)} ${f.font} ${metal[1]}`,
    (h * 1.9) / SOFT,
    (h * 3) / SOFT,
    (ctx, w, tall) => {
      const size = h / SOFT;
      const [sharp, on] = sheet(w, tall);
      if (!on) return;
      on.globalCompositeOperation = ctx.globalCompositeOperation = 'lighter';
      on.font = fontOf(f, size);
      on.fillStyle = metal[1];
      // From a point high behind it: each further on is longer, wider and fainter.
      for (let i = 0; i < 48; i++) {
        const q = i / 48;
        on.globalAlpha = 0.05 * (1 - q) ** 1.5;
        on.setTransform(1 + 0.42 * q, 0, 0, 1 + 0.8 * q, w / 2, tall / 2 - size * 0.36);
        put(on, ch, { x: -size * 0.35, y: size * -0.14, w: size * 0.7, h: size });
      }
      // Laid over itself all round, each a little aside.
      ctx.globalAlpha = 1 / 36;
      for (let i = 0; i < 36; i++) {
        const far = size * 0.13 * Math.sqrt((i + 0.5) / 36);
        ctx.drawImage(sharp, Math.cos(i * 2.4) * far, Math.sin(i * 2.4) * far);
      }
    },
  );

export const diyas: DrawShow = (ctx, f) => {
  const { w, h } = f;
  const done = f.past !== null;
  const past = resting(f.past ?? 0);
  const last = f.left !== null && f.left <= LAST && !done;
  const { lamps, whole } = diyasLit();
  const { many, each } = lighting(f);
  const all = many >= lamps.length;
  const ten = done || f.left === null ? 0 : 1 - unit(f.left / LAST);
  // At zero all of them rise at once, and hold.
  const rise = done ? settle(past / 900) : 0;
  // The eye goes up with the last seconds, and stays there for a message.
  const up = done ? (f.message ? 1 : 1 - 0.75 * smooth(unit(past / 1800))) : smooth(unit(ten * 5));
  const lift = up * (f.message ? LIFT : LIFT * 0.6);
  const p = placeOf(f, lift);
  const shift = p.top - placeOf(f).top;

  // The ground in the light of the steps that are lit, and in that of the next as its lamps come.
  let level: number = LIGHTS.length;
  if (!all) {
    const on = Array<number>(LIGHTS.length).fill(0);
    const there = Array<number>(LIGHTS.length).fill(0);
    lamps.forEach(({ step }, i) => {
      there[step] = (there[step] ?? 0) + 1;
      on[step] = (on[step] ?? 0) + unit(((many - i) * each) / GROW);
    });
    level = on.reduce((sum, n, step) => sum + n / (there[step] ?? 1), 0);
  }
  const from = -Math.ceil(LIFT * h) + shift;
  const lit = Math.min(LIGHTS.length, Math.floor(level));
  ctx.drawImage(ground(f, lit), 0, from);
  if (level > lit) {
    ctx.globalAlpha = level - lit;
    ctx.drawImage(ground(f, lit + 1), 0, from);
    ctx.globalAlpha = 1;
  }

  // With each of the last seconds a swell of light goes up the steps, stronger each time.
  const since = Number.isFinite(f.since) ? f.since : 1000;
  const swell = (row: number): number =>
    last && f.since < 1000
      ? (0.35 + 0.65 * ten) * Math.exp(-((((since / 620) * 1.25 - 0.12 - row / ROWS) / 0.17) ** 2))
      : 0;
  ctx.globalCompositeOperation = 'lighter';
  const [sx, sy] = [p.x, p.y + SCENE.from * p.k];
  const [sw, sh] = [SCENE.wide * p.k, (SCENE.foot - SCENE.from) * p.k];
  if (last)
    LIGHTS.forEach((light, step) => {
      const row = step < ROWS - LIGHTS.length ? 2 * step + 0.5 : step + ROWS - LIGHTS.length;
      const a = 0.6 * swell(row);
      if (a < 0.015) return;
      ctx.globalAlpha = a;
      ctx.drawImage(ART[light], sx, sy, sw, sh);
    });
  if (done) {
    ctx.globalAlpha = 0.5 * rise;
    ctx.drawImage(together(), sx, sy, sw, sh);
  }
  const beat = last ? Math.exp(-(((since - 560) / 260) ** 2)) : 0;
  const shining = 0.16 + 0.24 * ten + 0.22 * beat * ten + 0.26 * rise;
  if (shining > 0.01) {
    ctx.globalAlpha = unit(shining);
    ctx.drawImage(ART.gold, sx, sy, sw, sh);
  }
  ctx.globalAlpha = 1;

  // Glints on the water, of the flames over it.
  const share = level / LIGHTS.length;
  const water = p.y + SCENE.water * p.k;
  const bright = glint();
  for (let i = 0; i < 90; i++) {
    const across = (chance(i, 21) - 0.5) * 2;
    const edge = water + 70 * p.k * across ** 2;
    const deep = chance(i, 22) ** 1.5;
    const y = edge + (14 + 150 * deep) * p.k;
    if (y > h) continue;
    const long = (5 + 15 * deep) * p.k;
    ctx.globalAlpha =
      (0.1 + 0.5 * share + 0.3 * rise) *
      (1 - 0.6 * deep) *
      Math.sin(f.t / (900 + 700 * chance(i, 23)) + i * 2) ** 4;
    const x = w / 2 + (across * SCENE.wide * p.k) / 2 + Math.sin(f.t / 2100 + i) * long * 0.3;
    const thick = Math.max(0.5, (0.8 + 1.5 * deep) * p.k);
    ctx.drawImage(bright, x - long, y - thick, 2 * long, 2 * thick);
  }
  ctx.globalAlpha = 1;

  // The flames: far rows that all burn a row at a time, going over from one way of burning to the next.
  const time = f.t / 330;
  const near: [Diya, number][] = [];
  const burns = (row: number): boolean => all || many >= (whole[row] ?? 0) + 1 + GROW / each;
  for (let row = ROWS - 1; row >= NEAR; row--) {
    if (!burns(row)) continue;
    const now = Math.floor(time + row * 0.37);
    const next = smooth((time + row * 0.37) % 1);
    const tall = unit(swell(row) + rise);
    for (const [way, a] of [
      [now % WAYS, (1 - next) * (1 - tall)],
      [(now + 1) % WAYS, next * (1 - tall)],
      [WAYS, tall],
    ] as const) {
      if (a < 0.01) continue;
      const { made, y } = rowOf(p, w, row, way);
      ctx.globalAlpha = a;
      ctx.drawImage(made, 0, Math.round(p.y + y));
    }
  }
  ctx.globalAlpha = 1;
  // The near ones, and those just being lit, one by one; the light about a near row that burns whole is one picture.
  for (let row = 0; row < NEAR; row++) {
    if (!burns(row)) continue;
    const { made, y } = rowOf(p, w, row, HALO);
    ctx.drawImage(made, 0, Math.round(p.y + y));
    const more = unit(swell(row) + rise);
    if (more < 0.01) continue;
    ctx.globalAlpha = more;
    ctx.drawImage(made, 0, Math.round(p.y + y));
    ctx.globalAlpha = 1;
  }
  const fires = flames();
  for (const [i, d] of lamps.entries()) {
    if (i > many + FLIGHT / each) break;
    const age = i < BEGUN || all ? Infinity : (many - i) * each;
    if (d.row >= NEAR && burns(d.row)) continue;
    const [x, y, m] = [p.x + d.x * p.k, p.y + d.y * p.k, d.metre * p.k];
    if (x < -m * 0.1 || x > w + m * 0.1) continue;
    if (age <= 0) {
      near.push([d, 1 + age / FLIGHT]);
      continue;
    }
    const high = unit(swell(d.row) + rise);
    // It catches, stands up a little too far, and burns.
    const come = unit(age / GROW);
    const size = come < 1 ? 1 + 0.5 * Math.sin(come * Math.PI) - (1 - come) ** 3 : 1;
    const tall = m * FLAME * size * mix(1, RISEN, high);
    if (!burns(d.row)) {
      ctx.globalAlpha = 0.34 + 0.3 * Math.sin(come * Math.PI) * (come < 1 ? 1 : 0);
      ctx.drawImage(flameLight(), x - m * 0.12, y - m * 0.15, m * 0.24, m * 0.24);
      ctx.globalAlpha = 1;
    }
    flame(ctx, i, x, y, tall, f.t, mix(1, BROAD, high), fires);
  }
  // Sparks on their way from a flame to the next lamp.
  for (const [d, way] of near) {
    const source = lamps[d.from];
    if (!source || way <= 0) continue;
    const q = smooth(way);
    const [x0, y0] = [p.x + source.x * p.k, p.y + source.y * p.k - source.metre * p.k * FLAME * 0.7];
    const [x1, y1] = [p.x + d.x * p.k, p.y + d.y * p.k - d.metre * p.k * 0.01];
    const arc = 0.09 * d.metre * p.k;
    for (let k = 0; k < 5; k++) {
      const at = unit(q - k * 0.045);
      const size = (6 - k) * p.k * 1.15;
      ctx.globalAlpha = (1 - k / 6) * unit(way * 8);
      ctx.drawImage(
        spark('#ffc566'),
        mix(x0, x1, at) - size,
        mix(y0, y1, at) - Math.sin(at * Math.PI) * arc - size,
        2 * size,
        2 * size,
      );
    }
  }
  ctx.globalAlpha = 1;

  // In the last seconds light goes up from the lamps to the number, more with each.
  const alone = skyFor(ctx, f, LIFT * 0.6, 1.36);
  const bit = spark('#ffcf7a');
  if (last)
    for (let i = 0; i < 40 + 130 * ten; i++) {
      const life = 1500 + 900 * chance(i, 31);
      const age = ((f.t + life * chance(i, 32)) % life) / life;
      const d = lamps[Math.floor(chance(i, 33) * lamps.length)];
      if (!d) continue;
      const [x0, y0] = [p.x + d.x * p.k, p.y + d.y * p.k];
      const x1 = w / 2 + (chance(i, 34) - 0.5) * alone.h * 0.6;
      const y1 = alone.y + alone.h * 0.9;
      const size = (1.6 + 2.6 * chance(i, 35)) * p.k * 1.4;
      ctx.globalAlpha = 0.85 * Math.sin(Math.PI * age) * unit(ten * 4 + 0.3);
      const at = age ** 1.5;
      ctx.drawImage(
        bit,
        mix(x0, x1, at) + Math.sin(age * 5 + i) * 9 * p.k - size,
        mix(y0, y1, at) - size,
        2 * size,
        2 * size,
      );
    }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  const edges = mask(w, h);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(edges, 0, 0);
  ctx.globalCompositeOperation = 'source-over';

  // At zero a spark of every flame goes up and stays: stars, but few and dim where words stand.
  if (done) {
    ctx.globalCompositeOperation = 'lighter';
    const sky = p.top - 0.02 * h;
    for (let i = 0; i < 300; i++) {
      const go = unit((past - 120 - 900 * chance(i, 41)) / 1500);
      const d = lamps[Math.floor((i / 300) * lamps.length)];
      if (go <= 0 || !d) continue;
      const q = settle(go);
      const [x1, y1] = [w * (0.03 + 0.94 * chance(i, 42)), sky * (0.05 + 0.93 * chance(i, 43))];
      const [x, y] = [
        mix(p.x + d.x * p.k, x1, q) + Math.sin(q * 6 + i) * (1 - q) * 26 * p.k,
        mix(p.y + d.y * p.k, y1, q),
      ];
      const words = f.message || (labelled(f) && y < p.head);
      const size = (2.2 + 4.2 * chance(i, 44) ** 2) * p.k * 1.5;
      ctx.globalAlpha =
        (words ? 0.16 : 1) * unit(go * 6) * (0.62 + 0.2 * Math.sin(f.t / (500 + 500 * chance(i, 45)) + i));
      ctx.drawImage(bit, x - size, y - size, 2 * size, 2 * size);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  if (f.message) quiet(ctx, f, smooth(unit(past / 500)));

  // The time, cut in light above the steps.
  const metal = metalFor(f, LIGHT);
  const arrive = (q: number) => ({ dy: 0, alpha: smooth(unit(q * 3 - 0.15)), scale: 1 });
  const leave = (q: number) => ({ dy: 0, alpha: 1 - smooth(q), scale: 1 });
  layAsItGoes(f, diyasTime(f, ctx), alone, f.message ? 240 : 620, (g, box, strength, out) => {
    if (g.text === '') return;
    const own = { ...box, y: box.y - out ** 1.5 * h * 0.05 };
    const middle = own.y + own.h / 2;
    glow(ctx, metal[1], w / 2, middle, own.h * 1.25, strength * (0.26 + 0.2 * ten + 0.1 * beat));
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = strength * (0.7 + 0.3 * ten);
    drawTurning(ctx, g, { box: own, arrive, leave, size: SOFT }, (ch, tall) => streaming(f, ch, tall, metal));
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = strength;
    drawTurning(ctx, g, { box: own, arrive, leave }, (ch, tall) => cutOut(f, ch, tall, metal));
    ctx.globalAlpha = 1;
  });
  soon(() => {
    digitsSoon(
      f,
      (g) => diyasTime(g, ctx),
      alone,
      (ch, tall) => {
        streaming(f, ch, tall, metal);
        cutOut(f, ch, tall, metal);
      },
    );
    ground(f, Math.min(LIGHTS.length, lit + 2));
    // Every row as it burns and as it stands tall in the last seconds, and the light of all.
    if (f.left !== null && f.left < LAST + 3000) {
      for (let row = NEAR; row < ROWS; row++) for (let way = 0; way <= WAYS; way++) rowOf(p, w, row, way);
      together();
    }
  });
};
