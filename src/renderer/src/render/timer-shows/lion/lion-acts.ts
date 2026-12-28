import { END_MS, type ShowFrame } from '../frame';
import { between, lastSecond, mix, resting, smooth, unit } from '../kit';

/*
 * What the sleepy lion does, and when: his pose for any moment, in units of his model (one is about half his face; the
 * floor is 0, up is more). Minutes: he sleeps, is tickled, swats, sleeps on his back. The last minute: louder. The last
 * ten seconds wake him, one joke each; and zero is the greatest roar of all, or nearly.
 */

interface Paw {
  /** 0 lying before him, 1 held up; then `turn` from upright, less than 0 towards his face. */
  up: number;
  turn: number;
  lift: number;
}
/** What is laid over his sleeping face, each 0 to 1: eyes as they open or are pressed shut, and his mouth. */
interface Face {
  openLeft: number;
  openRight: number;
  cross: number;
  tight: number;
  small: number;
  wide: number;
  puffed: number;
  smile: number;
}
export interface LionPose {
  face: Face;
  /** How far he is over on his back, 0 to 1, and how long ago he raised the dust with it, ms. */
  over: number;
  dust: number;
  headX: number;
  headY: number;
  turn: number;
  /** Above 0 flat and wide, below it long. */
  squash: number;
  size: number;
  mane: number;
  maneTurn: number;
  earLeft: { turn: number; tall: number };
  earRight: { turn: number; tall: number };
  pawLeft: Paw;
  pawRight: Paw;
  breath: number;
  tail: number;
  bubble: { r: number; x: number; z: number; wobble: number };
  /** The bubble's end, 0 to 1, where it was and how large. */
  pop: number;
  popX: number;
  popZ: number;
  popR: number;
  /** `on`: how far it sits on something, 0 to 1. */
  moth: { x: number; z: number; open: number; turn: number; size: number; on: number };
  zeds: number;
  loud: number;
  /** The time on him: how far he lifts it, how far it springs up by itself, how it shivers, leans and is squeezed. */
  lift: number;
  hop: number;
  shiver: number;
  lean: number;
  tall: number;
  squeak: number;
  /** How far the picture goes up with him where the time can go no higher. */
  follow: number;
  /** His great breath on the grass beside him: less than 0 as it goes out. */
  blow: number;
  /** The warm light over the plain after zero. */
  glory: number;
}

/** A value by its moments: [when, what], eased from each to the next. */
function track(at: number, ...keys: readonly (readonly [number, number])[]): number {
  let [from, value] = keys[0] ?? [0, 0];
  for (const [when, next] of keys) {
    if (at < when) return mix(value, next, smooth(between(at, from, when)));
    from = when;
    value = next;
  }
  return value;
}
/** 1 from `on` to `off`, coming and going in `long` ms. */
const from = (at: number, on: number, off = 1e9, long = 90): number =>
  smooth(between(at, on - long / 2, on + long / 2)) *
  (1 - smooth(between(at, off - long / 2, off + long / 2)));
/** What something soft does when it is struck: down, up, and still. */
const thud = (ms: number): number =>
  ms <= 0 ? 0 : smooth(between(ms, 0, 50)) * Math.exp(-ms / 130) * Math.cos(ms / 62);

/** Every number of two poses mixed. */
export function between2<T extends object>(a: T, b: T, p: number): T {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const out: Record<string, unknown> = {};
  for (const [key, to] of Object.entries(b)) {
    const from: unknown = Reflect.get(a, key);
    if (typeof to === 'number' && typeof from === 'number') out[key] = mix(from, to, p);
    else if (typeof to === 'object' && typeof from === 'object' && from !== null)
      out[key] = between2(from, to as object, p);
    else out[key] = to;
  }
  return out as T;
}

const BREATH = 4200;
/** How large the butterfly is. */
const MOTH = 0.5;
/** An ear laid down in sleep, and one that listens. */
const DOWN = { turn: 0.42, tall: 0.88 };
const UP = { turn: -0.1, tall: 1.28 };

