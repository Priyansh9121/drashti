import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import {
  acrossOf,
  between,
  type Cell,
  cells,
  LABEL_FOOT,
  labelled,
  lastSecond,
  mix,
  picture,
  resting,
  smooth,
  underLabel,
  unit,
} from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import far from '../rendered-pictures/lion/far.webp';
import near from '../rendered-pictures/lion/near.webp';
import parts from '../rendered-pictures/lion/parts.webp';
import rest from '../rendered-pictures/lion/rest.webp';
import { type LionPose, lionPose } from './lion-acts';
import { FLOOR, Lion, type LionSeen, MIDDLE, UNIT } from './lion-gl';

/*
 * “Sleepy lion” (alpha.31, made anew for alpha.32), for children: a lion cub asleep on a warm rock on the plain, the time
 * lying on him, a bubble at his nose, and a butterfly that will not let him be. What he does when is in lion-acts.ts; here
 * is where he is seen, and the time over him; he is put together from his parts by the graphics chip (lion-gl.ts).
 */
const chip = oneChip('lion', () => new Lion());
const ART = art('lion', { rest, far, near, parts }, chip, ['rest', 'far']);

/** What lies behind words that come. */
const hush = '#0a0b14';
/** Where he ends in the picture: his mane above, his paws below, and at both sides. */
const MANE = 372;
const PAWS = 1012;
const [LEFT, RIGHT] = [300, 1640];
/** How much of a character's place its digit fills. */
const DIGIT = 0.8;
/** The plain goes on to here, and no farther down. */
const DEEPEST = 1385;

/** How the picture stands on the screen, and the time on it. */
export interface LionView {
  /** How large one of its points is, which of them is in the middle, and how far down his mane is. */
  size: number;
  middle: number;
  mane: number;
  /** How tall the digits of the time are, and where they end. */
  tall: number;
  foot: number;
  /** How far the time may still go up. */
  free: number;
}
/** No number stands above this. */
const highest = (f: ShowFrame, bare: number): number => f.h * (labelled(f) ? LABEL_FOOT + 0.012 : bare);

/** `alone`: the last seconds, when we have come nearer to him and one number stands on his head. */
export function lionView(f: ShowFrame, alone: boolean): LionView {
  const { w, h, numbers: n } = f;
  const top = highest(f, alone ? 0.05 : 0.06);
  // The time as wide as it may be; the larger the operator wants it, the smaller the lion.
  const across = alone ? 1.24 : Math.max(2.16, acrossOf(f.text || '0:00'));
  // At zero he is what is looked at: the time that stays is smaller.
  const most = Math.min(n.h * (alone ? 1.12 : f.past === null ? 0.92 : 0.7), (n.w / across) * DIGIT);
  const him = PAWS - MANE;
  const wide = w / (alone ? 1180 : RIGHT - LEFT);
  // He keeps at least two fifths of the height that is left, and the time no less than its own.
  const tall = Math.min(most, (h - top) * mix(0.42, 0.52, between(n.h / h, 0.4, 0.66)));
  const fits = Math.min(
    wide,
    (h / 1080) * (alone ? 1.12 : 1),
    (h - top - tall * 0.97) / (him * (alone ? 0.94 : 0.97)),
  );
  // On the widest screens a little nearer: the plain ends at 3600.
  const size = Math.max(fits, Math.min(fits * 1.09, w / 3560));
  const spare = Math.max(0, h - top - tall - him * size);
  const foot = Math.max(top + tall + spare * (h > w ? 0.5 : 0.62), h - (DEEPEST - MANE) * size);
  return {
    size,
    middle: alone ? 800 : 965,
    // The number lies a little in his mane.
    mane: foot - tall * (alone ? 0.05 : 0.02),
    tall,
    foot,
    free: foot - tall - highest(f, 0.03),
  };
}

