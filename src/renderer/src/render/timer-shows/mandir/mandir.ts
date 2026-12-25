import { drawCarved } from '../others/carved';
import { type Box, type DrawShow, END_MS, type ShowFrame } from '../frame';
import {
  bench,
  between,
  cells,
  chance,
  glow,
  labelled,
  lastSecond,
  METALS,
  metalFor,
  mix,
  picture,
  resting,
  settle,
  smooth,
  sparkle,
  unit,
} from '../kit';
import { type Finial, FINIALS, type Frame, FRAMES, GROUND, HALF, HORIZON, PARTS, POLE } from './mandir-parts';
import { ART } from './mandir-pictures';

/*
 * The mandir rises (alpha.31): Swaminarayan Akshardham in Robbinsville, as it stands. Before dawn there is its floor and
 * the sky; while the time falls it is built, stone by stone and course on course, and its lamps are lit. In the last ten
 * seconds the kalashes turn to gold one after the other, a flag going up beside each; at zero the great flag flies and
 * the morning sun comes down over the whole of it. The time stands in the open sky, never over the stone: above what is
 * built, and right of the great shikhar as soon as that comes up to it.
 * mandir-parts.ts says what lies where and when.
 */

/** The last ten seconds are the kalashes' own: every stone is laid by then. */
const LAST = 10_000;
/** How much of it stands when the time begins to fall, so that all see at once what is being built. */
const BEGUN = 0.22;
/** How long a flag takes to go up, ms. */
const HOIST = 1100;
/** Half the great shikhar where the time stands beside it, and the row of poles it stands above. */
const BESIDE = 110;
const ABOVE = 348;
/** By then the great shikhar comes up to the time; how long the time takes to move aside for it, ms. */
const MEETS = 0.73;
const ASIDE = 1400;
/** Where a message in the middle ends, a share of the height: the mandir steps back to stand whole below it. */
const WORDS = 0.63;

/** Where the photograph's pixels lie on the canvas. */
interface Place {
  k: number;
  cx: number;
  X: (x: number) => number;
  Y: (y: number) => number;
}
interface Places {
  /** Its size while the time falls. */
  away: Place;
  /** As large as the picture lets it be: at zero, when the eye goes nearer. */
  whole: Place;
  /** Where it comes to rest after zero: `whole`, or small below a message. */
  end: Place;
}
const placed = (f: ShowFrame, k: number): Place => {
  const cx = Math.round(f.w / 2);
  const down = Math.round(groundOf(f));
  return { k, cx, X: (x) => cx + x * k, Y: (y) => down + (y - GROUND) * k };
};
const groundOf = (f: ShowFrame): number => f.h * (f.w > f.h * 1.05 ? 0.99 : 0.9);
/**
 * A countdown's time moves beside the great shikhar where the picture is wide enough for large digits there; a clock's,
 * and all in a 4:3 or tall picture, stands above the whole (under a label a 4:3 one has more room beside).
 */
const goesAside = (f: ShowFrame): boolean => f.w > f.h * (labelled(f) ? 1.05 : 1.4) && f.left !== null;
/** Where the sky for the time begins: under the label, where one is, of two lines too. */
const headOf = (f: ShowFrame): number => f.h * (labelled(f) ? 0.26 : 0.045);
function placesOf(f: ShowFrame): Places {
  const [ground, top] = [groundOf(f), headOf(f)];
  const across = f.w / (2 * HALF + 20);
  /** As large as it may be with the great pole's top at `high`. */
  const under = (high: number): number => Math.min(across, (ground - high) / (GROUND - POLE));
  const beside = goesAside(f);
  const whole = under(beside ? top : Math.max(0.4 * f.h, top + 0.25 * f.h));
  const free = (ground - top - f.numbers.h * (labelled(f) ? 0.7 : 0.9)) / (GROUND - ABOVE);
  const away = beside ? Math.min(whole, Math.max(free, whole * 0.6)) : whole;
  const end = f.message ? Math.min(away, under(WORDS * f.h)) : whole;
  return { away: placed(f, away), whole: placed(f, whole), end: placed(f, end) };
}