/** The butterfly by itself: about his head and out over the grass, `wide` to both sides, never up among the numbers. */
function flight(t: number, wide = 2.35): LionPose['moth'] {
  const way = t / 1000;
  const x = wide * Math.sin(way * 0.62) + 0.25 * Math.sin(way * 2.3);
  return {
    x,
    z: 1.75 + 0.42 * Math.sin(way * 1.24 + 1) + 0.16 * Math.sin(way * 5.1),
    open: 0.25 + 0.75 * Math.abs(Math.cos(way * 14)),
    turn: 0.35 * Math.cos(way * 0.62) + 0.12 * Math.sin(way * 4.4),
    size: MOTH,
    on: 0,
  };
}
/** Sitting: its wings open and close slowly. */
const sitting = (t: number, x: number, z: number, turn = 0): LionPose['moth'] => ({
  x,
  z,
  open: 0.55 + 0.4 * Math.sin(t / 260),
  turn,
  size: MOTH,
  on: 1,
});

/** Asleep, `loud` 0 to 1: what every other pose starts from. */
function asleep(t: number, loud: number): LionPose {
  const q = (t / BREATH) % 1;
  const b = q < 0.45 ? smooth(q / 0.45) : 1 - smooth((q - 0.45) / 0.55);
  const pull = q < 0.45 ? Math.sin((q / 0.45) * Math.PI) : 0;
  // Now and then an ear flicks.
  const flick = Math.exp(-(((t % 7300) - 5200) ** 2) / 9000) * Math.sin(t / 28);
  return {
    face: {
      openLeft: 0,
      openRight: 0,
      cross: 0,
      tight: 0,
      small: smooth(between(pull, 0.15, 0.55)) * between(loud, 0.12, 0.35),
      wide: 0,
      puffed: 0,
      smile: 0,
    },
    over: 0,
    dust: Infinity,
    headX: 0,
    headY: (0.05 + 0.07 * loud) * b,
    turn: -0.06 + 0.012 * b,
    squash: -(0.025 + 0.03 * loud) * b,
    size: 1,
    mane: 1 + (0.025 + 0.05 * loud) * b,
    maneTurn: 0.02 * Math.sin(t / 1700) + 0.02 * loud * pull * Math.sin(t / 21),
    earLeft: { turn: DOWN.turn + 0.3 * flick, tall: DOWN.tall },
    earRight: DOWN,
    pawLeft: { up: 0, turn: 0.4, lift: 0 },
    pawRight: { up: 0, turn: 0.4, lift: 0 },
    breath: b * (1 + 0.9 * loud),
    tail: 0.75 * Math.sin(t / 1500),
    bubble: { r: mix(0.14, 0.5 + 0.22 * loud, 1 - b), x: 0, z: 0, wobble: 0.03 * Math.sin(t / 130) },
    pop: 0,
    popX: 0,
    popZ: 0,
    popR: 0,
    moth: flight(t, 4.4),
    zeds: 1,
    loud,
    lift: 0.08 * b - 0.18 * loud * (1 - b),
    hop: 0,
    shiver: loud * pull,
    lean: 0,
    tall: 1,
    squeak: 0,
    follow: 0,
    blow: 0,
    glory: 0,
  };
}

/** The bubble bursts at `ms` 0, and another grows after `again`. */
function burst(p: LionPose, ms: number, again: number): void {
  if (ms < 0) return;
  const { r } = p.bubble;
  p.pop = unit(ms / 280);
  p.popR = Math.max(0.25, r);
  p.popX = p.headX + 0.12 + p.popR * 0.72 + p.bubble.x;
  p.popZ = 0.95 + p.headY + p.popR * 0.3 + p.bubble.z;
  p.bubble.r = r * smooth(between(ms, again, again + 1600));
}

