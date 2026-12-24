import {
  between,
  cameraOf,
  mix,
  momentAt,
  onPicture,
  orbitOf,
  smooth,
  sunAngle,
  sunOf,
  type Orbit,
} from './world-day';
import type { Shot } from './world-scene';

/** What the moods of the access page do to the picture of a moment; all from numbers, so any moment can be drawn again. */

/**
 * The arrival: the seconds its light takes to its height, and the sun's angle there, clear over the edge. Drashti's own
 * window waits for it, 1.2 s after the yes at most (main/access/lock-goes.ts), and the page hears the yes 0.1 s late.
 */
export const ARRIVAL_S = 1;
export const ARRIVAL_SUN = 113;
/** Where its light first shows, on the edge. */
const FIRST_LIGHT = 122;
/** The access has ended: the deep of the night. */
const ENDED_S = 50.5;
/** At most so many points of the window the picture leans after the pointer: the Earth, and the nearest stars more. */
const LEAN_EARTH = 5;
const LEAN_STARS = 3;

/** A number between 0 and 1, always the same for the same place in a row. */
export const chance = (n: number, row: number): number => {
  const x = Math.sin(n * 127.1 + row * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** The middles of the thickest clouds on the clouds' map: where lightning may be. */
const STORMS: readonly (readonly [x: number, y: number])[] = [
  [0.049, 0.531],
  [0.102, 0.594],
  [0.206, 0.573],
  [0.258, 0.51],
  [0.372, 0.615],
  [0.424, 0.448],
  [0.549, 0.677],
  [0.612, 0.698],
  [0.659, 0.302],
  [0.758, 0.344],
  [0.815, 0.302],
  [0.935, 0.74],
  [0.997, 0.51],
];
const FLASH_EVERY = 1.9;

/** Lightning far inside a cloud: soft, small, in one place at a time and never twice within a second. */
export function lightningAt(seconds: number, cloudsTurn: number, dark: number): Shot['flashes'] {
  const slot = Math.floor(seconds / FLASH_EVERY);
  const s = seconds - slot * FLASH_EVERY;
  if (dark <= 0 || s > 0.75 || chance(slot, 1) > 0.62) return [];
  const near = STORMS.filter(([x]) => {
    const ahead = x - cloudsTurn - Math.floor(x - cloudsTurn);
    return ahead > 0.015 && ahead < 0.095;
  });
  const place = near[Math.floor(chance(slot, 2) * near.length)];
  if (!place) return [];
  const beat = (at: number, long: number) => between(at - 0.04, at, s) * between(at + long, at, s);
  const strength = beat(0.06, 0.2) + 0.55 * beat(0.4, 0.3);
  return [
    [
      place[0] + (chance(slot, 3) - 0.5) * 0.012,
      place[1] + (chance(slot, 4) - 0.5) * 0.05,
      strength * dark * mix(0.5, 1, chance(slot, 5)),
      mix(0.02, 0.05, chance(slot, 6)),
    ],
  ];
}

const METEOR_EVERY = 13;
/** A shooting star, now and then in the dark: down into the air over the edge. */
export function meteorAt(seconds: number, dark: number): Shot['meteor'] {
  const slot = Math.floor(seconds / METEOR_EVERY);
  const s = (seconds - slot * METEOR_EVERY - 4) / 0.95;
  if (dark < 0.5 || s <= 0 || s >= 1 || chance(slot, 11) > 0.8) return null;
  const x = mix(-1.15, -0.35, chance(slot, 12)),
    y = mix(0.5, 0.85, chance(slot, 13)),
    long = mix(0.35, 0.6, chance(slot, 14)),
    down = mix(-0.9, -0.45, chance(slot, 15));
  const bright = dark * between(1, 0.55, s) * between(0, 0.12, s);
  return [x, y, x + long * Math.cos(down), y + long * Math.sin(down), smooth(s) * 1.25, bright];
}

export interface Playing {
  /** Of the day and the Earth's turn. */
  seconds: number;
  /** The ring along the edge, and the dimmed edge after a refusal: 0 to 1. */
  asking: number;
  wrong: number;
  /** Seconds of the arrival so far, and the sun's angle when it began; null before. */
  arriving: { s: number; readonly from: number } | null;
  ended: boolean;
  /** The pointer from the window's middle, -1 to 1 each way. */
  lean: readonly [number, number];
}

/** What is drawn at a moment of the play in a window of that shape. */
export function shotOf(play: Playing, width: number, height: number): Shot {
  const seconds = play.ended ? ENDED_S : play.seconds;
  let angle = sunAngle(seconds);
  let orbit: Orbit = orbitOf(width, height);
  let arrival = 0;
  let rising = ARRIVAL_SUN;
  let ownSun = true;
  if (play.arriving) {
    // We rise and swing round towards the edge, and the sun is called to it by the shorter way.
    const { s, from } = play.arriving;
    const way = (ARRIVAL_SUN - from) % 360;
    angle = from + (way > 180 ? way - 360 : way < -180 ? way + 360 : way) * smooth(s / (ARRIVAL_S * 0.8));
    const rise = smooth(s / ARRIVAL_S);
    orbit = {
      height: orbit.height + 0.13 * rise,
      pitch: mix(orbit.pitch, 31, rise),
      yaw: mix(orbit.yaw, 9, rise),
      roll: mix(orbit.roll, 3, rise),
      lens: orbit.lens * mix(1, 0.92, rise),
    };
    // It comes up from where it stands at the edge already; from any other hour a new one breaks over it, and the old
    // one, on its way there over the sky, is not seen: there is never more than one.
    const stood = ((from % 360) + 360) % 360;
    ownSun = stood > 100 && stood < FIRST_LIGHT;
    rising = mix(ownSun ? stood : FIRST_LIGHT, ARRIVAL_SUN, smooth(s / (ARRIVAL_S * 0.8)));
    // While the card draws its tick (0.3 s) the light is no more than a hint.
    arrival = smooth((s - 0.12) / (ARRIVAL_S - 0.12));
    // It stays at its height until this window goes, and nothing in it stops: ever so slowly we rise on, and the sun
    // with us.
    const on = Math.max(0, s - ARRIVAL_S);
    const slowly = (on * on) / (on + 0.8);
    angle -= slowly;
    rising -= slowly;
    orbit = { ...orbit, height: orbit.height + 0.012 * slowly, yaw: orbit.yaw + 0.5 * slowly };
  }
  const point = (2 * orbit.lens) / height;
  const [x, y] = play.lean;
  const aside = (LEAN_EARTH * point * 180) / Math.PI;
  const now = momentAt(angle, seconds);
  const dark = play.ended ? 0 : between(0.5, 1, now.stars);
  const round = seconds / 2.6;
  return {
    ...now,
    orbit: { ...orbit, yaw: orbit.yaw - x * aside, pitch: orbit.pitch - y * aside },
    air: 1 - 0.68 * play.wrong,
    exposure: now.exposure * (play.ended ? 0.5 : 1 - 0.18 * play.wrong),
    ownSun,
    ring: [mix(0.62, -0.62, round - Math.floor(round)), play.asking, -1],
    flashes: lightningAt(seconds, now.clouds, dark),
    meteor: meteorAt(seconds, dark),
    arrival: [...(onPicture(sunOf(rising), cameraOf(orbit)) ?? [0, 0]), arrival],
    lean: [(x * LEAN_STARS * point) / 3, (y * LEAN_STARS * point) / 3],
  };
}
