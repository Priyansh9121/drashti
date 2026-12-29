import { art } from '../art';
import type { DrawShow, ShowFrame } from '../frame';
import {
  between,
  chance,
  clear,
  labelled,
  lastSecond,
  mix,
  quietLabel,
  resting,
  settle,
  smooth,
  unit,
} from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import { layOn, oneChip } from '../one-chip';
import cast from '../rendered-pictures/race/cast.webp';
import country from '../rendered-pictures/race/country.webp';
import front from '../rendered-pictures/race/front.webp';
import still from '../rendered-pictures/race/still.webp';
import { type Hour, Race, type Row } from './race-gl';
import type { CAST } from './race-places';
import { KIND } from './race-shaders';
import {
  BED,
  type Hare,
  HIT,
  hareOf,
  hop,
  ROAD,
  type Scene,
  sceneOf,
  shaken,
  sleptFor,
  stretch,
  THUD,
  TOSSED,
} from './race-story';
import { type Ground, groundOf, HIGH, raceNumber, raceTime, WIDE } from './race-toys';

/*
 * “Tortoise and hare” (alpha.31; alpha.32: real animals): an early morning on a country path, from our own Blender render.
 * race-story.ts says where the two are at each moment; here they are laid over the country, a sheet for each pose, with
 * their shade and dust, and the numbers over all. Nothing ever stands before the numbers.
 */
const chip = oneChip('race', () => new Race());
const ART = art('race', { country, cast, front, still }, chip, ['still']);

/** What lies behind words that come. */
const hush = '#10120f';
/** A thing farther up the picture is farther away, and smaller: all of it, by the height of the ground it stands on. */
const near = (y: number): number => 1 - (ROAD - y) * 0.0014;

type Name = keyof typeof CAST;
/** The shade of each pose, or of the one most like it. */
const shadeOf = (pose: Hare['pose']): Name | null => {
  if (pose === 'sleep') return 'shadeSleep';
  if (pose === 'slip') return 'shadeSlip';
  if (pose === 'press0' || pose === 'press1') return 'shadePress0';
  if (pose === 'run2' || pose === 'run3' || pose === 'run4') return 'shadeRun3';
  if (pose.startsWith('run')) return 'shadeRun0';
  return pose === 'hang' || pose === 'shock' ? null : 'shadeSmile';
};
const DEEP = 0.74;

function layHare(row: Row, h: Hare): void {
  const { x, y, high = 0, left = false, tall = 1, turn = 0, breath = 0, was, still: rest = 0 } = h;
  const lay = (pose: Hare['pose'], there: number): void => {
    // Where he lies and where he was rendered are one: he is as large there as he was.
    const size = pose === 'sleep' ? 1 : near(y);
    const asleep = pose === 'sleep';
    row.lay(pose, x, y - high, {
      wide: (left ? -1 : 1) * size * (h.wide ?? 1),
      tall: size * tall,
      turn,
      there,
      kind: asleep ? KIND.breath : pose === 'hang' ? KIND.flap : KIND.picture,
      own: asleep ? 0.0052 * breath : pose === 'hang' ? 0.085 * breath : 0,
    });
  };
  lay(h.pose, 1);
  if (was !== undefined && was !== h.pose) lay(was, rest);
}
/** The soft dark where he stands, fainter the higher he is; in the air it is a small one under him. */
function layShade(row: Row, h: Hare): void {
  const { x, y, high = 0, left = false, was, still: rest = 0 } = h;
  const lay = (pose: Hare['pose'], there: number): void => {
    const name = shadeOf(pose);
    const size = near(y);
    const a = (DEEP * there) / (1 + high / 70);
    if (name)
      row.lay(name, x - high * 0.9, y, {
        wide: (left ? -1 : 1) * size,
        tall: size,
        there: a,
        kind: KIND.shade,
      });
    else row.lay('shadeRun0', x - high * 0.9, y, { wide: 0.7, tall: 0.8, there: a, kind: KIND.shade });
  };
  const old = was === undefined || was === h.pose ? 0 : rest;
  lay(h.pose, 1 - old);
  if (was !== undefined && old > 0) lay(was, old);
}