/** The butterfly on his nose, `ms` into it: he wrinkles it, swats without waking, and strikes himself on the nose. */
const TICKLE = 8000;
function tickled(p: LionPose, t: number, ms: number, side: -1 | 1): void {
  const nose = sitting(t, 0.02, 1.3 + p.headY, 0.1 * side);
  p.moth = between2(p.moth, nose, smooth(between(ms, 0, 1000)) * (1 - smooth(between(ms, 3960, 4500))));
  if (ms > 3960 && ms < 5400) p.moth.z += 0.5 * Math.sin(between(ms, 3960, 5400) * Math.PI);
  burst(p, ms - 980, 4400);
  const itch =
    between(ms, 1500, 1650) - between(ms, 2300, 2500) + between(ms, 2850, 3000) - between(ms, 3650, 3800);
  p.face.tight = Math.max(smooth(itch), from(ms, 4080, 4560));
  p.zeds = 1 - smooth(between(ms, 700, 1300)) + smooth(between(ms, 6400, 7400));
  p.turn +=
    0.05 * itch * Math.sin(ms / 45) -
    0.1 * side * smooth(between(ms, 3900, 4080)) * (1 - smooth(between(ms, 6000, 7000)));
  p.squash += 0.05 * itch;
  const paw = side > 0 ? p.pawRight : p.pawLeft;
  // Down first, then up and over.
  paw.lift = -0.07 * Math.sin(Math.PI * between(ms, 3500, 3850));
  paw.up = smooth(between(ms, 3800, 3930)) * (1 - smooth(between(ms, 6400, 7000)));
  paw.turn = track(ms, [3800, 0.7], [3930, 0.35], [4080, -0.98], [5900, -0.94], [6500, -0.5], [7000, 0.75]);
  const struck = thud(ms - 4080);
  p.squash += 0.13 * struck;
  p.lift += 0.09 * Math.max(0, -struck);
  const ear = side > 0 ? p.earRight : p.earLeft;
  const heard = between(ms, 1600, 1750) * (1 - between(ms, 6000, 6300));
  if (side > 0)
    p.earRight = {
      turn: mix(ear.turn, -0.05, heard) + 0.15 * itch * Math.sin(ms / 38),
      tall: mix(ear.tall, 1.08, heard),
    };
  else
    p.earLeft = {
      turn: mix(ear.turn, -0.05, heard) + 0.15 * itch * Math.sin(ms / 38),
      tall: mix(ear.tall, 1.08, heard),
    };
}

/** Over on his back, all paws in the air, and back again: `long` ms in all. The straw flies, and hides how it is done. */
function overOnHisBack(p: LionPose, t: number, ms: number, long: number): void {
  const away = 700;
  const back = long - away - 250;
  const there = between(ms, 350, 350 + away) - between(ms, back, back + away);
  const mid = Math.sin(Math.PI * there);
  p.over = there;
  p.dust = ms < back ? ms - 420 : ms - back - 70;
  // He gathers himself, goes over, and lands soft.
  p.squash +=
    0.1 * Math.sin(Math.PI * between(ms, 0, 420)) + 0.1 * thud(ms - 350 - away) + 0.1 * thud(ms - long + 250);
  p.lift += 0.2 * mid + 0.05 * thud(ms - 350 - away);
  p.zeds *= 1 - mid;
  p.bubble.r *= 1 - unit(3 * mid);
  p.moth = between2(
    p.moth,
    sitting(t, 1.43 + 0.03 * Math.sin(t / 700), 2.36, 0.2),
    smooth(between(ms, 1900, 2900)) * (1 - smooth(between(ms, long - 1500, long - 700))),
  );
}

const CYCLE = 36_000;
/** The minutes: what he does comes round, and only when it is over before the last minute. */
function minutes(f: ShowFrame): LionPose {
  const p = asleep(f.t, 0);
  const at = f.t % CYCLE;
  const fits = (from: number, long: number): boolean =>
    at >= from && at < from + long && (f.left === null || f.left - (from + long - at) > 60_500);
  if (fits(7000, TICKLE)) tickled(p, f.t, at - 7000, Math.floor(f.t / CYCLE) % 2 === 0 ? 1 : -1);
  else if (fits(20_000, 12_000)) overOnHisBack(p, f.t, at - 20_000, 12_000);
  return p;
}

