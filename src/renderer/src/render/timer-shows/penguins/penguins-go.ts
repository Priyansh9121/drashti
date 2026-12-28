import { between, chance, mix, settle, smooth, unit } from '../kit';
import { EYES, type PartName, SNOW_EYES } from './penguins-atlas';
import {
  along,
  BUILDER,
  CHICK,
  CLIMBER,
  EDGE,
  FIRST,
  flightX,
  flightY,
  FLY,
  goAt,
  groundAt,
  hop,
  landsAt,
  LARGE,
  lay,
  type Lay,
  lifted,
  PARASOL,
  POOL,
  powder,
  PUSH,
  RINGED,
  rings,
  ROW,
  ROW_UNIT,
  rowX,
  RUN,
  type Scene,
  shade,
  SHY,
  sized,
  SKIER,
  SLEEPER,
  slid,
  splash,
  sunk,
  swell,
  wetAt,
} from './penguins-crew';
import { collar } from './penguins-wait';
import { slideAt } from './penguins-snow';

/*
 * The penguins' last ten seconds and their zero: one slides each second, each in its own way; then the smallest gives a tiny
 * hop.
 */
const named = (kind: 'stand' | 'slide' | 'fly' | 'swim', i: number): PartName =>
  `${kind}${String(i)}` as PartName;
/** How it slides: its picture, and how much it is turned as the slide is. The builder rolls, over and over. */
const SLIDES: readonly PartName[] = [
  'slide0',
  'slide1',
  'slide2',
  'slide3',
  'slide4',
  'slide5',
  'slide6',
  'slide7',
  'fly8',
];

/** Who goes in is seen down to here. */
const WET = POOL + 6;