/** How far we have come near to him, 0 to 1; words at zero need the middle for themselves: he goes back under them. */
const cameNear = (f: ShowFrame): number =>
  f.left === null || f.left > 10_000
    ? 0
    : smooth(between(10_000 - f.left, 0, 520)) * (1 - 0.75 * smooth(between(f.past ?? 0, 100, 850)));

/** What is seen at a moment. */
export function lionSeen(f: ShowFrame): LionSeen & { up: number } {
  const pose = lionPose(f);
  const [wide, close] = [lionView(f, false), lionView(f, true)];
  const come = cameNear(f);
  let size = mix(wide.size, close.size, come);
  let middle = mix(wide.middle, close.middle, come);
  let mane = mix(wide.mane, close.mane, come);
  if (f.message && f.past !== null) {
    const back = smooth(between(f.past, 0, 420));
    const small = wide.size * 0.82;
    size = mix(size, small, back);
    middle = mix(middle, wide.middle, back);
    mane = mix(mane, Math.max(f.h - 600 * small, f.h * 0.5), back);
  }
  // He lifts the time; where it can go no higher the picture sinks instead.
  const lift = pose.lift * UNIT * size;
  const free = Math.max(0, mix(wide.free, close.free, come));
  const down = pose.follow * Math.max(0, lift - free);
  const w = f.w / size;
  const h = f.h / size;
  const x = middle - w / 2;
  const y = MANE - (mane + down) / size;
  const row = come > 0.5 ? close : wide;
  const past = f.past === null ? -1 : resting(f.past);
  return {
    x,
    y,
    w,
    h,
    t: f.past === null ? f.t : f.t - f.past + past,
    past,
    time: [
      middle,
      y + (mix(wide.foot, close.foot, come) - row.tall * 0.5) / size,
      Math.min(f.w * 0.62, row.tall * mix(2.0, 1.35, come)) / size,
      (row.tall * 0.95) / size,
    ],
    message: f.message,
    label: labelled(f),
    pose,
    up: Math.min(lift + pose.hop * UNIT * size, free),
  };
}

/** The box whose digits end at the foot of the view. */
const boxed = (f: ShowFrame, view: LionView, text: string, up: number): Box => {
  const w = f.w * 0.94;
  const h = Math.min(view.tall / DIGIT, w / acrossOf(text));
  return { x: (f.w - w) / 2, y: view.foot - h * 0.9 - up, w, h };
};
/** Where the time lies on him; `up`: how far his breath has lifted it. */
export const lionBox = (f: ShowFrame, up = 0): Box => boxed(f, lionView(f, false), f.text || '0:00', up);
/** Each of the last numbers falls on his head. */
export const lionNumber = (f: ShowFrame, up = 0): Box => boxed(f, lionView(f, true), '00', up);
/** Where his time stands. */
export const lionTime = (f: ShowFrame): Cell[] => cells(f, lionBox(f));

/** One “z” of his sleep, made once for each font. */
const zed = (f: ShowFrame): HTMLCanvasElement =>
  picture(`lion z ${f.font}`, 96, 96, (c) => {
    c.font = `800 92px ${f.font}`;
    c.textAlign = 'center';
    c.lineJoin = 'round';
    c.lineWidth = 7;
    c.strokeStyle = 'rgba(58, 28, 8, 0.75)';
    c.strokeText('z', 48, 76);
    c.fillStyle = '#ffe2ab';
    c.fillText('z', 48, 76);
  });
function sleepSigns(ctx: CanvasRenderingContext2D, f: ShowFrame, seen: LionSeen, p: LionPose): void {
  if (p.zeds <= 0) return;
  const size = f.w / seen.w;
  for (let i = 0; i < 3; i++) {
    const q = (seen.t / 4200 + i / 3) % 1;
    const tall = (0.2 + 0.24 * q) * mix(1, 1.35, p.loud) * UNIT * size;
    const x = (MIDDLE - UNIT * (1.72 + 0.62 * q + 0.12 * Math.sin(q * 9 + i)) - seen.x) * size;
    const y = (FLOOR - UNIT * (1.75 + 0.85 * q) - seen.y) * size;
    ctx.globalAlpha = 0.85 * p.zeds * smooth(between(q, 0, 0.15)) * (1 - smooth(between(q, 0.7, 1)));
    ctx.drawImage(zed(f), x - tall / 2, y - tall / 2, tall, tall);
  }
  ctx.globalAlpha = 1;
}