/** From 60 seconds to ten: he snores, louder and louder. */
function lastMinute(f: ShowFrame, left: number): LionPose {
  const loud = 0.25 + 0.75 * smooth(between(left, 60_000, 22_000));
  const p = asleep(f.t, loud * smooth(between(left, 60_000, 59_000)));
  if (left > 46_500) {
    // The butterfly rides on the bubble, until it bursts.
    const on = smooth(between(left, 59_200, 58_000)) * between(left, 47_100, 47_130);
    const { r } = p.bubble;
    p.moth = between2(p.moth, sitting(f.t, 0.12 + r * 0.72, 1.12 + p.headY + r * 1.3), on);
    burst(p, 47_100 - left, 1500);
  } else if (left > 45_500) burst(p, 47_100 - left, 1500);
  else if (left <= 44_500 && left > 44_500 - TICKLE) tickled(p, f.t, 44_500 - left, -1);
  else if (left <= 36_000 && left > 25_500) overOnHisBack(p, f.t, 36_000 - left, 10_500);
  if (left < 25_000) {
    // Now he draws the butterfly in with each breath, and blows it away again.
    const on = smooth(between(left, 25_000, 24_000)) * smooth(between(left, 10_800, 12_000));
    const b = p.breath / (1 + 0.9 * p.loud);
    const far = mix(2.35, 0.5, b);
    p.moth = between2(
      p.moth,
      {
        x: far,
        z: 1.05 + 0.42 * (1 - b) + 0.05 * Math.sin(f.t / 60),
        open: 0.25 + 0.75 * Math.abs(Math.cos(f.t / 42)),
        turn: mix(0.5, -0.5, b),
        size: MOTH,
        on: 0.4 * b,
      },
      on,
    );
  }
  return p;
}