/** Those who are on their way down, on the slide and in the air. */
export function goes(s: Scene): void {
  for (let i = CHICK - 1; i >= 0; i--) {
    const a = goAt(i) - s.c;
    // It is not gone as it goes in: the water closes over it.
    if (a > 0 && a <= RUN + 0.24) one(s, i, a);
  }
}
function one(s: Scene, i: number, a: number): void {
  const { t } = s;
  if (a < PUSH) {
    // It sets out, and lies down as the ice takes it.
    const w = a / PUSH;
    const from = i === CLIMBER ? EDGE : FIRST;
    const start = slideAt(slid(PUSH));
    const x = mix(from, start.x, smooth(w));
    const y = mix(groundAt(from), start.y, smooth(w));
    const far = mix(7.65, start.far, w);
    const crouch = hop(unit(w * 1.6));
    const lies = smooth(between(w, 0.55, 1));
    shade(s, x, y, sized(far), 0, 0.55);
    const up = i === CLIMBER ? 0 : lifted(w * 1.2) * (1 - lies);
    const how: Lay = {
      turn: (i === CLIMBER ? 0.5 * w * w : i === SLEEPER ? 0.5 * w ** 1.6 : 0.16 * w) * (1 - 0.6 * lies),
      tall: 1 - 0.1 * crouch,
      wide: 1 + 0.06 * crouch,
    };
    if (lies < 1)
      lay(s, i === CLIMBER ? 'fly0' : named('stand', i), x, y - up, sized(far), {
        ...how,
        a: 1 - unit(lies * 2 - 1),
      });
    if (lies > 0) {
      const on = along(start, 0.6);
      lay(s, SLIDES[i] ?? 'slide0', x, y, sized(far), {
        ...on,
        turn: mix(how.turn ?? 0, on.turn ?? 0, lies),
        a: unit(lies * 2),
      });
    }
    return;
  }
  if (a < RUN - FLY) onIce(s, i, a, t);
  else flies(s, i, (a - (RUN - FLY)) / FLY, t);
}
function onIce(s: Scene, i: number, a: number, t: number): void {
  const q = between(a, PUSH, RUN - FLY);
  const spot = slideAt(slid(a));
  const { x, y, far } = spot;
  const size = sized(far);
  const hide = far - 0.02;
  const side = spot.dx / Math.hypot(spot.dx, 0.22);
  const on = along(spot, i === SKIER || i === RINGED ? 0.85 : 0.75);
  shade(s, x, y, size * (i === LARGE ? 1.5 : 1.15), hide, 0.55);
  // What it throws up behind it.
  const speed = unit(q * 2);
  for (let k = 0; k < 2; k++) {
    const old = ((a * 5 + k * 0.5) % 1) * 0.75;
    powder(
      s,
      x - side * (30 + 60 * old),
      y - 2,
      old,
      (i === LARGE ? 60 : 36) * speed,
      80 + i * 3 + k + Math.floor(a * 5 + k * 0.5) * 7,
      hide - 0.05,
    );
  }
  if (i === RINGED) {
    spins(s, a, x, y, size, hide, on.turn ?? 0);
    return;
  }
  if (i === BUILDER) {
    // It rolls, and the snow rolls with it: a ball that grows and grows.
    const grows = smooth(unit(q * 1.2));
    lay(s, 'fly8', x, y + 0.1 * size, size, { turn: a * 9.5, about: 0.5, far: hide, tall: 0.94 });
    const ball = mix(0.35, 1.25, grows);
    lay(s, 'ball', x, y - 0.4 * size, size * ball, { turn: a * 9.5, far: hide - 0.1, a: unit(q * 6) });
    return;
  }
  const shakes =
    i === CLIMBER
      ? 0.1 * Math.sin(t / 45)
      : i === SKIER
        ? 0.08 * Math.sin(a * 17)
        : i === SHY
          ? 0.06 * Math.sin(t / 30)
          : i === LARGE
            ? 0.02 * Math.sin(t / 40)
            : 0;
  lay(s, SLIDES[i] ?? 'slide0', x, y + 3, size, {
    wide: on.wide ?? 1,
    turn: (on.turn ?? 0) + shakes - (i === PARASOL ? 0.1 * side : 0),
    tall: i === LARGE ? 1 + 0.02 * Math.sin(t / 45) : 1,
    far: hide,
  });
}
/** The one with the ring, round and round like a top: half from before and half from behind, each to the one side and the other. */
function spins(s: Scene, a: number, x: number, y: number, size: number, far: number, turn: number): void {
  const r = (a * 1.7) % 1;
  const away = r > 0.25 && r < 0.75;
  lay(s, away ? 'turned2' : 'slide2', x, y, size, {
    wide: (r < 0.5 ? 1 : -1) * (0.86 + 0.14 * Math.sin(((r * 4) % 1) * Math.PI)),
    turn: turn + 0.07 * Math.sin(a * 21),
    far,
    wet: WET,
    about: 0.3,
  });
}
function flies(s: Scene, i: number, q: number, t: number): void {
  const x = flightX(i, q);
  const y = flightY(q);
  const size = sized(5.95) * (1 + 0.08 * smooth(unit(q)));
  // `y` is its middle: its feet are so far under it.
  const feet = (about: number): number => y + about * size;
  const was = SLIDES[i] ?? 'slide0';
  const on = slideAt(1);
  const start = along(on, 0.75).turn ?? 0;
  // What it lay as goes over into what it flies as.
  const w = smooth(unit(q * 6));
  const turns = (name: PartName, about: number, turn: number, a: number): void => {
    lay(s, name, x, feet(about), size, { turn, about, a, wet: WET });
  };
  switch (i) {
    case CLIMBER:
      // Head over heels.
      if (w < 1) turns(was, 0.5, start - 1.5 * q, 1 - unit(w * 2 - 1));
      turns('fly0', 0.5, start - 1.5 * q - 5.6 * q * q, unit(w * 2));
      break;
    case RINGED:
      spins(s, RUN - FLY + q * FLY, x, feet(0.4), size, 0, start * (1 - q) + 0.25 * Math.sin(q * 9));
      break;
    case SKIER:
      if (w < 1) turns(was, 0.45, start, 1 - unit(w * 2 - 1));
      turns('fly3', 0.45, start * (1 - w) + 0.3 * Math.sin(q * 6), unit(w * 2));
      break;
    case SLEEPER: {
      // It wakes only in the air.
      const wakes = smooth(between(q, 0.5, 0.62));
      if (wakes < 1) turns(was, 0.3, start * (1 - q) + 0.5 * q, 1 - unit(wakes * 2 - 1));
      turns('fly4', 0.45, 0.5 * (1 - wakes) + 0.1 * Math.sin(t / 28), unit(wakes * 2));
      break;
    }
    case PARASOL:
      turns(was, 0.5, start * (1 - smooth(unit(q * 2))) + 0.13 * Math.sin(q * 7), 1);
      break;
    case SHY: {
      // In the air it finds that it is fun.
      const fun = smooth(between(q, 0.34, 0.46));
      if (fun < 1) turns(was, 0.45, start * (1 - q) - 0.1 * q, 1 - unit(fun * 2 - 1));
      turns('fly7', 0.45, 0.22 * Math.sin((q - 0.34) * 9), unit(fun * 2));
      break;
    }
    case BUILDER:
      turns('fly8', 0.5, (RUN - FLY + q * FLY) * 9.5, 1);
      // At the lip the ball bursts.
      lay(s, 'ball', x, y, size * 1.25 * (1 + q), { turn: (RUN - FLY) * 9.5, a: 1 - q * 9 });
      powder(s, 1470, 660, q * FLY, 150, 97);
      powder(s, 1500, 640, q * FLY - 0.05, 120, 98);
      break;
    default:
      // On its belly: a dive.
      turns(was, 0.3, mix(start, i === LARGE ? 0.75 : 1.0, smooth(unit(q))), 1);
  }
}