/** A picture at the size it is drawn in, made once: to scale one in each frame is dear without a graphics chip. */
interface Sized {
  picture: HTMLCanvasElement;
  left: number;
  top: number;
  k: number;
}
function sized(p: Place, name: keyof typeof ART, [x0, y0, x1, y1]: Frame): Sized {
  const made = picture(`${name} ${String(p.k)}`, (x1 - x0) * p.k, (y1 - y0) * p.k, (on, w, h) => {
    on.imageSmoothingQuality = 'high';
    on.drawImage(ART[name], 0, 0, w, h);
  });
  return { picture: made, left: Math.round(p.X(x0)), top: Math.round(p.Y(y0)), k: p.k };
}

/** The morning's light on the stone: whole above the line it has come down to, `base` below. */
interface Light {
  base: number;
  line: number;
}
const SOFT = 130;
const lightAt = ({ base, line }: Light, y: number): number => mix(base, 1, smooth(unit((line - y) / SOFT)));

/** Draws the piece `cut` of a part, in the light that falls there, `up` from its place. */
function piece(
  ctx: CanvasRenderingContext2D,
  p: Place,
  name: Finial['art'] | (typeof PARTS)[number]['name'],
  [x0, y0, x1, y1]: Frame,
  light: Light,
  up = 0,
): void {
  const whole = FRAMES[name];
  const alpha = ctx.globalAlpha;
  // Cut on whole pixels, so that a stone fits to the next.
  const lay = (hour: 'Dawn' | 'Day', from: number, to: number, a: number): void => {
    const { picture: own, left, top, k } = sized(p, `${name}${hour}`, whole);
    const at = (v: number, start: number, most: number) =>
      Math.min(most, Math.max(0, Math.round((v - start) * k)));
    const [sx, sy] = [at(x0, whole[0], own.width), at(from, whole[1], own.height)];
    const w = at(x1, whole[0], own.width) - sx;
    const h = at(to, whole[1], own.height) - sy;
    if (w <= 0 || h <= 0 || a <= 0.004) return;
    ctx.globalAlpha = alpha * a;
    ctx.drawImage(own, sx, sy, w, h, left + sx, top + sy - up, w, h);
  };
  const within = (y: number): number => Math.min(y1, Math.max(y0, y));
  if (lightAt(light, y1) < 1) lay('Dawn', y0, y1, 1);
  // In full light above, in bands where it is coming down, in little below.
  const [bright, dim] = [within(light.line - SOFT), within(light.line)];
  lay('Day', y0, bright, 1);
  for (let y = bright; y < dim; y += 10) lay('Day', y, Math.min(dim, y + 10), lightAt(light, y + 5));
  lay('Day', dim, y1, light.base);
  ctx.globalAlpha = alpha;
}

/**
 * The sky from its height down to the horizon. As over any morning it is deepest above and the day comes up from below;
 * where a label or a message stands it stays deep behind the words, so that the dark they are read on melts into it.
 */