/** The last ten seconds, `at` ms into them, one joke each. */
function lastTen(f: ShowFrame, at: number): LionPose {
  const p = asleep(f.t, 0.6);
  const ms = at % 1000;
  // Every number lands on his head.
  const hit = 1.25 * thud(ms - 115);
  // Awake: both eyes; a doze between 8 and 7; and then the burst.
  const awake = from(at, 2240, 2650, 70) + from(at, 2770, 3380, 80) + from(at, 6080, 7240, 60);
  p.face = {
    openLeft: awake * (1 - 0.35 * between(at, 2950, 3330) * (1 - between(at, 5000, 5100))),
    // One eye first, a little.
    openRight: Math.max(
      awake * (1 - 0.35 * between(at, 2950, 3330) * (1 - between(at, 5000, 5100))),
      0.52 * from(at, 1240, 2250, 130),
    ),
    cross: from(at, 7220, 8180),
    tight: from(at, 8180),
    small: from(at, 4150, 4540, 130) + from(at, 6080, 7240, 60) + from(at, 8230, 8930, 170),
    wide: from(at, 8890, 1e9, 220),
    puffed: 0,
    smile: 0,
  };
  p.headY = track(
    at,
    ...([
      [0, 0],
      [1180, 0],
      [1330, 0.07],
      [2170, 0.06],
      [2400, 0.2],
      [3250, 0.2],
      [3400, 0.25],
      [3620, -0.04],
    ] as const),
    ...([
      [3800, 0.01],
      [4100, 0],
      [4480, 0.12],
      [4900, 0.02],
      [5150, 0.03],
      [5920, 0.55],
      [6070, 0.58],
      [6290, -0.05],
    ] as const),
    ...([
      [6450, 0.12],
      [6640, 0.08],
      [7200, 0.08],
      [7420, 0.03],
      [8120, 0.05],
      [8850, 0.26],
      [9200, 0.22],
      [9900, 0.34],
    ] as const),
  );
  p.turn = track(
    at,
    ...([
      [0, -0.06],
      [1180, -0.06],
      [1330, -0.13],
      [2170, -0.12],
      [2400, 0],
      [3300, 0],
      [3620, 0.08],
      [5100, 0.07],
    ] as const),
    ...([
      [5920, 0.24],
      [6070, 0.25],
      [6290, -0.06],
      [6450, 0.02],
      [7200, 0],
      [7420, -0.04],
      [8120, 0],
      [8900, -0.07],
      [9400, 0.05],
      [10_000, 0],
    ] as const),
  );
  p.squash =
    0.16 * hit +
    track(
      at,
      [3380, 0],
      [3500, -0.06],
      [3640, 0.12],
      [3860, 0],
      [5150, 0],
      [5920, -0.13],
      [6070, -0.15],
      [6290, 0.14],
      [6460, -0.05],
      [6600, 0],
      [8150, 0],
      [8850, -0.05],
      [9900, -0.09],
    );
  p.mane = track(
    at,
    [0, 1.02],
    [4100, 1.02],
    [4480, 1.08],
    [4900, 1],
    [6070, 1.02],
    [6150, 1.2],
    [6500, 1.05],
    [8150, 1.03],
    [9000, 1.1],
    [9900, 1.12],
  );
  p.maneTurn = 0.02 * hit;
  const left = track(
    at,
    [180, 0],
    [330, 1.15],
    [430, 1],
    [3420, 1],
    [3700, 0],
    [6070, 0],
    [6140, 1.2],
    [6300, 1],
    [8850, 1],
    [9100, 0.3],
  );
  const right = track(
    at,
    [2180, 0],
    [2330, 1.15],
    [2430, 1],
    [3420, 1],
    [3700, 0],
    [6070, 0],
    [6140, 1.2],
    [6300, 1],
    [8850, 1],
    [9100, 0.3],
  );
  // The first ear up turns about, to hear better.
  const hear = 0.5 * Math.sin((at - 430) / 95) * between(at, 430, 520) * (1 - between(at, 900, 1050));
  p.earLeft = { turn: mix(DOWN.turn, UP.turn, left) + hear, tall: mix(DOWN.tall, UP.tall, left) };
  p.earRight = { turn: mix(DOWN.turn, UP.turn, right), tall: mix(DOWN.tall, UP.tall, right) };
  p.breath = track(at, [0, 0.3], [4100, 0.3], [4480, 1.7], [4950, 0.2], [8150, 0.2], [9900, 2]);
  p.loud = 0;
  p.shiver = Math.sin(Math.PI * between(at, 4130, 4480));
  // The bubble: gone with the first number; then the greatest of all, that takes him with it.
  p.bubble = {
    r: track(
      at,
      [0, 0.3],
      [120, 0.3],
      [140, 0],
      [4480, 0],
      [4960, 0.5],
      [5150, 0.54],
      [5920, 0.76],
      [6060, 0.79],
      [6070, 0],
    ),
    x: track(at, [5050, 0], [5920, 0.86]),
    z: track(at, [5050, 0], [5920, 0.3]),
    wobble: 0.05 * Math.sin(at / 70),
  };
  const gone = at < 3000 ? at - 130 : at - 6070;
  p.pop = unit(gone / 280);
  p.popR = at < 3000 ? 0.3 : 0.79;
  p.popX = at < 3000 ? 0.33 : 1.5;
  p.popZ = at < 3000 ? 1.05 : 2.05;
  p.zeds = 1 - between(at, 0, 200);
  for (const side of [-1, 1] as const) {
    const paw = side < 0 ? p.pawLeft : p.pawRight;
    // Carried up, his paws leave the cushion; a yawn stretches them to both sides.
    paw.lift = track(at, [5250, 0], [5920, 0.3], [6070, 0.33], [6260, -0.02], [6400, 0.05], [6500, 0]);
    paw.up = track(at, [8800, 0], [9080, 1]);
    paw.turn =
      track(at, [8800, 1.1], [9150, 0.3], [9500, 0.42], [9950, 0.36]) +
      0.02 * Math.sin(at / 24) * between(at, 9300, 9500);
  }
  p.tail =
    0.8 *
    Math.sin(at / 420) *
    track(at, [0, 0.5], [2200, 0.2], [3400, 0.6], [6070, 0.6], [6150, 1.6], [7000, 0.6]);
  // The butterfly: near the eye that opens, on the bubble, on his nose, and before his yawn.
  const air = {
    ...flight(at),
    x: 2.35 + 0.3 * Math.sin(at / 330),
    z: 1.95 + 0.22 * Math.sin(at / 210),
    turn: 0.25 * Math.sin(at / 330),
  };
  // Thrown off by the burst, it tumbles away and comes back.
  const thrown = between(at, 6070, 6800);
  if (thrown > 0 && thrown < 1) {
    air.turn = 2 * Math.PI * smooth(thrown);
    air.z += 0.35 * Math.sin(Math.PI * thrown);
  }
  const spots = [
    [600, 1200, sitting(at, 1.25, 1.62, 0.3), 2250],
    [
      4550,
      5050,
      sitting(at, 0.12 + p.bubble.r * 0.72 + p.bubble.x, 1.12 + p.headY + p.bubble.r * 1.25 + p.bubble.z),
      6070,
    ],
    [6800, 7200, sitting(at, 0, 1.32 + p.headY, 0), 8150],
    [
      8200,
      8700,
      { ...flight(at), x: 0.95 + 0.12 * Math.sin(at / 160), z: 1.0 + 0.1 * Math.sin(at / 110), turn: -0.35 },
      10_000,
    ],
  ] as const;
  p.moth = air;
  for (const [from, there, spot, until] of spots)
    p.moth = between2(
      p.moth,
      spot,
      smooth(between(at, from, there)) * (1 - smooth(between(at, until, until + 300))),
    );
  p.lift = p.headY * 0.95 - p.squash * 1.5 + (p.mane - 1.02) * 0.8;
  p.follow = track(at, [5100, 0], [5900, 1], [6500, 1], [7000, 0]);
  p.hop = 0.4 * Math.sin(Math.PI * between(at, 6070, 6500));
  p.tall = 1 - 0.05 * Math.max(0, hit) - 0.05 * between(at, 5700, 5950) * (1 - between(at, 6070, 6100));
  p.lean =
    p.turn * 0.35 + 0.05 * Math.sin(Math.PI * 2 * between(at, 6070, 6700)) * (1 - between(at, 6070, 6700));
  return p;
}