/** Those who are in: they come up in their places, and cheer for the next. */
export function pool(s: Scene): void {
  const { c, t } = s;
  for (let i = 0; i < CHICK; i++) {
    const since = wetAt(i) - c - 0.5;
    if (since <= 0) continue;
    const x = rowX(i);
    const up = 1 - (1 - settle(since / 0.4)) * (1 + 1.2 * settle(since / 0.4));
    const shake = Math.max(0, 1 - since / 0.75);
    const wet = ROW + swell(t, i);
    // As the next goes in, all throw up their wings.
    const age = c > 0 ? 1 - (c % 1) : 0;
    const cheer =
      hop(between(age, 0.03 + 0.012 * (9 - i), 0.55 + 0.012 * (9 - i))) * smooth(between(since, 0.9, 1.1));
    const y = wet + ROW_UNIT * (sunk(i) + 0.95 * (1 - up)) - 32 * cheer;
    rings(s, x, wet, since, 120);
    const how: Lay = { turn: 0.045 * Math.sin(t / 500 + i * 2) + 0.12 * shake * Math.sin(since * 38), wet };
    swims(s, i, x, y, unit(cheer * 1.7), how);
    collar(s, x, wet, ROW_UNIT * (i === LARGE ? 1.25 : 1));
  }
}
/** One in the water: calm, or its wings in the air as `cheer` says. */
function swims(s: Scene, i: number, x: number, y: number, cheer: number, how: Lay): void {
  if (cheer > 0) lay(s, named('fly', i), x, y, ROW_UNIT, { ...how, a: unit(cheer * 2) });
  if (cheer < 1) lay(s, named('swim', i), x, y, ROW_UNIT, { ...how, a: 1 - unit(cheer * 2 - 1) });
}

// ---- zero -----------------------------------------------------------------------------------------