/** His legs: the foot's place from the point he stands on, how far over it the hip is, and which part of a pair of steps it takes. */
const LEGS = {
  leg0: [70.9, 14.8, 86, 0],
  leg1: [114.1, -19.6, 80, 0.5],
  leg2: [-111.5, 8.3, 90, 0.56],
  leg3: [-58.6, -24.1, 82, 0.06],
} as const;
/** How the tortoise is seen: where, how high over the road, how he is turned, how large, glad or not. */
interface Slow {
  x: number;
  high: number;
  turn: number;
  size: number;
  glad: number;
}
function layTortoise(row: Row, s: Scene, { x, high, turn, size, glad }: Slow): void {
  const { f, on } = s;
  const n = lastSecond(f);
  const beat = f.left === null ? on : 1e9 - Math.max(0, f.left) + (f.past === null ? 0 : resting(f.past));
  // In a hurry at last: as quick as he can, which is not very.
  const long = n === null ? 2000 : n > 3 ? 1000 : 500;
  const step = f.past !== null ? (beat / 760) % 1 : (beat / long) % 1;
  // Past the sleeper he goes on the tips of his toes.
  const slept = sleptFor(s);
  const tip = slept < 0 ? 0 : smooth(between(slept, 0, 900)) * smooth(between(Math.abs(x - BED.x), 420, 300));
  const stride = f.past !== null ? 14 : Math.min(26, Math.max(11, long * 0.012));
  const [c, sn] = [Math.cos(turn) * size, Math.sin(turn) * size];
  const y = ROAD - high;
  // A point of his, wherever he is turned.
  const px = (dx: number, dy: number): number => x + dx * c - dy * sn;
  const py = (dx: number, dy: number): number => y + dx * sn + dy * c;
  const twice = Math.sin(4 * Math.PI * step + 0.6);
  const bob = -1.6 * twice - 5 * tip;
  const leg = (name: keyof typeof LEGS): void => {
    const [dx, dy, tall, part] = LEGS[name];
    const p = (step + part) % 1;
    // A third of the time it is in the air and swings forwards; then it stands, and the ground goes back under it.
    const swings = p < 0.36;
    const to = swings ? mix(-1, 1, smooth(p / 0.36)) : mix(1, -1, (p - 0.36) / 0.64);
    const up = swings ? Math.sin((Math.PI * p) / 0.36) * (10 + 9 * tip) : 0;
    const lean = -(to * stride) / tall;
    // It turns about the hip, which goes up and down with him.
    const [hx, hy] = [dx - 6, dy - tall + bob * 0.6 - up * 0.55];
    const bent = lean + (swings ? 0.18 * Math.sin((Math.PI * p) / 0.36) : 0);
    const fx = hx + 6 * Math.cos(bent) - tall * Math.sin(bent);
    const fy = hy + 6 * Math.sin(bent) + tall * Math.cos(bent) + (swings ? 0 : -bob * 0.6);
    row.lay(name, px(fx, fy), py(fx, fy), { wide: size, tall: size, turn: turn + bent });
  };
  leg('leg3');
  leg('leg1');
  row.lay('trunk', px(0, bob), py(0, bob), { wide: size, tall: size, turn });
  leg('leg2');
  leg('leg0');
  // The neck slides out from under the scarf, a little upwards; the head nods as he goes.
  const out = stretch(f);
  const sway = 0.012 * Math.sin(2 * Math.PI * step + 1) - 0.16 * unit(out / 200);
  const [nx, ny] = [out - 4 * unit(1 - out / 40) * unit(twice), bob - 0.1 * out];
  // It turns about where it comes out of the scarf.
  const pivot = [80, -110] as const;
  const ax = pivot[0] + nx - pivot[0] * Math.cos(sway) + pivot[1] * Math.sin(sway);
  const ay = pivot[1] + ny - pivot[0] * Math.sin(sway) - pivot[1] * Math.cos(sway);
  const headAt = { wide: size, tall: size, turn: turn + sway };
  row.lay('head0', px(ax, ay), py(ax, ay), headAt);
  if (glad > 0) row.lay('head1', px(ax, ay), py(ax, ay), { ...headAt, there: glad });
  row.lay('shell', px(0, bob), py(0, bob), {
    wide: size,
    tall: size,
    turn: turn + 0.006 * Math.sin(2 * Math.PI * step),
  });
}