/** Zero: the deepest breath, the mane blown back, and then “hic”. */
function afterZero(past: number): LionPose {
  const at = past;
  const p = asleep(0, 0);
  p.zeds = p.loud = p.shiver = 0;
  p.bubble.r = 0;
  const awake = from(at, 1480, 2580, 60) * (1 - 0.4 * smooth(between(at, 1930, 2030)));
  p.face = {
    openLeft: awake,
    openRight: awake,
    cross: from(at, 890, 1480, 60),
    tight: Math.max(1 - smooth(between(at, 860, 920)), from(at, 2600)),
    small: from(at, 1480, 1960, 60),
    wide: Math.max(1 - smooth(between(at, 40, 200)), from(at, 925, 1480, 70)),
    puffed: from(at, 130, 905, 130),
    smile: from(at, 2640, 1e9, 110),
  };
  const strain =
    between(at, 550, 860) * (1 - between(at, 890, 900)) * 0.6 +
    between(at, 900, 1000) * (1 - between(at, 1440, 1480));
  const shake = strain * Math.sin(at / 13);
  p.size = track(
    at,
    [0, 1],
    [240, 1.07],
    [330, 1.05],
    [540, 1.11],
    [620, 1.09],
    [850, 1.16],
    // No larger: his chin stays in the picture.
    [900, 1],
    [980, 1.08],
    [1480, 1.07],
    [1580, 0.95],
    [1720, 1.03],
    [1880, 1],
  );
  p.squash = track(
    at,
    [0, -0.05],
    [850, -0.03],
    [900, 0.05],
    [990, -0.04],
    [1480, -0.04],
    [1550, 0.15],
    [1650, -0.07],
    [1800, 0.02],
    [1950, 0],
    [2540, 0],
    [2660, 0.06],
    [2800, -0.03],
    [2950, 0],
  );
  p.mane =
    track(
      at,
      [0, 1.1],
      [850, 0.9],
      [900, 0.9],
      [1010, 1.24],
      [1480, 1.2],
      [1640, 0.95],
      [1840, 1.05],
      [2050, 1],
      [2620, 1],
      [2760, 1.06],
      [3000, 1.03],
    ) +
    0.02 * shake;
  p.maneTurn = 0.05 * strain * Math.sin(at / 31);
  p.headY = track(
    at,
    [0, 0.3],
    [250, 0.2],
    [850, 0.24],
    [960, 0.38],
    [1480, 0.36],
    [1570, 0],
    [1660, 0.17],
    [1780, 0],
    [1960, 0],
    [2100, -0.04],
    [2540, -0.04],
    [2700, 0.14],
    [2860, 0.05],
    [3000, 0.07],
  );
  p.headX = 0.03 * shake + track(at, [1960, 0], [2120, -0.08], [2540, -0.08], [2700, 0]);
  p.turn =
    track(at, [900, 0], [1960, 0], [2130, -0.13], [2540, -0.13], [2700, 0.05], [3000, 0.03]) + 0.008 * shake;
  const ears = track(
    at,
    [0, 0.3],
    [850, 0.1],
    [960, -0.4],
    [1480, -0.4],
    [1560, 1.2],
    [1960, 1],
    [2120, 0.1],
    [2540, 0.1],
    [2680, 1.1],
    [2800, 1],
  );
  p.earLeft = { turn: mix(DOWN.turn, UP.turn, ears), tall: mix(DOWN.tall, UP.tall, ears) };
  p.earRight = { ...p.earLeft };
  p.breath = track(at, [0, 2], [850, 3], [980, 1.4], [1480, 1], [1700, 0], [2700, 0.4]);
  // His arms come down from the yawn; ashamed he hides his mouth; and then he waves.
  p.pawLeft = { up: track(at, [0, 1], [260, 0]), turn: track(at, [0, 0.36], [260, 1.1]), lift: 0 };
  const calm = resting(past);
  p.pawRight = {
    up: track(at, [0, 1], [260, 0], [1950, 0], [2100, 1]),
    turn:
      track(at, [0, 0.36], [260, 1.1], [1950, 0.2], [2170, -1.2], [2520, -1.2], [2740, 0.36]) +
      0.2 * Math.sin((calm - 2740) / 105) * between(at, 2740, 2820) * (1 - between(at, 3000, END_MS)),
    lift: 0,
  };
  p.tail =
    track(at, [0, 0], [900, -1.2], [1480, -1], [1600, 0.6], [2540, 0.2]) +
    0.9 * Math.sin(calm / 90) * between(at, 2650, 2800) * (1 - between(at, 2900, END_MS));
  // The butterfly is blown away, and comes back to sit on his head.
  const gone = { ...flight(calm), x: 2.9, z: 2.15 };
  p.moth = between2({ ...flight(calm), x: 0.95, z: 1.0 }, gone, smooth(between(at, 0, 500)));
  p.moth.x += 1.6 * smooth(between(at, 900, 1150)) * (1 - smooth(between(at, 1700, 2300)));
  p.moth = between2(
    p.moth,
    { ...sitting(calm, 0.1, 2.42, 0.08), open: 0.9 },
    smooth(between(at, 2100, 2860)),
  );
  p.lift = 0.6 * p.headY - 0.4 * p.squash;
  p.follow = track(at, [500, 0], [850, 1], [1600, 1], [2000, 0]);
  p.lean = 0.012 * shake;
  p.shiver = 0;
  p.glory = smooth(between(at, 900, 1500)) * mix(1, 0.75, smooth(between(at, 1700, 2900)));
  p.squeak = between(at, 1500, 2050);
  p.blow = track(
    at,
    [0, 0],
    [600, 0.2],
    [860, 0.25],
    [1030, -1],
    [1480, -0.9],
    [1950, 0.4],
    [2450, -0.14],
    [2950, 0],
  );
  return p;
}

/** His pose at a moment. */
export function lionPose(f: ShowFrame): LionPose {
  // What the last second left, runs into what comes.
  if (f.past !== null)
    return between2(lastTen(f, 10_000), afterZero(f.past), smooth(between(f.past, 0, 180)));
  const { left } = f;
  const one = lastSecond(f);
  if (left === null || (one === null && left > 60_000)) return minutes(f);
  if (one === null) return lastMinute(f, left);
  const at = 10_000 - left;
  return between2(lastMinute(f, 10_001), lastTen(f, at), smooth(between(at, 0, 300)));
}