/** The sky, dimmer at the top, for the words there. */
const dimmer = (): HTMLCanvasElement =>
  picture('lion sky', 4, 128, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(8, 9, 14, 0.52)');
    g.addColorStop(0.3, 'rgba(8, 9, 14, 0.5)');
    g.addColorStop(1, 'rgba(8, 9, 14, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 4, 128);
  });
/** Without a chip he sleeps on, on the plain. */
function atRest(ctx: CanvasRenderingContext2D, f: ShowFrame, { size, middle, mane }: LionView): void {
  const at = (px: number, py: number): readonly [number, number] => [
    f.w / 2 + (px - middle) * size,
    mane + (py - MANE) * size,
  ];
  ctx.fillStyle = '#2b3440';
  ctx.fillRect(0, 0, f.w, f.h);
  const [x, y] = at(-840, -560);
  const [w, h] = [3600 * size, 1960 * size];
  ctx.drawImage(ART.far, x, y, w, h);
  // Where the screen is wider or taller, the plain goes on as in a mirror.
  for (const [across, down] of [
    [2 * x, 0],
    [2 * (x + w), 0],
    [0, 2 * y],
  ] as const) {
    if (across === 0 ? y <= 0 : across < 0 || across > 2 * f.w) continue;
    ctx.save();
    ctx.translate(across, down);
    ctx.scale(across === 0 ? 1 : -1, across === 0 ? -1 : 1);
    ctx.drawImage(ART.far, x, y, w, h);
    ctx.restore();
  }
  if (labelled(f)) ctx.drawImage(dimmer(), 0, 0, f.w, f.h * 0.36);
  const [rx, ry] = at(190, 345);
  ctx.drawImage(ART.rest, rx, ry, 1510 * size, 735 * size);
}

export const lion: DrawShow = (ctx, f) => {
  const seen = lionSeen(f);
  const own = chip.here();
  const moving = own?.draw(f.w, f.h, seen) === true;
  if (moving) {
    layOn(ctx, own.canvas, f.w, f.h);
    sleepSigns(ctx, f, seen, seen.pose);
  } else atRest(ctx, f, lionView(f, false));
  if (f.message) drawQuiet(ctx, f, hush, 0.92 * smooth(unit((f.past ?? 0) / 500)));
  // The time lies on him: it goes up and down with his breath, and shivers as he snores.
  const { pose } = seen;
  const shake = moving ? pose.shiver * Math.sin(f.t / 17) * 0.012 * UNIT * (f.w / seen.w) : 0;
  const up = moving ? seen.up : 0;
  // Every number of the last ten comes down on his head.
  const falls = lastSecond(f) === null || f.since >= 150 ? 0 : (1 - (f.since / 150) ** 2) * dropOf(f);
  // In a font of tall digits the time is smaller under a label, and stays where it is.
  const box = lionBox(f);
  const { y, h } = underLabel(ctx, f, { y: box.y + box.h / 2, h: box.h });
  const time = h < box.h ? { ...box, y: y - h / 2, h } : lionBox(f, up + shake);
  drawTime(ctx, f, time, lionNumber(f, up + falls), {
    hush,
    quiet: 0,
    from: 1.06,
    to: 0.86,
  });
};
/** From how high a number falls: never from behind the label. */
const dropOf = (f: ShowFrame): number => {
  const view = lionView(f, true);
  return Math.min(view.tall * 0.2, Math.max(0, view.foot - view.tall - highest(f, 0.015)));
};