/** The ribbon hangs between its posts; torn, `ms` after, its two halves fly apart and hang down. */
const [FAR, CLOSE] = [
  [1657, 808],
  [1849, 895],
] as const;
const PIECES = 10;
function layRibbon(row: Row, t: number, ms: number | null): void {
  const at = (post: readonly [number, number], way: number, q: number): [number, number] => {
    // Whole: along its own sheet, breathing a little in the wind.
    const x0 = mix(FAR[0], CLOSE[0], way > 0 ? q / 2 : 1 - q / 2);
    const wind =
      Math.sin((x0 - FAR[0]) / 31 - t / 420) *
      2.2 *
      Math.sin((Math.PI * (x0 - FAR[0])) / (CLOSE[0] - FAR[0]));
    const y0 = mix(FAR[1], CLOSE[1], way > 0 ? q / 2 : 1 - q / 2) + wind;
    if (ms === null) return [x0, y0];
    const p = settle(between(ms, 0, 620));
    const long = 104 * q;
    const wave = Math.sin(q * 6 - ms / 80) * 15 * q * Math.exp(-ms / 420) + Math.sin(q * 5) * 5;
    // Thrown outwards first, then it falls.
    const fly = unit(ms / 60) * Math.exp(-ms / 210);
    const angle = mix(0, Math.PI / 2, p);
    const x1 = post[0] + way * (long * Math.cos(angle) * 0.86 - 34 * fly * q) + wave * p;
    const y1 =
      post[1] +
      long * Math.sin(angle) -
      46 * fly * q +
      way * long * Math.cos(angle) * 0.45 +
      wave * (1 - p) * 0.5;
    const k = unit(ms / 70);
    return [mix(x0, x1, k), mix(y0, y1, k)];
  };
  for (const [post, way] of [
    [FAR, 1],
    [CLOSE, -1],
  ] as const) {
    let [x, y] = at(post, way, 0);
    for (let i = 1; i <= PIECES; i++) {
      const q = i / PIECES;
      const [x2, y2] = at(post, way, q);
      const [dx, dy] = [x2 - x, y2 - y];
      const l = Math.hypot(dx, dy) || 1;
      const wide = mix(way > 0 ? 17 : 24, 20, q) * (ms === null ? 1 : 1 - 0.35 * q * unit(ms / 300));
      const [u, v] = way > 0 ? [(q - 1 / PIECES) / 2, q / 2] : [1 - (q - 1 / PIECES) / 2, 1 - q / 2];
      // A little longer than it is, so that no gap is seen between two.
      const m = 1 + 1.2 / l;
      row.strip(x, y, dx * m, dy * m, ((-dy * wide) / l) * way, ((dx * wide) / l) * way, u, v);
      [x, y] = [x2, y2];
    }
  }
}