const SKIES = {
  night: [
    [0, '#081229'],
    [0.3, '#0f2045'],
    [0.62, '#1f3560'],
    [0.88, '#4a5578'],
    [1, '#8d7270'],
  ],
  dawn: [
    [0, '#16305d'],
    [0.3, '#2f568c'],
    [0.62, '#6d8fb5'],
    [0.88, '#d5b48f'],
    [1, '#f3bd7d'],
  ],
  morning: [
    [0, '#255a9a'],
    [0.3, '#4f88c4'],
    [0.62, '#a4c8e0'],
    [0.88, '#f0e2bd'],
    [1, '#ffe3a6'],
  ],
  'dawn, a label': [
    [0, '#060f28'],
    [0.22, '#081535'],
    [0.34, '#10264f'],
    [0.48, '#274b7f'],
    [0.66, '#6d8fb5'],
    [0.88, '#d5b48f'],
    [1, '#f3bd7d'],
  ],
  'morning, a label': [
    [0, '#050f2a'],
    [0.22, '#071536'],
    [0.34, '#0f2f68'],
    [0.48, '#2f66a8'],
    [0.66, '#94bedd'],
    [0.88, '#f0e2bd'],
    [1, '#ffe3a6'],
  ],
  'morning, a message': [
    [0, '#0a1e4e'],
    [0.3, '#07163a'],
    [0.64, '#08183f'],
    [0.74, '#123871'],
    [0.84, '#4f88c4'],
    [0.93, '#c9dbdc'],
    [1, '#ffe3a6'],
  ],
} as const;
const skyOf = (f: ShowFrame, hour: keyof typeof COURTS): keyof typeof SKIES => {
  if (hour === 'morning' && f.message) return 'morning, a message';
  return hour === 'night' || !labelled(f) ? hour : `${hour}, a label`;
};
/** The court before it, from the horizon, where it is lost in the sky's own light, to the eye. */
const COURTS = {
  night: ['#5c5566', '#2f3550', '#12141f'],
  dawn: ['#dcb083', '#8f7a6c', '#463a38'],
  morning: ['#fbe2ab', '#dcc49b', '#a58a66'],
} as const;
/** How much of the sky is there from an edge inwards: it is open at its sides, the hall's own picture behind it. */
const OPEN = [
  [0, 0],
  [0.07, 0.75],
  [0.14, 1],
] as const;
/** The sky at an hour over the court, plain and calm; `far` down lies the horizon, `deep` it is in all. */
const sky = (hour: keyof typeof COURTS, f: ShowFrame, far: number, deep: number): HTMLCanvasElement =>
  picture(`mandir ${skyOf(f, hour)} ${[f.w, far, deep].join()}`, f.w / 2, deep / 2, (on, w, h) => {
    const low = Math.round(far / 2);
    const over = on.createLinearGradient(0, 0, 0, low);
    for (const [at, ink] of SKIES[skyOf(f, hour)]) over.addColorStop(at, ink);
    on.fillStyle = over;
    on.fillRect(0, 0, w, low);
    const court = on.createLinearGradient(0, low, 0, h);
    COURTS[hour].forEach((ink, i) => {
      court.addColorStop([0, 0.22, 1][i] ?? 1, ink);
    });
    on.fillStyle = court;
    on.fillRect(0, low, w, h);
    on.globalCompositeOperation = 'destination-in';
    // From the left, from the right and from above.
    for (const [x0, y0, x1, y1] of [
      [0, 0, w, 0],
      [w, 0, 0, 0],
      [0, 0, 0, f.h / 2],
    ] as const) {
      const edge = on.createLinearGradient(x0, y0, x1, y1);
      for (const [at, a] of OPEN) edge.addColorStop(at, `rgba(0, 0, 0, ${String(a)})`);
      on.fillStyle = edge;
      on.fillRect(0, 0, w, h);
    }
  });

/** All of the time it began with, ms; 0: it has no end, or that is not known. */
const wholeOf = ({ left, share }: ShowFrame): number => (left !== null && share > 0 ? left / share : 0);
/**
 * How much of it is built, stone by stone until the last ten seconds (its floor and the first courses stand from the
 * beginning), in how long, and how far the time has gone from above it to its right (0 to 1) as it grows.
 */
function courses(f: ShowFrame): { built: number; time: number; aside: number } {
  const total = wholeOf(f);
  const time = Math.max(1, total - LAST) / (1 - BEGUN);
  const built = total <= LAST ? 1 : unit(1 - ((f.left ?? 0) - LAST) / time);
  return { built, time, aside: smooth(unit(((built - MEETS) * time) / ASIDE + 1)) };
}
/** The sky for the time: over the mandir, or to the right of the great shikhar. */
const skyAt = (f: ShowFrame, p: Place, x: number, w: number): Box => {
  const [top, beside] = [headOf(f), goesAside(f)];
  const room = p.Y(beside ? ABOVE : POLE) - (beside ? 0 : 0.03 * f.h) - top;
  const h = Math.min(room, f.numbers.h);
  return { x, y: top + (room - h) / 2, w, h };
};
const skyOver = (f: ShowFrame, p: Place): Box => skyAt(f, p, f.numbers.x, f.numbers.w);
const skyBeside = (f: ShowFrame, p: Place): Box => {
  const x = p.cx + BESIDE * p.k;
  return skyAt(f, p, x, 0.965 * f.w - x);
};
/** Where its time stands. */
export const mandirTime = (f: ShowFrame): Box => {
  const { away } = placesOf(f);
  return goesAside(f) && courses(f).aside >= 0.5 ? skyBeside(f, away) : skyOver(f, away);
};

