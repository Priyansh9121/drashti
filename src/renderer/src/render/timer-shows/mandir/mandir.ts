import { art } from '../art';
import { type Box, type DrawShow, END_MS, type ShowFrame } from '../frame';
import { between, labelled, mix, resting, smooth, unit } from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import dawn from '../rendered-pictures/mandir/dawn.webp';
import lamps from '../rendered-pictures/mandir/lamps.webp';
import map from '../rendered-pictures/mandir/map.webp';
import still from '../rendered-pictures/mandir/still.webp';
import sun from '../rendered-pictures/mandir/sun.webp';
import wide from '../rendered-pictures/mandir/wide.webp';
import { Mandir, type MandirSeen } from './mandir-gl';
import { FINIALS } from './mandir-parts';
import { AHEAD, COURSES, ROUND, STONE } from './mandir-shaders';

/*
 * The mandir rises (alpha.31, rendered anew for alpha.32): Swaminarayan Akshardham in Robbinsville, as it stands. Before
 * dawn there is its floor and the sky; while the time falls it is built, stone by stone and course on course, the ends first
 * and the great shikhar last, and its lamps are lit. In the last ten seconds the kalashes turn to gold one after the other, a
 * flag going up beside each; at zero the great flag flies and the first sun comes down over the whole of it. The time stands
 * in the open sky right of the great shikhar, or above it all where the picture is narrow: never over the stone.
 */
const chip = oneChip('mandir', () => new Mandir());
const ART = art('mandir', { dawn, sun, lamps, map, wide, still }, chip, ['still']);

/** The picture everything is told in, and the top of the great flag's pole in it. */
const [WIDE, HIGH] = [1920, 1080];
const POLE = 73;
/** The last ten seconds are the kalashes' own: every stone is laid by then. */
const LAST = 10_000;
/** How much of it stands when the time begins to fall, so that all see at once what is being built. */
const BEGUN = 0.22;
/** How long a flag takes to go up, ms. */
const HOIST = 1100;
/** The narrowest part of the picture that has the whole mandir in it. */
const WHOLE = 1445;
/** What lies behind words that come. */
const hush = '#050b1c';

/** All of the time it began with, ms; 0: it has no end, or that is not known. */
const wholeOf = ({ left, share }: ShowFrame): number => (left !== null && share > 0 ? left / share : 0);

/** The part of the picture that is seen; `back`: how far the eye has stepped back for a message, 0 to 1. */
export function mandirFrom(f: ShowFrame, back: number): Box {
  const shape = f.w / f.h;
  // Under a label it stands farther away: no word lies over its flag, and the time has its sky.
  const near = Math.max(HIGH, WHOLE / shape, labelled(f) ? 1340 : 0);
  const h = mix(near, Math.max(near, Math.min(2080, 5200 / shape)), back);
  const w = h * shape;
  const middle = near * shape;
  const left = middle < WIDE ? (WIDE - middle) * 0.146 : (WIDE - middle) / 2;
  // It goes back from the mandir's own middle.
  return { x: mix(left, STONE.middle + 60 - w / 2, back), y: HIGH - h, w, h };
}
/** Where the time stands in the picture: beside the great shikhar, or over it where there is more room. */
function skyOf(f: ShowFrame): Box {
  const from = mandirFrom(f, 0);
  const head = from.y + from.h * (labelled(f) ? 0.27 : 0.05);
  const right = from.x + from.w * 0.965;
  const over = POLE - 45 - head;
  if (over > 250) return { x: from.x + 0.06 * from.w, y: head, w: 0.88 * from.w, h: over };
  // Under a label, a wide picture has its largest free sky right of the last tower.
  if (labelled(f) && right > 1890) return { x: 1290, y: head, w: Math.min(right, 2060) - 1290, h: 360 };
  const x = Math.min(960, right - 520);
  return { x, y: head, w: Math.min(right, 1860) - x, h: 380 - head };
}
/** A place of the picture on the screen. */
function placed(f: ShowFrame, { x, y, w, h }: Box, from: Box): Box {
  const k = f.w / from.w;
  return { x: (x - from.x) * k, y: (y - from.y) * k, w: w * k, h: h * k };
}
/** Where its time stands. */
export const mandirTime = (f: ShowFrame): Box => placed(f, skyOf(f), mandirFrom(f, 0));

/** When the course at the foot of a kalash is laid: then it is set in its place. */
const THERE = FINIALS.map(({ kalash: [x, y, size] }) => {
  const row = Math.floor((STONE.foot - y - size) / STONE.high);
  return (row + 1 + AHEAD * (1 - Math.min(1, Math.abs(x - STONE.middle) / STONE.half))) / COURSES;
});
const many = () => new Float32Array(FINIALS.length);
/** One for all pictures, so that none makes anything new. */
const seen: MandirSeen = {
  ...{ x: 0, y: 0, w: 0, h: 0, age: 0, built: 0, fall: 0, dawn: 0, lit: 0, lamps: 0, sun: 0 },
  time: { x: 0, y: 0, w: 1, h: 1 },
  ...{ past: 0, top: 0, right: 0, side: 0, petals: 0 },
  ...{ there: many(), gold: many(), up: many(), gleam: many() },
};