/** Paper from both posts, in the colours of the race. */
const PAPERS = [
  [0.86, 0.5, 0.08],
  [0.88, 0.3, 0.06],
  [0.86, 0.78, 0.62],
  [0.1, 0.22, 0.62],
  [0.8, 0.62, 0.2],
] as const;
function layPaper(row: Row, s: Scene, many: number): void {
  const ms = s.f.past ?? 0;
  for (let i = 0; i < many; i++) {
    const sec = (ms - 260 * chance(i, 21)) / 1000;
    if (sec <= 0) continue;
    const side = i % 2 === 0;
    const from = side ? [1668, 520] : [1846, 500];
    const slowed = (1 - Math.exp(-2.3 * sec)) / 2.3;
    const go = side ? -mix(80, 1300, chance(i, 22)) : mix(-620, 260, chance(i, 23));
    const size = mix(4.5, 9.5, chance(i, 26));
    const floor = mix(930, 1046, chance(i, 25));
    const y = (from[1] ?? 0) - mix(260, 980, chance(i, 24)) * slowed + 540 * (sec - slowed);
    const lies = y >= floor;
    const x = (from[0] ?? 0) + go * slowed + Math.sin(sec * 5 + i) * 9 * unit(sec);
    const face = Math.cos(sec * 7 + i * 1.7);
    const shine = lies ? 0.72 : 0.62 + 0.38 * Math.abs(face);
    const [a, b, c] = PAPERS[i % PAPERS.length] ?? PAPERS[0];
    row.spot(KIND.paper, x, Math.min(y, floor), size, 1, {
      a: a * shine,
      b: b * shine,
      c: c * shine,
      turn: lies ? i : i + sec * (3 + (i % 5)),
      thin: lies ? 0.24 : 0.12 + 0.5 * Math.abs(face),
    });
  }
}

/** The butterfly comes to his toe once he sleeps, opens and shuts its wings, and is gone when he wakes. */
const TOE = [1226, 647] as const;
function layButterfly(row: Row, s: Scene, slept: number, woke: number): void {
  const t = s.f.t;
  let [x, y]: [number, number] = [TOE[0], TOE[1]];
  let open: number;
  if (woke >= 0) {
    if (woke > 1500) return;
    const p = woke / 1500;
    x += 420 * p + 26 * Math.sin(woke / 130);
    y -= 520 * p ** 0.8 - 22 * Math.sin(woke / 90);
    open = 0.5 + 0.5 * Math.sin(woke / 26);
  } else {
    const comes = between(slept, 5200, 8400);
    if (comes <= 0) return;
    const far = 1 - smooth(comes);
    x += far * (430 + 60 * Math.sin(slept / 330));
    y -= far * (250 + 70 * Math.sin(slept / 240));
    open = comes < 1 ? 0.5 + 0.5 * Math.sin(slept / 30) : 0.5 + 0.5 * Math.sin(t / 620);
  }
  const name = open > 0.66 ? 'fly0' : open > 0.33 ? 'fly1' : 'fly2';
  row.lay(name, x, y, { there: woke >= 0 ? unit((1500 - woke) / 300) : unit((slept - 5200) / 300) });
}
/** The bubble at a sleeper's nose grows and shrinks with his breath; as he wakes it bursts. */
function layBubble(row: Row, breath: number, there: number, ms: number): void {
  const r = (9 + 21 * breath) * there * unit((ms - 1200) / 700);
  if (r > 1) row.lay('bubble', 851 + r * 0.72, 722 - r * 0.62, { wide: r / 46, tall: r / 46, there: 0.92 });
}

/** Zero: where the tortoise is; his neck snaps back, he is through, and then he is in the air. */
function winner({ f, slow, place }: Scene): Slow {
  if (f.past === null) return { x: slow, high: 0, turn: 0, size: 1, glad: 0 };
  const ms = resting(f.past);
  const tossed = f.message ? 0 : between(ms, TOSSED[0], TOSSED[1]);
  const glad = smooth(between(ms, 380, 520));
  const x = mix(slow + 34 * smooth(between(ms, 120, 900)), place + 6, smooth(tossed));
  const shakes = 20 * hop((ms - THUD - 40) / 300);
  return {
    x,
    high: tossed > 0 ? 440 * settle(tossed) + 90 * hop(tossed) : shakes,
    turn: -0.22 * hop(tossed) - 0.05 * tossed,
    size: 1,
    glad,
  };
}

