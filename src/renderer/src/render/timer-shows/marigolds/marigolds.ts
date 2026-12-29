import { art } from '../art';
import { type Box, type DrawShow, END_MS, type ShowFrame } from '../frame';
import { between, chance, labelled, mix, quietLabel, resting, settle, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import { layOn, oneChip } from '../one-chip';
import far from '../rendered-pictures/marigolds/far.webp';
import flow from '../rendered-pictures/marigolds/flow.webp';
import front from '../rendered-pictures/marigolds/front.webp';
import left from '../rendered-pictures/marigolds/left.webp';
import mid from '../rendered-pictures/marigolds/mid.webp';
import petals from '../rendered-pictures/marigolds/petals.webp';
import right from '../rendered-pictures/marigolds/right.webp';
import shafts from '../rendered-pictures/marigolds/shafts.webp';
import still from '../rendered-pictures/marigolds/still.webp';
import { Garden, type GardenSeen } from './marigolds-gl';
import { ROUND, STAGES } from './marigolds-shaders';

/*
 * Garden of marigolds (alpha.32; the owner's list of 25 Dec): rows of marigolds before a wood in the morning. It begins at
 * first light; the sun's shafts grow and the two great blossoms open as the time goes. With each of the last ten numbers
 * one of them opens a ring of petals and lets a drop of dew go; at zero the sun is there, and wind takes loose petals by.
 */
const chip = oneChip('marigolds', () => new Garden());
const ART = art('marigolds', { far, shafts, mid, left, right, flow, front, petals, still }, chip, [
  'still',
  'petals',
]);

/** So many points of the picture are seen across a 16:9 screen: a little is kept at its sides for the wind. */
const ACROSS = 1872;
const UP = (ACROSS * 9) / 16;
/** At most so many are seen from top to foot: above the wood there is only sky. */
const MOST_UP = 1480;
/** The picture's own height, and what of it lies above. */
const HIGH = 1080;

/** How far the great blossoms are open as the last ten numbers begin, and at zero. */
const HALF = 1;
const FULL = STAGES - 1;
/** How long a ring of petals takes to open, ms. */
const RING = 850;
/** A count up opens them in this long, ms. */
const COUNTED = 300_000;

/** Where a drop hangs from the petals before each of the last ten numbers, 10 first: left and right in turn. */
const DROPS = [
  [339, 718],
  [1661, 754],
  [470, 750],
  [1510, 784],
  [283, 780],
  [1624, 819],
  [402, 784],
  [1700, 828],
  [462, 818],
  [1574, 856],
] as const;
/** It swells so long before its number, and is gone so long after it, ms. */
const [SWELLS, FALLS] = [420, 560];

/** What lies behind words that come. */
const hush = '#130e04';

/** How far the last ten numbers have come in milliseconds, 0 to 10 000: past it the show is over. */
const late = (f: ShowFrame): number => (f.left === null ? 0 : Math.min(10_000, Math.max(0, 10_000 - f.left)));

/** How far the time before the last ten seconds has gone, 0 to 1: a clock has its day, a count up makes it. */
function gone(f: ShowFrame): number {
  if (f.left === null) return f.counted === null ? 1 : unit(f.counted / COUNTED);
  const total = f.share > 0 ? f.left / f.share : 0;
  return total <= 10_001 ? 1 : unit((total - f.left) / (total - 10_000));
}

/** How far a great blossom is open: `turn` 0 opens with 10, 8, 6, 4, 2 and 1 with 9, 7, 5, 3, 1; null with each of them. */
export function openNow(f: ShowFrame, turn: 0 | 1 | null): number {
  const before = gone(f);
  if (f.left === null) return FULL * smooth(before);
  if (f.past !== null) return FULL;
  const ms = late(f);
  const [first, every, rings] = turn === null ? [0, 1000, 10] : [turn * 1000, 2000, 5];
  const n = Math.max(0, Math.floor((ms - first) / every));
  const rung = ms < first ? 0 : n + smooth(unit((ms - first - n * every) / RING));
  return mix(HALF * before, FULL, Math.min(1, rung / rings));
}

/** The part of the picture that is seen: a high screen has more sky, a narrow one the blossom on the right alone, a wide one no foot. */
export function gardenFrom(w: number, h: number): GardenSeen['from'] {
  const shape = w / h;
  if (shape >= 16 / 9) {
    const up = ACROSS / shape;
    return [(1920 - ACROSS) / 2, mix(13, 300, unit((UP - up) / (UP / 2))), ACROSS, up];
  }
  const up = Math.min(MOST_UP, UP + 0.6 * (ACROSS / shape - UP));
  const across = up * shape;
  const middle = mix(1440, 960, unit((across - 840) / 660));
  return [Math.max(24, Math.min(1896 - across, middle - across / 2)), 1066 - up, across, up];
}

/** A place about the middle of the screen, `y` and `h` in points of the picture. */
function placed(f: ShowFrame, y: number, wide: number, high: number): Box {
  const [, top, across, up] = gardenFrom(f.w, f.h);
  const size = f.w / across;
  // On a wide screen the sky is low, and the time between the blossoms.
  const lower = mix(0, 172, unit((UP - up) / (UP / 2)));
  const w = Math.min(wide * size, f.w * 0.88);
  const h = high * size;
  const at = (y + lower - top) * size;
  return { x: (f.w - w) / 2, y: labelled(f) ? Math.max(at, f.h * 0.285) : at, w, h };
}
/** The time stands before the dark wood, over the rows. */
export const marigoldsTime = (f: ShowFrame): Box => placed(f, 210, 780, 250);
/** Each of the last numbers stands there too, large. */
export const marigoldsNumber = (f: ShowFrame): Box => placed(f, 172, 600, 330);

const wave = (seconds: number, times: number, from: number): number =>
  Math.sin(2 * Math.PI * ((seconds * times) / ROUND + from));

/** What is seen at a moment. */
export function gardenView(f: ShowFrame): Omit<GardenSeen, 'from' | 'time'> {
  const past = f.past === null ? null : resting(f.past);
  const seconds = (f.t - (f.past ?? 0) + (past ?? 0)) / 1000;
  const before = gone(f);
  const ms = late(f);
  // The last three numbers: the sun warms a step, and a breath of wind comes over the rows; at zero it reaches us.
  let [warm, near, strong] = [0, 0, 0];
  for (let n = 3; n > 0; n--) warm += 0.09 * smooth(unit((ms - 10_000 + n * 1000) / 700));
  if (past === null && ms > 7000) {
    const u = (ms % 1000) / 1000;
    [near, strong] = [mix(-0.3, 1.25, u), Math.sin(Math.PI * u) * (0.55 + 0.15 * Math.floor(ms / 1000 - 7))];
  }
  let push = 0;
  if (past !== null) {
    warm = 0.27 + 0.42 * smooth(unit(past / 1100));
    const u = unit(past / 900);
    [near, strong] = [mix(-0.3, 1.25, u), Math.sin(Math.PI * u)];
    const after = Math.max(0, past - 620);
    push = smooth(unit((past - 120) / 500)) * Math.exp(-after / 620) * Math.cos(after / 290);
  }
  // Never in step, and more the nearer they are.
  const sway = [
    5 * wave(seconds, 9, 0) + 2.6 * wave(seconds, 16, 0.3) + 27 * push,
    4 * wave(seconds, 10, 0.4) + 2.2 * wave(seconds, 19, 0.1) + 20 * push,
    5 * wave(seconds, 8, 0.7) + 2.6 * wave(seconds, 17, 0.9) + 24 * push,
    8 * wave(seconds, 7, 0.2) + 4 * wave(seconds, 13, 0.6) + 46 * push,
  ] as const;
  const narrow = f.w / f.h < 0.85;
  const day =
    f.past === null ? 0.92 * before + 0.03 * (ms / 10_000) : mix(0.95, 1, smooth(unit(f.past / 900)));
  return {
    age: ((seconds % ROUND) + ROUND) % ROUND,
    day,
    warm,
    sway,
    open: [
      openNow(f, 0),
      openNow(f, narrow ? null : 1),
      mix(0.1, 1, smooth(before)) + 0.25 * unit(warm / 0.69),
      warm * 0.7,
    ],
    gust: [near, strong, labelled(f) ? 0.55 : 0],
    drop: dropNow(f),
  };
}

/** The drop of dew of this moment: it swells under a petal, lets go with its number, and falls. */
function dropNow(f: ShowFrame): GardenSeen['drop'] {
  if (f.left === null || f.past !== null) return [0, 0, 0, 0];
  const nth = Math.round((10_000 - f.left - 70) / 1000);
  const at = 10_000 - f.left - nth * 1000;
  const place = DROPS[nth];
  if (!place || at < -SWELLS || at > FALLS) return [0, 0, 0, 0];
  const [x, y] = place;
  const fall = Math.max(0, at) / 1000;
  const size = 11 * smooth(between(at, -SWELLS, -60)) * (1 - smooth(between(at, FALLS - 130, FALLS)));
  const glint = Math.exp(-(((at - 40) / 95) ** 2));
  return [x, y + 9 * smooth(between(at, -SWELLS, 0)) + 850 * fall ** 2, size, 0.9 * glint];
}

/** How many loose petals the wind takes by at zero; the first of them pass close to us. */
const LOOSE = 60;
const CLOSE = 7;
/** Loose petals, up from the rows and across before the wind, and down again: gone before the end. */
function drawPetals(ctx: CanvasRenderingContext2D, f: ShowFrame): void {
  if (f.past === null || f.past >= END_MS || ART.petals.width < 512) return;
  const past = resting(f.past);
  const [fromX, fromY, across] = gardenFrom(f.w, f.h);
  const size = f.w / across;
  const time = marigoldsTime(f);
  const [midX, midY] = [time.x + time.w / 2, time.y + time.h / 2];
  for (let i = LOOSE - 1; i >= 0; i--) {
    const close = i < CLOSE;
    const born = close ? 110 + 150 * i : 60 + 760 * chance(i, 1);
    const life = close ? 1050 : 2470 - born;
    const p = (past - born) / life;
    if (p <= 0 || p >= 1) continue;
    // Quick at first, then slower: far ones less far.
    const deep = chance(i, 2);
    const go = close ? p : mix(p, settle(p), 0.7);
    const x = close
      ? mix(-240, across + 260, go) + fromX
      : fromX + across * (-0.12 + 0.98 * chance(i, 3)) + (330 + 420 * deep) * go;
    const rise = (close ? 120 : 190 + 420 * chance(i, 4)) * Math.sin(Math.PI * Math.min(1, go * 0.92) ** 0.8);
    const y = (close ? 700 + 270 * chance(i, 5) : 650 + 330 * deep) - rise + (close ? 60 : 150) * p * p;
    const wide = close ? 230 + 90 * chance(i, 6) : 34 + 88 * deep ** 2;
    const angle = 6.28 * chance(i, 7) + (chance(i, 8) - 0.35) * 7 * go;
    const turned = Math.cos(6.28 * chance(i, 9) + (4 + 5 * chance(i, 10)) * go);
    const [sx, sy] = [(x - fromX) * size, (y - fromY) * size];
    // Before the time they are hardly there.
    const off = ((sx - midX) / (time.w * 0.62)) ** 2 + ((sy - midY) / (time.h * 0.95)) ** 2;
    const seen = smooth(unit(p / 0.12)) * smooth(unit((1 - p) / 0.3)) * (1 - 0.9 * Math.exp(-off * off));
    ctx.save();
    ctx.globalAlpha = seen * (close ? 0.8 : 1);
    ctx.translate(sx, sy);
    ctx.rotate(angle);
    ctx.scale(1, Math.sign(turned) * mix(0.3, 1, Math.abs(turned)));
    const kind = close ? 8 + (i % 4) : i % 8;
    const w = wide * size;
    ctx.drawImage(ART.petals, (kind % 4) * 128, Math.floor(kind / 4) * 128, 128, 128, -w / 2, -w / 2, w, w);
    ctx.restore();
  }
}

export const marigolds: DrawShow = (ctx, f) => {
  const from = gardenFrom(f.w, f.h);
  const [x, y, across, up] = from;
  const own = chip.here();
  const box = marigoldsTime(f);
  const size = f.w / across;
  const time = [
    x + across / 2,
    y + (box.y + box.h / 2) / size,
    Math.min(560, (box.w / size) * 0.72),
    Math.min(255, up * 0.32),
  ] as const;
  if (own?.draw(f.w, f.h, { ...gardenView(f), from, time })) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // At rest: the garden in its full light; above it the sky.
    ctx.fillStyle = '#a9875a';
    ctx.fillRect(0, 0, f.w, f.h);
    ctx.drawImage(ART.still, -x * size, -(y + STILL_OVER) * size, 1920 * size, (HIGH + STILL_OVER) * size);
    quietLabel(ctx, f, 0.7);
  }
  drawPetals(ctx, f);
  if (f.message) drawQuiet(ctx, f, hush, 0.85 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, box, marigoldsNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};
/** So much of the sky above the picture is in the still. */
const STILL_OVER = 414;