export const mandir: DrawShow = (ctx, f) => {
  const done = f.past !== null;
  const endless = f.left === null;
  const left = f.left ?? 0;
  const past = resting(f.past ?? 0);
  const total = wholeOf(f);
  const grown = done || endless ? 1 : unit(1 - f.share);

  // At zero the eye goes nearer to it, or steps back from it for a message: on its way it is drawn for the larger of the
  // two sizes and laid down smaller.
  const places = placesOf(f);
  const { away, whole, end } = places;
  const way = done ? smooth(unit(past / (f.message ? 620 : 2400))) : 0;
  const p = way === 1 || (done && end.k > away.k) ? end : away;
  const now = placed(f, mix(away.k, end.k, way));
  const size = now.k / p.k;
  if (!done && left < 14_000 && left > 2000) ready(whole, Math.floor((14_000 - left) / 480));
  if (f.message && way < 1) ready(end, Math.floor(past / 24));

  // Before dawn, dawn as its last minute falls, and at zero the morning.
  const near = done || endless ? 1 : smooth(unit(1 - left / Math.min(45_000, total)));
  const rise = endless ? 1 : smooth(unit(past / (f.message ? 700 : 1900)));
  // The horizon goes up as the eye goes nearer, the court is as much deeper; down as it steps back, the sky with it.
  const [far, risen] = [Math.round(away.Y(HORIZON)), away.Y(HORIZON) - now.Y(HORIZON)];
  const deep = f.h + Math.ceil((GROUND - HORIZON) * (whole.k - away.k)) + 2;
  // A message's deep sky stands alone in the end: dawn would shine through at its open sides.
  const before = f.message ? 1 - smooth(unit((rise - 0.7) / 0.3)) : 1;
  for (const [hour, a] of [
    ['night', before],
    ['dawn', before * Math.max(0.75 * grown ** 1.5, near)],
    ['morning', rise],
  ] as const) {
    if (a <= 0) continue;
    ctx.globalAlpha = a;
    const down = Math.max(0, -risen);
    ctx.drawImage(sky(hour, f, far, deep), 0, -risen - down, f.w, (deep * (far + down)) / far);
  }
  ctx.globalAlpha = 1;
  // The sun is near: its light stands in the sky behind the great shikhar.
  glow(ctx, '#ffcf86', now.cx, now.Y(640), 760 * now.k, 0.16 + 0.3 * near - 0.1 * rise);
  glow(ctx, '#ffd487', now.cx, now.Y(300), 300 * now.k, 0.7 * rise);

  // The first of the sun is on the great kalash in the last seconds; after zero it comes down to the ground.
  const come = done ? mix(330, 1050, smooth(unit((past - 250) / 1700))) : mix(60, 330, near);
  const light: Light = { base: 0.05 + 0.2 * grown + 0.15 * near, line: endless ? 1050 : come };
  const { built, time, aside } = courses(f);
  if (!done) numbers(ctx, f, places, aside);
  const all = (on: CanvasRenderingContext2D): void => {
    building(on, p, light, built, time);
    lamps(on, f, p, built, 1 - 0.6 * rise);
    finials(on, f, p, light, built);
  };
  // On its way nearer it is put together on a sheet of its own: its pieces would not fit where pixels are shared.
  const on = size < 1 ? bench('mandir', f.w, f.h) : null;
  if (on) {
    all(on);
    ctx.drawImage(on.canvas, p.cx * (1 - size), p.Y(GROUND) * (1 - size), f.w * size, f.h * size);
  } else all(ctx);
  if (!done) return;
  // No petal falls over the time.
  petals(ctx, f, now, past);
  numbers(ctx, f, places, 1);
};

/** Makes one of its pictures at the size of the end, so that none is to be made at zero. */
function ready(p: Place, n: number): void {
  const name = (Object.keys(ART) as (keyof typeof ART)[])[n];
  if (name) sized(p, name, FRAMES[name.replace(/D(?:awn|ay)$/u, '') as keyof typeof FRAMES]);
}

/** What is laid, and the stones on their way down to it. */
function building(ctx: CanvasRenderingContext2D, p: Place, light: Light, built: number, time: number): void {
  // How long a stone is on its way, as a share of all the building.
  const fall = Math.min(1800, Math.max(420, time * 0.02)) / time;
  for (const { name, foot, courses } of PARTS) {
    const [x0, , x1] = FRAMES[name];
    const coming = courses.findIndex((course) => course.done > built);
    const laid = coming < 0 ? courses.length : coming;
    piece(ctx, p, name, [x0, courses[laid - 1]?.top ?? foot, x1, foot], light);
    for (const { stones } of courses.slice(laid)) {
      const down = stones.filter((stone) => stone.at - fall < built);
      if (down.length === 0) break;
      for (const { frame, at } of down) {
        const q = unit(1 - (at - built) / fall);
        ctx.globalAlpha = smooth(unit(q * 2.2));
        piece(ctx, p, name, frame, light, Math.round(64 * p.k * (1 - q) ** 2));
        ctx.globalAlpha = 1;
      }
    }
  }
}