/** All that is seen but the country, laid in its order. */
function layAll(row: Row, s: Scene): void {
  const { f } = s;
  row.many = 0;
  const past = f.past === null ? -1 : resting(f.past);
  const h = hareOf(s);
  const t = winner(s);
  const onRoad = past < TOSSED[0] || f.message;
  const last = lastSecond(f);
  const slept = sleptFor(s);
  const woke = last !== null && s.whole > 12_000 ? 10_000 - (f.left ?? 0) : -1;
  if (h) layShade(row, h);
  row.lay('shadeWhole', t.x, ROAD, {
    there: (DEEP * (onRoad ? 1 : 0.5)) / (1 + t.high / 90),
    kind: KIND.shade,
  });
  // The dust lies already in the row's end: it was told as the hare was asked for, and is laid after the shade.
  for (const [x, y, r, a, n] of balls) row.spot(KIND.dust, x, y, r, a, { a: n * 3.7, b: n * 1.9 });
  if (h && !h.front) layHare(row, h);
  if (h?.pose === 'sleep') layBubble(row, h.breath ?? 0, 1, slept >= 0 ? slept : 9000);
  if (slept >= 0 || woke >= 0) layButterfly(row, s, slept, woke);
  layTortoise(row, s, t);
  if (h?.front) layHare(row, h);
  if (f.left !== null) layRibbon(row, f.t, f.past === null ? null : past);
  row.front();
  if (past >= 0) {
    layCup(row, past);
    layPaper(row, s, f.message ? 50 : 110);
  }
  layMotes(row, s);
}
/** The cup comes down beside the gate, and is far too large for the one who has won it. */
function layCup(row: Row, ms: number): void {
  const falls = between(ms, THUD - 330, THUD);
  if (falls <= 0) return;
  const thud = ms - THUD;
  const squash = thud > 0 ? 0.13 * Math.exp(-thud / 110) * Math.cos(thud / 45) : 0;
  const [x, y] = [1748, 1024];
  row.lay('shadeCup', x, y, { there: DEEP * falls, kind: KIND.shade });
  for (let i = 0; i < 9 && thud > 0; i++) {
    const age = (thud - i * 20) / (560 + 280 * chance(i, 7));
    if (age > 0 && age < 1)
      row.spot(
        KIND.dust,
        x + (i / 8 - 0.5) * 400 * settle(age),
        y - 14,
        mix(44, 80, chance(i, 6)) * (0.45 + 0.75 * Math.sqrt(age)),
        0.62 * (1 - age),
        { a: i, b: 5 },
      );
  }
  row.lay('cup', x, y - (1 - falls * falls) * 1150, {
    wide: 1.12 * (1 + squash * 0.7),
    tall: 1.12 * (1 - squash),
  });
}
/** Seeds and dust in the low sun. */
function layMotes(row: Row, s: Scene): void {
  const t = s.f.t / 1000;
  for (let i = 0; i < 26; i++) {
    const far = chance(i, 51);
    const long = s.g.w + 80;
    const x =
      s.from -
      40 +
      ((((chance(i, 52) * long - t * mix(7, 22, far) + 22 * Math.sin(t * 0.31 + i)) % long) + long) % long);
    const y = mix(440, 990, chance(i, 53)) + 26 * Math.sin(t * 0.23 + i * 2.1);
    row.spot(
      KIND.mote,
      x,
      y,
      mix(2.2, 6, far * far),
      (0.1 + 0.22 * chance(i, 54)) * (0.65 + 0.35 * Math.sin(t * 0.7 + i * 1.3)),
    );
  }
}

/** The balls of dust of this frame: where, how large, how much of it is there, its number. */
const balls: [number, number, number, number, number][] = [];
function dust(x: number, y: number, r: number, age: number, n: number): void {
  if (age <= 0 || age >= 1 || balls.length >= 64) return;
  const there = 0.72 * unit(age * 9) * (age < 0.3 ? 1 : 1 - (age - 0.3) / 0.7);
  balls.push([x, y - r * 0.55 * age, r * (0.45 + 0.75 * Math.sqrt(age)), there, n]);
}