/** After zero: a small plip, nothing; then all the water there is, and all ten go up with it. */
const BURST = 0.3;
const PLIP = { x: 1512, y: POOL };
const startOf = (i: number): number => BURST + (i === CHICK ? 0 : 0.04 + 0.13 * (1 - rowX(i) / 1700));
const longOf = (i: number): number => (i === CHICK ? 1.12 : 0.94 + 0.1 * chance(i, 81));
/** The golden glasses come down from above on to a pair of eyes: `on` seconds since they set out. */
function glasses(
  s: Scene,
  on: number,
  x: number,
  y: number,
  size: number,
  [ex, ey, lean, apart]: readonly [number, number, number, number],
  turn: number,
  great = 1,
): void {
  if (on <= 0) return;
  const down = settle(on / 0.18);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const wide = (apart / 0.2) * size * great * 1.04;
  lay(
    s,
    'glasses',
    x + (cos * ex - sin * ey) * size,
    y + (sin * ex + cos * ey) * size - 90 * (1 - down) + 5 * Math.exp(-on * 9) * Math.sin(on * 30),
    wide,
    {
      turn: turn + lean + 0.5 * (1 - down),
      a: unit(on / 0.06),
    },
  );
}
export function finale(s: Scene, calm: number, room: boolean): void {
  const { c, t } = s;
  const z = -c;
  // The smallest first: it is behind the others till it flies.
  for (let i = CHICK; i >= 0; i--) {
    const home = rowX(i);
    const small = i === CHICK;
    const start = startOf(i);
    const q = (z - start) / longOf(i);
    const wet = ROW + swell(t, i);
    const low = wet + ROW_UNIT * sunk(i);
    if (q <= 0) {
      if (!small) {
        swims(s, i, home, low, 0, { turn: 0.045 * Math.sin(t / 500 + i * 2), wet });
        collar(s, home, wet, ROW_UNIT * (i === LARGE ? 1.25 : 1));
      } else {
        // Is that all? It looks at the hall.
        const y = PLIP.y + 26 + 60 * hop(unit(z / 0.24));
        const still = unit(z / 0.12);
        if (still < 1) lay(s, 'fly9', PLIP.x, y, sized(5.95), { wet: PLIP.y, a: 1 - unit(still * 2 - 1) });
        lay(s, 'swim9', PLIP.x, y, sized(5.95), { wet: PLIP.y, a: unit(still * 2) });
        collar(s, PLIP.x, PLIP.y, 200, still);
      }
      continue;
    }
    if (q < 1) {
      // Up out of the water, and into it again; those under the numbers not so high.
      const under = small ? PLIP.y + 26 : low;
      const high =
        (small
          ? room
            ? 640
            : 300
          : home < 700
            ? 430 + 170 * chance(i, 82)
            : (room ? 430 : 210) + 80 * chance(i, 83)) * calm;
      const x = mix(small ? PLIP.x : home, home, smooth(q));
      const y = mix(under, ROW + ROW_UNIT * (small ? 1.6 : sunk(i) + 1.1), q) - (high + 130) * hop(q);
      const over = i % 3 === 0 && !small;
      const w = smooth(unit(q * 12));
      const how: Lay = {
        turn: (i % 2 ? 1 : -1) * (over ? 2 * Math.PI * smooth(q) : 0.3 * Math.sin(q * 6)),
        about: 0.5,
        wet: mix(small ? PLIP.y : ROW, ROW, q) + 6,
        wide: 1 + 0.04 * Math.sin(t / 26 + i),
      };
      const size = small ? mix(sized(5.95), 300, w) : ROW_UNIT;
      if (w < 1) lay(s, named('swim', i), x, y, size, { ...how, a: 1 - unit(w * 2 - 1) });
      lay(s, named('fly', i), x, y, size, { ...how, a: unit(w * 2) });
      continue;
    }
    // Under, up again in its place; then the glasses.
    const back = z - start - longOf(i) - 0.05;
    if (back <= 0) continue;
    const e = settle(back / 0.36);
    const up = 1 - (1 - e) * (1 + 1.2 * e);
    const on = z - (1.62 + 0.045 * i + (small ? 0.03 : 0));
    const nod = on > 0.12 ? Math.exp(-(on - 0.12) * 7) * smooth(unit((on - 0.12) * 14)) : 0;
    const size = small ? 330 : ROW_UNIT;
    const y = wet + size * (sunk(i) + 0.95 * (1 - up)) + 9 * nod;
    const turn = 0.035 * Math.sin(t / 600 + i * 1.3);
    rings(s, home, wet, back, 125);
    swims(s, i, home, y, 0, { turn, wet });
    // The smallest one's are too large, and slip.
    const slips = small ? 0.05 * smooth(between(on, 0.24, 0.4)) : 0;
    const eyes = EYES[i];
    if (eyes) glasses(s, on, home, y + slips * size, size, eyes, turn, small ? 1.42 : 1.1);
    collar(s, home, wet, size * (i === LARGE ? 1.25 : 1));
  }
}
/** The penguin of snow wears them too. */
export function snowGlasses(s: Scene, x: number, y: number, size: number): void {
  glasses(s, -s.c - 2.2, x, y, size, SNOW_EYES, 0, 1.15);
}

/** The splashes of those who go in; and `front`, those along the foot of the picture, before the row there. */
export function splashes(s: Scene, calm: number, room: boolean, front: boolean): void {
  const { c } = s;
  for (let i = 0; i < CHICK; i++) {
    const age = wetAt(i) - c;
    if (age <= 0 || age > 2.4) continue;
    // It comes up in its place at the front.
    if (front) splash(s, rowX(i), ROW + 10, 100, age - 0.44, 40 + i, true);
    else {
      rings(s, landsAt(i), POOL, age, (i === LARGE ? 210 : 140) + 6 * i);
      splash(s, landsAt(i), POOL + 8, (225 + 14 * i) * (i === LARGE ? 1.5 : 1), age, 10 + i);
    }
  }
  const z = -c;
  if (z <= 0) return;
  const big = z - BURST;
  if (!front) {
    // The tiny one's: next to nothing.
    rings(s, PLIP.x, PLIP.y, z, 60);
    splash(s, PLIP.x, PLIP.y, 50, z, 60);
    // Under a time that stays it is lower.
    splash(s, 1560, POOL + 22, (room ? 560 : 400) * calm, big, 61);
    splash(s, 1775, POOL + 36, (room ? 400 : 320) * calm, big - 0.06, 62);
  }
  // It runs along the foot of the picture to the left, lower and lower.
  for (let k = 0; k < 5; k++)
    if ((k % 2 === 0) === front)
      splash(s, 1330 - 270 * k, ROW + 14, (300 - 26 * k) * calm, big - 0.07 - 0.055 * k, 63 + k, front);
  if (front)
    for (let i = 0; i <= CHICK; i++)
      splash(s, rowX(i), ROW + 10, 130, z - startOf(i) - longOf(i), 80 + i, true);
}