/** The lamps in the porch, on the balconies and along the balustrades: lit from the middle outwards, a little restless. */
function lamps(ctx: CanvasRenderingContext2D, f: ShowFrame, p: Place, built: number, strong: number): void {
  const lit = between(built, 0.78, 0.98);
  if (lit <= 0) return;
  const { picture: own, left, top } = sized(p, 'lamps', FRAMES.lamps);
  const many = 14;
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < many; i++) {
    const off = Math.abs(i + 0.5 - many / 2) / (many / 2);
    const on = smooth(unit(lit * 2.6 - off * 1.6));
    if (on <= 0) continue;
    const [a, b] = [Math.round((i * own.width) / many), Math.round(((i + 1) * own.width) / many)];
    ctx.globalAlpha = on * strong * (0.88 + 0.07 * Math.sin(f.t / 310) + 0.05 * Math.sin(f.t / 170 + 2));
    ctx.drawImage(own, a, 0, b - a, own.height, left + a, top, b - a, own.height);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** The kalashes and the poles beside them: dark until their second, then gold, and the flag goes up. */
function finials(ctx: CanvasRenderingContext2D, f: ShowFrame, p: Place, light: Light, built: number): void {
  for (const one of FINIALS) {
    const there = settle(between(built, one.there - 0.012, one.there));
    if (there <= 0) continue;
    const age = f.left === null || (f.past ?? 0) >= END_MS ? Infinity : one.second * 1000 - f.left;
    ctx.globalAlpha = smooth(there);
    const own = { base: Math.max(light.base, smooth(unit(age / 420))), line: light.line };
    piece(ctx, p, one.art, one.frame, own, Math.round(26 * p.k * (1 - there)));
    ctx.globalAlpha = 1;
    if (age <= 0) continue;
    flag(ctx, f, p, one, unit(age / HOIST));
    // Its light as it turns to gold, and once more as the morning sun reaches it, from the middle outwards.
    const sun = (f.past ?? 0) - 450 - 3.2 * Math.abs(one.kalash[0]);
    const gleam = Math.max(...[age, sun].map((ms) => Math.sin(Math.PI * unit(ms / 1500)) ** 0.7));
    if (gleam <= 0.01) continue;
    const [x, y, r] = one.kalash;
    glow(ctx, '#ffc65a', p.X(x), p.Y(y), r * 4.2 * p.k, 0.6 * gleam);
    const size = r * 5 * p.k * gleam;
    ctx.globalAlpha = 0.9 * gleam;
    ctx.drawImage(sparkle(), p.X(x - r * 0.3) - size / 2, p.Y(y - r * 0.4) - size / 2, size, size);
    ctx.globalAlpha = 1;
  }
}

const RED = '#c4262a';
/** A flag of the mandir's, white and red: up its pole, opening on its way, then in the wind. */
function flag(ctx: CanvasRenderingContext2D, f: ShowFrame, p: Place, one: Finial, up: number): void {
  if (!one.pole) return;
  const great = one.second === 0;
  const tall = (great ? 30 : 19) * p.k;
  const long = tall * 1.75 * mix(0.35, 1, smooth(unit(up * 1.6 - 0.5)));
  const { x, top, foot } = one.pole;
  const y = p.Y(mix(foot - 6, top + (great ? 20 : 13), settle(up)));
  const from = p.X(x) + 0.8 * p.k;
  const n = 9;
  // A place on the cloth: u from the pole out, v from its upper edge down; its end is cut in like a swallow's tail.
  const at = (u: number, v: number): [number, number] => [
    from + long * u * (1 - 0.24 * u * u * (1 - Math.abs(2 * v - 1))),
    y + tall * (v + u * n * (0.015 * Math.sin(u * 7 - f.t / 210 + x) + 0.03 * Math.sin(f.t / 900 + x))),
  ];
  const strip = (a: number, b: number, ink: string, u0 = 0, u1 = 1): void => {
    ctx.fillStyle = ink;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) ctx.lineTo(...at(mix(u0, u1, i / n), a));
    ctx.lineTo(...at(u1, (a + b) / 2));
    for (let i = n; i >= 0; i--) ctx.lineTo(...at(mix(u0, u1, i / n), b));
    ctx.fill();
  };
  strip(0, 1, '#fbf6ee');
  strip(0, 0.17, RED);
  strip(0.83, 1, RED);
  strip(0.4, 0.6, RED, 0, 0.24);
  strip(0.4, 0.6, RED, 0.52, 0.8);
  // Its folds: a soft shade that goes along it with the wave.
  for (let i = 1; i < n; i++) {
    ctx.globalAlpha = 0.2 * unit(Math.cos(i * 0.78 - f.t / 210 + x));
    strip(0, 1, '#2a1410', (i - 0.5) / n, (i + 0.5) / n);
  }
  ctx.globalAlpha = 1;
}