/** What is seen at a moment. It is the same object each time, written anew. */
export function mandirView(f: ShowFrame): Readonly<MandirSeen> {
  const done = f.past !== null;
  const endless = f.left === null;
  const left = f.left ?? 0;
  const past = resting(f.past ?? 0);
  const total = wholeOf(f);

  // Stone by stone until the last ten seconds, its floor and the first courses from the beginning.
  const time = Math.max(1, total - LAST) / (1 - BEGUN);
  const stands = done || endless || total <= LAST;
  const built = stands ? 3 : 1 - (left - LAST) / time;
  seen.built = built;
  seen.fall = stands ? 0.001 : Math.min(2000, Math.max(420, time * 0.02)) / time;
  // The dawn comes with the time that goes, and soonest in its last minute.
  const near = done || endless ? 1 : smooth(unit(1 - left / Math.min(45_000, Math.max(1, total))));
  const grown = done || endless ? 1 : unit(1 - f.share);
  seen.dawn = mix(0.55 * grown ** 1.3, 1, near);
  const rise = endless ? 1 : done ? smooth(unit((past - 250) / 1900)) : 0;
  seen.sun = mix(106, -12, rise);
  seen.lit = between(built, 0.28, 0.96);
  seen.lamps = mix(1, 0.72, rise);

  const seconds = (f.t - (f.past ?? 0) + past) / 1000;
  seen.age = ((seconds % ROUND) + ROUND) % ROUND;
  const back = f.message ? smooth(unit(past / 1300)) : 0;
  const from = mandirFrom(f, back);
  seen.x = from.x;
  seen.y = from.y;
  seen.w = from.w;
  seen.h = from.h;
  const sky = skyOf(f);
  // The dusk behind the time goes behind the words of a message.
  seen.time.x = mix(sky.x + sky.w / 2, from.x + from.w / 2, back);
  seen.time.y = mix(sky.y + sky.h / 2, from.y + 0.33 * from.h, back);
  seen.time.w = mix(Math.min(sky.w, 2.9 * sky.h) * 0.72, 0.44 * from.w, back);
  seen.time.h = mix(sky.h * 0.85, 0.27 * from.h, back);

  // No petal falls over the time, nor over the words of a message.
  seen.past = done ? past / 1000 : 0;
  seen.petals = done ? 1 : 0;
  const above = sky.x < STONE.middle;
  seen.top = above ? sky.y + sky.h + 20 : f.message ? 60 : -60;
  seen.right = f.message ? WIDE : sky.x - 100;
  seen.side = sky.y + sky.h + 40;

  FINIALS.forEach(({ second, kalash: [x] }, i) => {
    const there = THERE[i] ?? 0;
    const age = endless || (f.past ?? 0) >= END_MS ? Infinity : second * 1000 - left;
    seen.there[i] = smooth(between(built, there, there + 0.012));
    seen.gold[i] = smooth(unit(age / 420));
    seen.up[i] = unit(age / HOIST);
    // Its light as it turns to gold, and once more as the first sun reaches it, from the middle outwards.
    const sun = done ? past - 500 - 1.6 * Math.abs(x - STONE.middle) : 0;
    const gleam = (ms: number): number => (ms > 0 && ms < 1500 ? Math.sin((Math.PI * ms) / 1500) ** 1.2 : 0);
    seen.gleam[i] = Math.max(gleam(age), 0.8 * gleam(sun));
  });
  return seen;
}

/** Without a chip: at rest it stands finished, and the sky and the court go on beside and above it. */
function drawStill(ctx: CanvasRenderingContext2D, f: ShowFrame): void {
  const { x, y, w, h } = placed(f, { x: 0, y: 0, w: WIDE, h: HIGH }, mandirFrom(f, 0));
  const { still: own } = ART;
  const [across, down] = [own.width, own.height];
  if (y > 0) ctx.drawImage(own, 0, 0, across, 2, x, 0, w, y + 1);
  if (x > 0 && y > 0) {
    ctx.drawImage(own, 0, 0, 2, 2, 0, 0, x + 1, y + 1);
    ctx.drawImage(own, across - 2, 0, 2, 2, x + w - 1, 0, f.w - x - w + 1, y + 1);
  }
  if (x > 0) {
    ctx.drawImage(own, 0, 0, 2, down, 0, y, x + 1, h);
    ctx.drawImage(own, across - 2, 0, 2, down, x + w - 1, y, f.w - x - w + 1, h);
  }
  ctx.drawImage(own, x, y, w, h);
}

export const mandir: DrawShow = (ctx, f) => {
  const own = chip.here();
  if (own?.draw(f.w, f.h, mandirView(f))) layOn(ctx, own.canvas, f.w, f.h);
  else drawStill(ctx, f);
  if (f.message) drawQuiet(ctx, f, hush, 0.3 * smooth(unit((f.past ?? 0) / 900)));
  const time = mandirTime(f);
  drawTime(ctx, f, time, time, { hush, quiet: 0, from: 1.14, to: 0.9 });
};