/** The light: with the time that goes the morning comes. */
function hourOf(f: ShowFrame): Hour {
  const n = lastSecond(f);
  const g = groundOf(f);
  const alone = n !== null || (f.past !== null && f.past < 420);
  const box = alone ? raceNumber(f) : raceTime(f);
  const came = n === 10 ? smooth(unit(f.since / 350)) : 1;
  const small = raceTime(f);
  const [y, tall] =
    n === 10
      ? [mix(small.y + small.h / 2, box.y + box.h / 2, came), mix(small.h, box.h, came)]
      : [box.y + box.h / 2, box.h];
  const after = f.past === null ? 0 : smooth(unit(f.past / 420));
  const high = f.past === null ? tall : mix(raceNumber(f).h, small.h, after);
  const at = f.past === null ? y : mix(raceNumber(f).y + raceNumber(f).h / 2, small.y + small.h / 2, after);
  return {
    seconds: f.t / 1000,
    morning: f.left === null ? 0.8 : 1 - 0.75 * f.share ** 0.8,
    glad: f.past === null ? 0 : smooth(unit(f.past / 900)),
    dusk: 0.6,
    // Under a label the dusk begins with it.
    time: [
      g.x + f.w / 2 / g.one,
      g.y + (at - (labelled(f) ? 0.13 * f.h : 0)) / g.one,
      mix(520, 430, n === null ? 0 : came),
      (high * 0.72 + (labelled(f) ? 0.15 * f.h : 0)) / g.one,
    ],
  };
}

/** The numbers, over all; as the hare runs into one it leans, and stands again. */
function drawNumbers(ctx: CanvasRenderingContext2D, f: ShowFrame): void {
  const alone = raceNumber(f);
  const lean = lastSecond(f) === 5 ? shaken(f.since - HIT) : 0;
  ctx.save();
  if (lean !== 0) {
    const [x, y] = [f.w / 2, alone.y + alone.h * 0.95];
    ctx.translate(x, y);
    ctx.rotate(lean);
    ctx.translate(-x, -y);
  }
  drawTime(ctx, f, raceTime(f), alone, { hush, quiet: 0, from: 1.14, to: 0.78 });
  ctx.restore();
}

const WOOD = '#23261f';
/** From the dark of the wood to nothing. */
function fades(g: CanvasGradient): CanvasGradient {
  g.addColorStop(0, WOOD);
  g.addColorStop(1, clear(WOOD, 0));
  return g;
}
/** Without a chip: he sleeps and is passed. Above the picture the wood goes on in the dark, on its left the meadow as in a mirror, but no second sleeper. */
function drawStill(ctx: CanvasRenderingContext2D, f: ShowFrame, g: Ground): void {
  const [x, y] = [-g.x * g.one, -g.y * g.one];
  const [w, h] = [WIDE * g.one, HIGH * g.one];
  ctx.fillStyle = WOOD;
  ctx.fillRect(0, 0, f.w, f.h);
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(ART.still, x, y, w, h);
  if (x > 1) {
    ctx.translate(x + 1, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(ART.still, 0, y, w, h);
    ctx.fillStyle = fades(ctx.createLinearGradient(w * 0.3, 0, w * 0.06, 0));
    ctx.fillRect(w * 0.06, 0, w, f.h);
  }
  ctx.restore();
  if (y < 1) return;
  ctx.fillStyle = fades(ctx.createLinearGradient(0, y, 0, y + h * 0.36));
  ctx.fillRect(0, y - 1, f.w, h * 0.36 + 1);
}

export const race: DrawShow = (ctx, f) => {
  const own = chip.here();
  const g = groundOf(f);
  let drawn = false;
  if (own) {
    balls.length = 0;
    layAll(own.row, sceneOf(f, dust));
    drawn = own.draw(f.w, f.h, g, hourOf(f));
  }
  if (own && drawn) layOn(ctx, own.canvas, f.w, f.h);
  else {
    drawStill(ctx, f, g);
  }
  quietLabel(ctx, f, 0.4);
  if (f.message) drawQuiet(ctx, f, hush, 0.9 * smooth(unit((f.past ?? 0) / 700)));
  drawNumbers(ctx, f);
};