const PETALS = ['#ff9b1f', '#ffc12e', '#fff3da', '#e8451f'] as const;
/** Flower petals, turning on their slow way down; as all comes to rest the last of them lies on the steps. */
function petals(ctx: CanvasRenderingContext2D, f: ShowFrame, p: Place, past: number): void {
  const r = 6.5 * p.k;
  for (let i = 0; i < 90; i++) {
    const q = unit((past - 520 * chance(i, 11)) / (1450 + 500 * chance(i, 12)));
    if (q <= 0) continue;
    // Where it comes to lie: on the steps, which widen towards us, or along their foot.
    const down = i % 3 === 0 ? mix(868, GROUND, chance(i, 14)) : mix(762, 876, chance(i, 14));
    const reach = i % 3 === 0 ? 520 : mix(112, 200, (down - 746) / 138);
    const lies = p.X((2 * chance(i, 13) - 1) * reach);
    const x = lies + (1 - q) * 90 * p.k * Math.sin(q * 8 + i);
    const y = mix(-0.04 * f.h, p.Y(down), q);
    const turn = q * 7 + i;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(turn * 1.3)));
    ctx.globalAlpha = 0.95 * smooth(unit(q * 8));
    ctx.fillStyle = PETALS[i % PETALS.length] ?? PETALS[0];
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.5, r, 0, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
  }
}

const leave = (p: number) => ({ dy: 0.03 * p, alpha: 1 - smooth(p), scale: mix(1, 0.96, p) });

/** The time in the sky, `aside` of its way from above the mandir to the right of the great shikhar (0 to 1). */
function numbers(ctx: CanvasRenderingContext2D, f: ShowFrame, { away, end }: Places, aside: number): void {
  const last = lastSecond(f);
  const arrive = (come: number) => ({
    dy: -0.07 * (1 - settle(come * 1.5)),
    alpha: smooth(unit(come * 3.2 - 0.3)),
    scale: mix(last === null ? 1.05 : 1.16, 1, settle(come * 1.2)),
  });
  const write = (text: string, was: string, box: Box): void => {
    drawCarved(ctx, { ...f, text, was }, box, metalFor(f, METALS.gold), arrive, leave);
  };
  const beside = goesAside(f);
  const above = skyOver(f, away);
  const right = (p: Place): Box => skyBeside(f, p);
  // A second alone stands close to the shikhar, in the room of two digits.
  const side = right(away);
  const alone = beside ? { ...side, w: Math.min(side.w, 1.3 * side.h) } : above;
  if (f.past !== null) {
    const first = f.since >= f.past;
    const goes = first ? 1 - smooth(unit(f.since / 110)) : 0;
    if (goes > 0) {
      ctx.globalAlpha = goes;
      write('1', '1', alone);
      ctx.globalAlpha = 1;
    }
    // One that stays at zero has its 0:00 at once, whole beside the shikhar.
    if (f.text !== '') write(f.text, first ? ' ' : f.was, beside ? right(end) : above);
    return;
  }
  if (last !== null) write(String(last), String(last + 1), alone);
  else if (!beside || aside === 0) write(f.text, f.was, above);
  else if (aside === 1) write(f.text, f.was, side);
  else {
    const [tall, less] = [above, side].map((box) => cells(f, box, 0.02)[0]?.h ?? 1) as [number, number];
    const scale = mix(1, less / tall, aside);
    ctx.save();
    ctx.translate(mix(above.x + above.w / 2, side.x + side.w / 2, aside), above.y + above.h / 2);
    ctx.scale(scale, scale);
    write(f.text, f.was, { ...above, x: -above.w / 2, y: -above.h / 2 });
    ctx.restore();
  }
}
