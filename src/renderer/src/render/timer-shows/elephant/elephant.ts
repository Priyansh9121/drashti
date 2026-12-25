import { ART, MARKS, PLACES } from './elephant-art';
import { type Face, face, onHead, part, type Point, torso, trunk } from './elephant-body';
import { brim, curtain, drip, float, fountain, inWindow, jet, onGlass, splash } from './elephant-water';
import { room, shade } from './elephant-room';
import { type Box, type DrawShow, END_MS, type ShowFrame } from '../frame';
import {
  between,
  type Cell,
  cells,
  chance,
  glow,
  labelled,
  land,
  lastSecond,
  lay,
  type Metal,
  metalFor,
  mix,
  picture,
  quiet,
  quietLabel,
  RICH_GOLD,
  smooth,
  sparkle,
  struck,
  unit,
} from '../kit';

/*
 * “Elephant’s bath” (alpha.31), for children: a round little elephant in a white and blue bath that is far too small, with a
 * duck. He hangs out over its side, and what of him is in it nobody sees, for steam and foam: this stands in a mandir, and
 * an elephant sitting upright, with his belly and feet before us, is somebody else there. The water in the bath's window is
 * the time gone. He showers, throws the duck, scrubs the digits, sneezes a bubble; in the last minute the bath is brimful
 * and the duck rides the waves. In the last ten seconds he drinks it all, a gulp a second, his cheeks rounder and rounder,
 * the duck more and more worried; and at zero it comes out again, all at once, over everything.
 */

const PEARL: Metal = ['#ffffff', '#e8f0fb', '#ffffff', '#b4c7e4', '#5f79ab'];

/** His trunk from its root, five points of it: where each pose has them. */
type Arm = readonly [Point, Point, Point, Point, Point];
const REST: Arm = [[0, 0], [0.42, 0.62], [1.02, 0.86], [1.62, 0.5], [1.78, -0.16]]; // prettier-ignore
const UP: Arm = [[0, 0], [0.95, 0.42], [1.95, 0.0], [2.3, -1.35], [1.75, -2.6]]; // prettier-ignore
const OVER: Arm = [[0, 0], [1.0, 0.4], [1.9, -0.45], [1.75, -1.95], [0.75, -2.45]]; // prettier-ignore
const HIGH: Arm = [[0, 0], [1.05, 0.42], [2.05, -0.05], [2.45, -1.3], [2.42, -2.5]]; // prettier-ignore
const DOWN: Arm = [[0, 0], [0.22, 0.85], [0.3, 1.65], [0.1, 2.35], [-0.35, 2.8]]; // prettier-ignore
const REACH: Arm = [[0, 0], [0.9, 0.5], [1.9, 0.4], [2.7, -0.15], [3.25, -0.95]]; // prettier-ignore
const REACH_UP: Arm = [[0, 0], [1.1, 0.35], [2.2, -0.5], [2.4, -2.0], [2.1, -3.3]]; // prettier-ignore
const TICKLE: Arm = [[0, 0], [0.45, 0.6], [1.05, 0.62], [1.35, 0.05], [1.0, -0.45]]; // prettier-ignore
const SNEEZE: Arm = [[0, 0], [1.0, 0.4], [2.0, 0.35], [2.85, 0.0], [3.45, -0.5]]; // prettier-ignore
const DRINK: Arm = [[0, 0], [0.1, 0.95], [0.22, 1.85], [0.16, 2.75], [0.0, 3.5]]; // prettier-ignore
const BLAST: Arm = [[0, 0], [0.75, 0.42], [1.4, -0.35], [1.35, -1.6], [0.95, -2.75]]; // prettier-ignore
/** How he hangs out over the bath's side, towards the numbers: how far his head goes with it, and turns. */
const OUT = { x: 0.95, y: 0.16, turn: 0.17 };
/** With hours to show he is this much smaller, and the numbers so much wider. */
const SMALL = 0.52;
const toward = (a: Arm, b: Arm, p: number): Arm =>
  a.map((q, i) => [mix(q[0], b[i]?.[0] ?? 0, p), mix(q[1], b[i]?.[1] ?? 0, p)] as const) as unknown as Arm;
/** 0, up to 1 from `a`, and down again by `b` (ms). */
const hold = (c: number, a: number, b: number, rise = 700, fall = 700): number =>
  smooth(between(c, a, a + rise)) * (1 - smooth(between(c, b - fall, b)));
const bow = (p: number): number => (p <= 0 || p >= 1 ? 0 : 4 * p * (1 - p));

interface Duck {
  /** Null: on his head, going with it. */
  at: Point | null;
  /** 0 with him, 1 on top of the first digit. */
  perch: number;
  up: number;
  turn: number;
  size: Point;
  kind: 'duckCalm' | 'duckWorried' | 'duckGlad';
  umbrella: number;
}
/** All that is asked of the picture in one moment. */
interface Act {
  face: Face;
  arm: Arm;
  /** The trunk goes down into the tub, behind its front. */
  inside: boolean;
  gulps: (readonly [number, number])[];
  fat: number;
  duck: Duck;
  brush: number;
  /** The shower: how far the water has come, and how far its end. */
  shower: Point;
  /** The sneezed bubble: ms since it began, or null. */
  sneezed: number | null;
  /** The digit he scrubs: how much foam is on it, and how it gives. */
  scrubs: number;
  rub: Point;
  tub: { hop: number; lean: number; wide: number };
  level: number;
  wave: number;
  foam: number;
  /** A foam beard, 0 to 1. */
  beard: number;
  /** Ms since the foam landed on his head, or null. */
  lather: number | null;
  shake: number;
  /** How far the digit `i` is pushed about, in its own height. */
  push: (i: number) => Point;
}

const CYCLE = 9000;
type Gag = 'shower' | 'duck' | 'brush' | 'sneeze' | 'surf' | 'none';
const ROUND: readonly Gag[] = ['duck', 'shower', 'brush', 'sneeze'];
const LAST_MINUTE: readonly Gag[] = ['surf', 'sneeze', 'brush', 'shower', 'surf'];

/** He sits and lives: breathes, blinks, looks about, an ear now and then. */
function idle(f: ShowFrame, level: number): Act {
  const { t } = f;
  const slot = Math.floor(t / 3700);
  const into = t % 3700;
  const blink = t > 400 && into < 150;
  const flick =
    0.16 * Math.sin(into / 60) * hold(into, 1900, 2700, 150, 500) * (chance(slot, 3) > 0.5 ? 1 : 0);
  const glance = (n: number): Point => [chance(n, 5) * 1.3 - 0.35, chance(n, 6) * 0.8 - 0.4];
  const [a, b] = [glance(slot - 1), glance(slot)];
  const q = smooth(between(into, 0, 160));
  return {
    face: {
      fill: 0,
      x: 0.03 * Math.sin(t / 1900),
      y: 0.045 * Math.sin(t / 900),
      turn: 0.028 * Math.sin(t / 1500),
      tall: 1,
      ears: [0.05 * Math.sin(t / 760) + flick, -0.05 * Math.sin(t / 760 + 0.7) - flick],
      open: 1,
      look: t === 0 ? [0.25, 0] : [mix(a[0], b[0], q), mix(a[1], b[1], q)],
      cross: 0,
      wide: 1,
      lids: blink ? (into > 40 && into < 110 ? 'shut' : 'half') : 'open',
      brow: [0.4, 0],
      mouth: 'wide',
    },
    arm: REST.map(([x, y], i) => [
      x + 0.05 * i * Math.sin(t / 800 - i * 0.7),
      y + 0.02 * i * Math.sin(t / 620 - i * 0.7),
    ]) as unknown as Arm,
    inside: false,
    gulps: [],
    fat: 1,
    duck: {
      at: null,
      perch: 0,
      up: 0,
      turn: 0.05 * Math.sin(t / 700),
      size: [1, 1],
      kind: 'duckCalm',
      umbrella: 0,
    },
    brush: 0,
    shower: [0, 0],
    sneezed: null,
    scrubs: 0,
    rub: [0, 0],
    tub: { hop: 0, lean: 0, wide: 1 },
    level,
    wave: 0.028,
    foam: 0,
    beard: 0,
    lather: null,
    shake: 0,
    push: () => [0, 0],
  };
}

/** One of his jokes, `c` ms into it (CYCLE long, from his rest and back to it). */
function joke(act: Act, gag: Gag, c: number, { t, since }: ShowFrame, over: boolean): Act {
  const how = act.face;
  // Each point of the trunk comes a little after the one before it.
  const late = (pose: (c: number) => Arm): Arm =>
    act.arm.map((_, i) => pose(c - i * 48)[i] ?? [0, 0]) as unknown as Arm;
  if (gag === 'shower') {
    act.arm = late((c) => toward(act.arm, UP, hold(c, 700, 6900, 800, 900)));
    act.shower = [between(c, 5200, 5800), between(c, 1900, 2500)];
    const wet = hold(c, 2200, 5700, 300, 400);
    const shiver = 0.06 * Math.sin(t / 45) * hold(c, 5900, 6700, 100, 300);
    act.gulps = wet > 0 ? [[(c / 330) % 1, 0.07 * wet]] : [];
    act.face = {
      ...how,
      turn: how.turn * (1 - wet) - 0.09 * wet + shiver,
      y: how.y + 0.05 * Math.sin(t / 130) * wet,
      ears: [
        how.ears[0] + 0.2 * wet * Math.sin(t / 110) - shiver * 5,
        how.ears[1] - 0.2 * wet * Math.sin(t / 110 + 0.8) - shiver * 5,
      ],
      lids: wet > 0.5 ? 'glad' : how.lids,
      look: [mix(how.look[0], 0.7, between(c, 700, 1200)), mix(how.look[1], -0.7, between(c, 700, 1200))],
    };
    act.duck = {
      ...act.duck,
      kind: wet > 0.3 ? 'duckGlad' : 'duckCalm',
      turn: act.duck.turn + 0.12 * wet * Math.sin(t / 95),
    };
    act.wave += 0.03 * wet;
  } else if (gag === 'duck') {
    // Up once, to try; then too far: it lands on the number, sits there like a queen, and jumps home by itself.
    const dip = 0.4 * (bow(between(c, 2600, 2950)) + 1.5 * bow(between(c, 4150, 4550)));
    act.arm = late((c) =>
      toward(toward(act.arm, OVER, hold(c, 600, 6300, 800, 900)), HIGH, hold(c, 1600, 5600, 700, 700)),
    ).map(([x, y], i) => [x, y + (dip * i) / 4]) as unknown as Arm;
    const [one, two, home] = [between(c, 2850, 3650), between(c, 4450, 5350), between(c, 7300, 8150)];
    const there = c >= 5350 && c < 7300;
    // It is bumped when a digit under it changes.
    const bump = there && Number.isFinite(since) ? bow(since / 320) : 0;
    const flying = bow(one) + 1.25 * bow(two) + 1.2 * bow(home);
    const held = smooth(between(c, 1250, 1500)) * (1 - between(c, 5100, 5350));
    const sway = held * 0.1 * Math.sin(t / 210) * (1 - unit(two * 9));
    const sits = bow(between(c, 5350, 5560)) + bow(between(c, 7080, 7300)) + bow(between(c, 8150, 8400));
    const turns = smooth(one) + 2 * smooth(two) - smooth(home);
    act.duck = {
      ...act.duck,
      at: held > 0 ? [held, sway] : null,
      perch: smooth(two) * (1 - smooth(home)),
      up: flying + 0.5 * bump,
      turn: sway * 1.6 + 2 * Math.PI * turns + (there ? 0.07 * Math.sin(t / 240) : 0),
      size: [1 + 0.16 * sits, 1 - 0.2 * sits],
      kind: (flying > 0.1 && home === 0) || bump > 0.2 ? 'duckWorried' : c > 1400 ? 'duckGlad' : 'duckCalm',
    };
    act.push = (i) => (i === 0 ? [0, 0.05 * bow(between(c, 5350, 5620))] : [0, 0]);
    const see = hold(c, 800, 8300, 400, 400);
    // “Did you see that?”
    const us = hold(c, 5900, 6800, 120, 120);
    act.face = {
      ...how,
      turn: how.turn + 0.06 * see + 0.05 * Math.sin(c / 70) * us,
      look: [
        mix(how.look[0], mix(0.85, 0, us), see),
        mix(how.look[1], mix(c < 4900 ? -0.95 : -0.35, 0, us), see),
      ],
      brow: [mix(how.brow[0], unit(flying) + 0.8 * us, see), 0],
      mouth: flying > 0.35 && home === 0 ? 'round' : how.mouth,
      lids: see > 0.5 ? 'open' : how.lids,
      ears: [how.ears[0] + 0.12 * flying, how.ears[1] - 0.12 * flying],
    };
  } else if (gag === 'brush') {
    const reach = hold(c, 1500, 6900, 800, 900);
    const rub = hold(c, 2300, 5900, 200, 300);
    act.arm = late((c) => {
      const to = toward(
        toward(act.arm, DOWN, hold(c, 300, 7900, 700, 800)),
        over ? REACH_UP : REACH,
        hold(c, 1500, 6900, 800, 900),
      );
      const go = hold(c, 2300, 5900, 200, 300);
      return to.map(([x, y], i) => [
        x + 0.05 * i * go * Math.sin(c / 95),
        y + 0.17 * i * go * Math.sin(c / 190),
      ]) as unknown as Arm;
    });
    act.inside = c < 1650 || (c > 6650 && c < 7700);
    act.brush = c > 900 && c < 7300 ? 1 : 0;
    act.rub = [0.014 * rub * Math.sin(c / 95), 0.01 * rub * Math.sin(c / 190)];
    act.scrubs = smooth(between(c, 2300, 3400)) * (1 - smooth(between(c, 7200, 8800)));
    act.face = {
      ...how,
      turn: how.turn + 0.1 * reach + 0.02 * rub * Math.sin(c / 190),
      x: how.x + 0.16 * reach,
      look: [mix(how.look[0], over ? 0.6 : 1, reach), mix(how.look[1], over ? -0.9 : 0.05, reach)],
      brow: [mix(how.brow[0], -0.35, rub), 0],
      lids: c > 6000 && c < 6700 ? 'glad' : how.lids,
    };
  } else if (gag === 'sneeze') {
    // Ah … ah … aaah: three breaths, each higher; then all at once.
    const breath =
      [900, 1500, 2100].reduce(
        (sum, at, i) => sum + (0.24 + 0.14 * i) * smooth(between(c, at, at + 260)),
        0,
      ) *
      (1 - between(c, 2850, 2930));
    const out = between(c, 2850, 2960) * (1 - smooth(between(c, 3250, 4200)));
    const seen = hold(c, 3700, 7600, 300, 500);
    act.arm = late((c) =>
      toward(
        toward(act.arm, TICKLE, hold(c, 500, 3000, 500, 100)),
        SNEEZE,
        between(c, 2850, 2960) * (1 - smooth(between(c, 4000, 5200))),
      ),
    );
    act.arm = act.arm.map(([x, y], i) => [
      x + 0.05 * i * unit(breath) * Math.sin(t / 60),
      y,
    ]) as unknown as Arm;
    act.gulps = out > 0 && c < 3300 ? [[between(c, 2850, 3150), 0.22]] : [];
    act.sneezed = c > 2900 ? c - 2900 : null;
    // The digits jump at it, one after the other.
    act.push = (i) => {
      const p = c - 2950 - 70 * i;
      return [
        0.05 * bow(between(p, 0, 420)),
        -0.13 * bow(between(p, 0, 300)) - 0.04 * bow(between(p, 300, 460)),
      ];
    };
    act.face = {
      ...how,
      y: how.y - 0.22 * breath + 0.38 * out,
      turn: how.turn - 0.1 * breath + 0.1 * out,
      tall: 1 + 0.05 * breath - 0.14 * out,
      ears: [how.ears[0] - 0.2 * breath + 0.5 * out, how.ears[1] + 0.2 * breath - 0.5 * out],
      lids: c > 2350 && c < 3500 ? 'shut' : c > 1500 && c < 2350 ? 'half' : how.lids,
      wide: 1 + 0.16 * seen,
      look: [mix(how.look[0], 1, seen), mix(how.look[1], mix(-0.1, -1, between(c, 3700, 6800)), seen)],
      brow: [mix(how.brow[0], 1, Math.max(seen, unit(breath))), 0.6 * unit(breath)],
      mouth: breath > 0.1 || (c > 3700 && c < 5600) ? 'round' : c > 2850 && c < 3700 ? 'none' : how.mouth,
    };
    const thrown = between(c, 2900, 3600);
    act.duck = {
      ...act.duck,
      up: 1.3 * bow(thrown),
      turn: act.duck.turn - 2 * Math.PI * smooth(thrown),
      kind: c > 2200 && c < 4400 ? 'duckWorried' : 'duckCalm',
    };
    act.tub = { ...act.tub, hop: 0.1 * bow(between(c, 2900, 3200)), lean: -0.02 * out };
  }
  return act;
}

/** The duck rides the waves between his belly and the rim, `c` ms into it (10 s). */
function surf(act: Act, c: number, t: number, wild: number): Act {
  const on = smooth(between(c, 500, 900)) * (1 - smooth(between(c, 8900, 9300)));
  const x = 2.5 * Math.sin((c - 700) / 620) * on;
  const going = Math.cos((c - 700) / 620);
  act.duck = {
    ...act.duck,
    at: on > 0 ? [on, x] : null,
    up: 0.9 * bow(on) + on * 0.1 * Math.sin(t / 160),
    turn: on * (0.24 * going + 0.08 * Math.sin(t / 160)),
    kind: on > 0.6 ? 'duckGlad' : 'duckCalm',
  };
  act.wave += (0.05 + 0.03 * wild) * on;
  act.tub = { ...act.tub, lean: 0.016 * wild * on * Math.sin((c - 700) / 620) };
  act.face = {
    ...act.face,
    look: [mix(act.face.look[0], x / 2.5, on), mix(act.face.look[1], 0.95, on)],
    turn: act.face.turn + 0.05 * on * Math.sin((c - 900) / 620),
    lids: on > 0 && act.face.lids !== 'open' ? 'open' : act.face.lids,
    ears: [act.face.ears[0] + 0.1 * on * going, act.face.ears[1] + 0.1 * on * going],
  };
  return act;
}

/** Where he looks in each of the last ten seconds, 10 first. */
const LOOKS: readonly Point[] = [
  [0, 0],
  [0, -1],
  [0.1, 1],
  [1, -0.1],
  [0, 0.1],
  [-1, 0.2],
  [0.7, 1],
  [0, -1],
  [1, 0],
  [0, 0.15], // prettier-ignore
];
/** A gulp a second. */
function drinking(act: Act, f: ShowFrame, n: number): Act {
  const { t } = f;
  const p = Number.isFinite(f.since) ? unit(f.since / 1000) : 0.9;
  const k = 10 - n;
  const swell = land(between(p, 0.36, 0.7));
  const fill = unit((k + swell) / 10);
  const down = n === 10 ? smooth(between(p, 0.02, 0.34)) : 1;
  const pull = bow(between(p, 0.02, 0.4));
  const pop = bow(between(p, 0.4, 0.8));
  const a = LOOKS[k - 1] ?? [0, 0];
  const b = LOOKS[k] ?? [0, 0];
  const q = smooth(between(p, 0, 0.14));
  // Six: he flaps, and all but flies.
  const fly = n === 6 ? hold(p * 1000, 80, 980, 150, 200) : 0;
  const flap = fly * 0.42 * Math.sin((p * 1000) / 36);
  // Five: the hiccup.
  const hic = n === 5 ? bow(between(p, 0.62, 0.86)) : 0;
  const tremble = n <= 2 ? (3 - n) * 0.014 * Math.sin(t / 17) : 0;
  act.arm = act.arm.map((_, i) => {
    const w = n === 10 ? smooth(between(p - i * 0.03, 0.02, 0.34)) : 1;
    const [x, y] = toward(REST, DRINK, w)[i] ?? [0, 0];
    return [x + 0.03 * i * pull * Math.sin(t / 50), y + 0.09 * i * pull * 0.5 + 0.35 * fill * (i / 4)];
  }) as unknown as Arm;
  act.inside = down > 0.45;
  const gulp = (from: number): readonly [number, number] => [
    1.05 - 1.15 * between(p, from, from + 0.42),
    0.2 + 0.1 * fill,
  ];
  act.gulps = n <= 4 ? [gulp(0.02), gulp(0.2)] : [gulp(0.04)];
  act.fat = 1 + 0.22 * fill;
  act.level = 1 - (k + smooth(between(p, 0.06, 0.5))) / 10;
  act.wave = 0.03 + 0.06 * pop;
  act.foam = 1 - 0.8 * fill;
  act.shake = tremble;
  act.tub = {
    hop: 0.05 * pop + 0.32 * fly,
    // Eight: it rocks on its feet, with all that sucking.
    lean: n === 4 ? 0.05 * bow(between(p, 0.35, 0.95)) : n === 8 ? 0.045 * Math.sin(p * 19) * bow(p) : 0,
    wide: 1 + 0.035 * fill + 0.02 * pop,
  };
  act.face = {
    ...act.face,
    fill,
    x: 0,
    y: 0.1 * pull - 0.4 * fill - 0.1 * pop - 0.42 * hic,
    turn: n === 4 ? 0.06 * bow(between(p, 0.35, 0.95)) : act.face.turn * 0.4,
    tall: 1 - 0.05 * pull + 0.05 * pop + 0.09 * hic,
    ears: [0.12 * fill + 0.2 * pop + flap + 0.4 * hic, -0.12 * fill - 0.2 * pop - flap - 0.4 * hic],
    look: [mix(a[0], b[0], q), mix(a[1], b[1], q)],
    cross: n === 1 ? 0.75 * smooth(between(p, 0.05, 0.3)) : 0,
    wide: 1 + 0.26 * fill + 0.12 * hic,
    lids: n > 2 && p > 0.12 && p < 0.34 && k % 2 === 1 ? 'half' : 'open',
    brow: [0.2 + 0.9 * fill, 0.9 * fill],
    mouth: 'none',
  };
  const open = n > 3 ? 0 : n === 3 ? land(between(p, 0.2, 0.55)) : 1;
  act.duck = {
    at: null,
    perch: 0,
    up: 0.16 * pop * (1 + fill) + 0.25 * fly + (n === 5 ? 1.1 * bow(between(p, 0.64, 1)) : 0),
    turn: 0.07 * Math.sin(t / (n <= 3 ? 40 : 260)) * (n <= 3 ? 0.35 : 1),
    size: n <= 2 ? [1.07, 0.9] : [1, 1],
    kind: n >= 9 ? 'duckCalm' : 'duckWorried',
    umbrella: open,
  };
  return act;
}

/** PFFFFT. */
function finale(act: Act, q: number): Act {
  const go = Math.max(0, q - 90);
  const blow = smooth(between(q, 60, 150)) * (1 - smooth(between(q, 1150, 1600)));
  const empty = smooth(between(q, 120, 1500));
  const rattle = blow * Math.sin(q / 19);
  const rest = smooth(between(q, 1450, 2150));
  const idles = smooth(between(q, 2300, 3000));
  const still = act.face;
  act.arm = act.arm.map((home, i) => {
    const up = smooth(between(q - i * 14, 10, 150));
    const [x, y] =
      toward(toward(DRINK, BLAST, up), act.arm, smooth(between(q - i * 40, 1450, 2150)))[i] ?? home;
    return [x + 0.028 * i * rattle, y];
  }) as unknown as Arm;
  act.inside = q < 70;
  act.gulps =
    blow > 0.1
      ? [
          [(go / 150) % 1.2, 0.16 * blow],
          [((go + 75) / 150) % 1.2, 0.16 * blow],
        ]
      : [];
  act.fat = 1 + 0.3 * blow;
  const fill = unit(1 - empty + 0.03 * rattle * (1 - empty));
  act.tub = {
    hop:
      0.62 * bow(between(q, 90, 560)) + 0.24 * bow(between(q, 560, 860)) + 0.07 * bow(between(q, 860, 1030)),
    lean: 0.035 * Math.sin(q / 95) * (1 - between(q, 200, 1200)),
    wide: 1 + 0.05 * bow(between(q, 0, 90)),
  };
  act.level = 0.74 * smooth(between(q, 500, 2100));
  act.wave = 0.03 + 0.1 * between(q, 400, 700) * (1 - smooth(between(q, 1500, 3000)));
  act.foam = 0.62 * smooth(between(q, 1500, 2400));
  act.lather = q > 1500 ? q - 1500 : null;
  const plop = bow(between(q, 1760, 2060));
  const joy = hold(q, 2350, END_MS - 100, 100, 100);
  act.face = {
    ...still,
    fill,
    x: still.x * idles + 0.05 * rattle,
    y: mix(-0.4 * (1 - empty), still.y, idles) + 0.3 * bow(between(q, 0, 110)) + 0.16 * plop,
    turn: still.turn * idles + 0.03 * rattle,
    tall: 1 - 0.12 * bow(between(q, 0, 110)) - 0.07 * plop + 0.04 * blow,
    ears: [
      mix(-0.3 * blow + 0.09 * rattle, still.ears[0], idles) + 0.3 * joy * Math.sin(q / 60) * 0.6,
      mix(0.3 * blow - 0.09 * rattle, still.ears[1], idles) - 0.3 * joy * Math.sin(q / 60) * 0.6,
    ],
    look: q < 1500 ? [0, 0] : [mix(0, still.look[0], idles), mix(-1, still.look[1], idles)],
    wide: 1 + 0.12 * hold(q, 1300, 2200, 200, 300),
    lids: q < 1150 ? 'shut' : joy > 0.5 ? 'glad' : q < 1300 ? 'half' : q < 2900 ? 'open' : still.lids,
    brow: [mix(0.9, still.brow[0], rest), 0.5 * blow],
    mouth: q < 1150 ? 'none' : q < 2050 ? 'round' : 'wide',
  };
  // Up on the water, out of the picture, and down again under its umbrella.
  const rise = between(q, 100, 520);
  const fall = between(q, 1250, 2480);
  const settled = between(q, 2480, 2700);
  act.duck = {
    ...act.duck,
    at: null,
    up: fall >= 1 ? 0.12 * bow(settled) : fall > 0 ? 5.2 * (1 - smooth(fall)) : 5.2 * smooth(rise),
    turn: fall >= 1 ? act.duck.turn * idles : fall > 0 ? 0.3 * Math.sin(fall * 13) * (1 - fall) : rise * 0.9,
    size: [1 + 0.1 * bow(settled), 1 - 0.14 * bow(settled)],
    kind: q < 1700 ? 'duckWorried' : 'duckGlad',
    umbrella: 1 - smooth(between(q, 2480, 2660)),
  };
  act.shake = 0;
  return act;
}

function acting(f: ShowFrame, over: boolean): Act {
  const { t, left, past } = f;
  const level =
    left === null
      ? 0.6
      : mix(0.1, 1, smooth(unit((1 - f.share) * 1.02)) * 0.4 + 0.6 * unit((1 - f.share) * 1.02));
  const full = left === null || past !== null ? 0 : smooth(between(left, 64_000, 58_000));
  const act = idle(f, mix(level, 1, full));
  act.foam = full * mix(0.45, 1, left === null ? 0 : between(left, 58_000, 12_000));
  act.wave += 0.03 * full;
  if (past !== null) return finale(act, Math.min(past, END_MS));
  const n = lastSecond(f);
  if (n !== null) return drinking(act, f, n);
  // Standing, for a computer that asks for less movement: he sits there, and that is all.
  if (t === 0) return act;
  if (left !== null && left <= 60_000) {
    const gone = 60_000 - left;
    const slot = Math.min(4, Math.floor(gone / 10_000));
    const c = gone - slot * 10_000;
    const gag = LAST_MINUTE[slot] ?? 'none';
    // The sneeze leaves him a beard; the shower takes it off again.
    act.beard = land(between(gone, 13_000, 13_400)) * (1 - smooth(between(gone, 32_600, 33_800)));
    return gag === 'surf' ? surf(act, c, t, slot === 4 ? 2 : 1) : joke(act, gag, c, f, over);
  }
  const c = t % CYCLE;
  // None is begun that the last minute would cut short.
  if (left !== null && left + c < 60_000 + CYCLE) return act;
  return joke(act, ROUND[Math.floor(t / CYCLE) % ROUND.length] ?? 'none', c, f, over);
}

/** Where his time stands. */
export const elephantTime = (f: ShowFrame): Box => layout(f).numbers;
/** Where he is and where the numbers stand: side by side, or, on a tall screen, the numbers `over` him. */
function layout(f: ShowFrame): {
  x: number;
  floor: number;
  u: number;
  numbers: Box;
  great: Box;
  over: boolean;
} {
  const { w, h, numbers: box } = f;
  const under = labelled(f);
  const high = under ? 0.68 : 0.9;
  const hours = f.text.split(':').length > 2;
  // The hour gone, the numbers grow at once with their change, and he after them.
  const gone = f.left === null ? 1 : 1 - smooth(between(f.left, 3_598_100, 3_599_000));
  const own = hours ? SMALL : mix(SMALL, 1, f.left !== null && f.left > 3_600_000 ? 1 : gone);
  if (w / h > 1.12) {
    const most = Math.min((w * mix(0.445, 0.405, unit((w / h - 1.3) / 0.35))) / 8, (h * high) / 9);
    const u = most * own;
    const x = w * 0.018 + 3.95 * u;
    const from = w * 0.018 + 9.1 * most * (hours ? SMALL : 1);
    const middle = box.y + box.h / 2;
    const tall = under ? Math.min(h * 0.62, h * 0.93 - box.y) : Math.min(h * 0.62, box.h * 1.4);
    return {
      x,
      floor: h * mix(0.86, 0.955, (own - SMALL) / (1 - SMALL)),
      u,
      numbers: { x: from, y: box.y, w: w * 0.965 - from, h: box.h },
      great: {
        x: from,
        // Never into the label.
        y: Math.max(under ? box.y : 0, Math.min(middle - tall / 2, h * 0.93 - tall)),
        w: w * 0.975 - from,
        h: tall,
      },
      over: false,
    };
  }
  // Under a label he gives the numbers room.
  const u = Math.min((w * 0.95) / 9, (h * (under ? 0.33 : 0.5)) / 9);
  const floor = h * 0.965;
  const top = floor - 9.1 * u;
  const y = under ? box.y : Math.max(box.y - h * 0.04, h * 0.14);
  const numbers = { x: box.x, y, w: box.w, h: top - y };
  // The last ten make room for the duck's umbrella.
  return {
    x: w / 2 - 0.5 * u,
    floor,
    u,
    numbers,
    great: { ...numbers, y: under ? box.y : h * 0.07, h: floor - 10.4 * u - (under ? box.y : h * 0.07) },
    over: true,
  };
}

/** Bubbles on their way up behind everything, or before him when `near`. */
function bubbles(ctx: CanvasRenderingContext2D, f: ShowFrame, many: number, near: boolean): void {
  const u = Math.min(f.w, f.h * 1.4) / 1500;
  for (let i = 0; i < many; i++) {
    const n = i + (near ? 40 : 0);
    const lasts = mix(9000, 17_000, chance(n, 21));
    const p = (f.t / lasts + chance(n, 22)) % 1;
    const ends = mix(0.55, 0.96, chance(n, 23));
    const r = u * mix(near ? 14 : 18, near ? 34 : 62, chance(n, 24) ** 1.5);
    const x = f.w * mix(0.03, near ? 0.42 : 0.97, chance(n, 25)) + 26 * u * Math.sin(p * 14 + n);
    const y = f.h * mix(1.02, -0.05, p);
    const seen = smooth(unit(p / 0.12)) * (near ? 0.85 : 0.42);
    float(ctx, x, y, r, f.t + n * 900, seen, (p - ends) * (lasts / 260));
  }
}

function digits(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  at: Box,
  great: Box,
  over: boolean,
  n: number | null,
  act: Act,
): void {
  const faces = metalFor(f, PEARL);
  const rim = metalFor({ ...f, warn: null }, RICH_GOLD);
  const make = (cell: Cell) => struck(f, cell, faces, rim);
  if (n !== null) {
    const p = Number.isFinite(f.since) ? f.since : 900;
    const [cell] = [cells({ ...f, text: String(n), was: '' }, great)];
    const size = p < 260 ? mix(1.32, 1, land(p / 260)) : 1 + 0.03 * bow(between(p, 380, 760));
    // Each gulp pulls at it.
    const drop =
      -0.03 * great.h * bow(between(p, 380, 760)) +
      (labelled(f) ? 0.5 * Math.max(0, size - 0.94) * great.h : 0);
    const pull = -0.035 * great.h * bow(between(p, 40, 420));
    glow(
      ctx,
      '#4c86ff',
      great.x + great.w / 2,
      great.y + great.h / 2,
      great.h * 0.95,
      0.2 + 0.16 * (1 - between(p, 0, 600)),
    );
    ctx.globalAlpha = smooth(between(p, 0, 90));
    // Two digits grow about one middle, as one.
    const middle = great.x + great.w / 2;
    for (const one of cell)
      lay(
        ctx,
        make(one),
        { ...one, x: middle + pull + (one.x + one.w / 2 - middle) * size - one.w / 2, y: one.y + drop },
        size,
      );
    ctx.globalAlpha = 1;
    return;
  }
  const all = cells(f, at);
  const first = all[0];
  if (first) glow(ctx, '#4c86ff', at.x + at.w / 2, first.y + first.h / 2, at.w * 0.62, 0.13);
  const rubbed = over ? all.length - 1 : 0;
  for (const [i, still] of all.entries()) {
    const [px, py] = act.push(i);
    const [dx, dy] = i === rubbed ? [px + act.rub[0], py + act.rub[1]] : [px, py];
    const cell = { ...still, x: still.x + dx * still.h, y: still.y + dy * still.h };
    const p = cell.changed && f.past === null ? unit(f.since / 300) : 1;
    ctx.globalAlpha = smooth(unit(p * 3));
    if (p < 1) {
      lay(ctx, make(cell), { ...cell, y: cell.y - cell.h * 0.16 * (1 - land(p)) }, mix(0.84, 1, land(p)));
      if (cell.was !== '' && p < 0.32) {
        ctx.globalAlpha = 1 - p / 0.32;
        lay(ctx, make({ ...cell, ch: cell.was }), { ...cell, y: cell.y + cell.h * 0.3 * p }, mix(1, 0.86, p));
      }
    } else lay(ctx, make(cell), cell);
  }
  ctx.globalAlpha = 1;
  const dirty = all[rubbed];
  if (dirty && act.scrubs > 0) {
    // Foam where he scrubs: the near edge of it.
    const k = dirty.h / 5;
    const edge = EDGES[dirty.ch] ?? [0.1, 0.1, 0.1];
    for (const [i, r] of [0.95, 0.8, 1.05].entries()) {
      const [x, y] = over ? [0.2 + 0.3 * i, 0.97] : [edge[i] ?? 0, 0.2 + 0.31 * i];
      const grown = smooth(unit(act.scrubs * 2.2 - i * 0.3)) * r * k;
      const made = i % 2 === 0 ? ART.foamA : ART.foamB;
      const high = (grown * made.height) / made.width;
      ctx.drawImage(made, dirty.x + x * dirty.w - grown / 2, dirty.y + y * dirty.h - high / 2, grown, high);
    }
  }
}
/** How far in each digit begins on its left side: a fifth, half and four fifths of the way down it. */
const EDGES: Readonly<Record<string, readonly number[]>> = {
  0: [0.12, 0.06, 0.12],
  1: [0.22, 0.42, 0.42],
  2: [0.14, 0.58, 0.18],
  3: [0.14, 0.36, 0.1],
  4: [0.4, 0.18, 0.52],
  5: [0.16, 0.16, 0.1],
  6: [0.18, 0.06, 0.12],
  7: [0.1, 0.52, 0.34],
  8: [0.13, 0.2, 0.08],
  9: [0.08, 0.14, 0.34],
};

export const elephant: DrawShow = (ctx, f) => {
  const { w, h, t, past } = f;
  const { x, floor, u, numbers, great, over } = layout(f);
  const act = acting(f, over);
  const n = lastSecond(f);
  const q = past === null ? null : Math.min(past, END_MS);
  if (u < 60) ctx.imageSmoothingQuality = 'high';
  // With a message at zero he makes room: smaller, in his corner.
  const away = f.message && q !== null ? smooth(between(q, 900, 1900)) : 0;
  // Room over his head for the duck and its umbrella; he fills it as he fills himself.
  const back =
    f.left === null
      ? 0
      : q === null
        ? smooth(between(f.left, 11_500, 10_000))
        : 1 - smooth(between(q, 1500, 2600));
  const size = u * (1 - 0.09 * back + 0.05 * act.face.fill) * mix(1, over ? 0.76 : 0.4, away);
  const at = over ? x : mix(x, w * 0.03 + 4 * size, away);
  // Behind a message the room steps back too.
  ctx.globalAlpha = 1 - 0.8 * away;
  room(ctx, x, floor, u);
  ctx.globalAlpha = 1;
  ctx.drawImage(shade(), at - 4.4 * size, floor - 0.62 * size, 8.8 * size, 1.3 * size);
  bubbles(ctx, f, 13, false);
  // At zero the water comes down behind them (below): what stands stays clear.
  if (f.text !== '' && q === null) digits(ctx, f, numbers, great, over, n, act);

  ctx.save();
  ctx.translate(at, floor);
  ctx.scale(size, size);
  const { tub: how } = act;
  // He hangs out over the side; to drink it, a little less.
  const out = (1 - 0.15 * back) * (over ? 0.6 : 1);
  const head = {
    ...act.face,
    x: act.face.x + OUT.x * out,
    y: act.face.y + OUT.y * out,
    turn: act.face.turn + OUT.turn * out,
  };
  // The tub stands or jumps, and he with it, a little after.
  const whole = () => {
    ctx.translate(act.shake, -how.hop);
    ctx.rotate(how.lean);
  };
  ctx.save();
  whole();
  part(ctx, 'tail', 0, 0, head.lids === 'glad' ? 0.26 * Math.sin(t / 62) : 0.08 * Math.sin(t / 430));
  // White and blue whatever colour is chosen: in orange or yellow it would be a golden seat.
  part(ctx, 'tubBack', 0, 0, 0, how.wide, 1);
  brim(ctx, act.level, act.wave, t);
  torso(ctx, out, 0.012 * Math.sin(t / 900));
  face(ctx, head);
  if (act.beard > 0) {
    // Out of the sneeze, foam on his chin.
    const { foamBeard } = PLACES;
    const chin = onHead(head, MARKS.chin[0], MARKS.chin[1]);
    ctx.save();
    ctx.translate(chin[0], chin[1]);
    ctx.rotate(head.turn);
    ctx.scale(act.beard, act.beard * (1 + 0.03 * Math.sin(t / 300)));
    ctx.drawImage(
      ART.foamBeard,
      foamBeard.x - foamBeard.px,
      foamBeard.y - foamBeard.py,
      foamBeard.w,
      foamBeard.h,
    );
    ctx.restore();
  }
  const root = onHead(head, MARKS.trunk[0], MARKS.trunk[1]);
  const [c, s] = [Math.cos(head.turn), Math.sin(head.turn)];
  const points = act.arm.map(([px, py]): Point => [root[0] + px * c - py * s, root[1] + px * s + py * c]);
  const { brush } = PLACES;
  const reachOut = () => {
    if (act.brush > 0) {
      // In the curl of its end: drawn first, his skin over its handle.
      const [bx, by] = points[4] ?? root;
      const [cx, cy] = points[3] ?? root;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(Math.atan2(by - cy, bx - cx) - Math.PI / 2 - 0.5);
      ctx.drawImage(ART.brush, brush.x - brush.px, brush.y - brush.py, brush.w, brush.h);
      ctx.restore();
    }
    return trunk(ctx, points, act.gulps, act.fat);
  };
  let tip = act.inside ? reachOut() : null;
  inWindow(ctx, act.level, t, act.wave, head.mouth === 'wide');
  part(ctx, 'tubFront', 0, 0, 0, how.wide, 1);
  const ride = act.duck.at !== null && act.duck.at[1] !== 0 && !act.inside && act.wave > 0.06;
  // The foam on the floor climbs, in front of the tub's feet.
  if (act.foam > 0.4) {
    const { foamBank } = PLACES;
    const up = smooth(between(act.foam, 0.4, 1));
    const tall = mix(0.45, 1.15, up);
    ctx.globalAlpha = unit(up * 14);
    ctx.drawImage(
      ART.foamBank,
      foamBank.x - foamBank.px,
      0.1 + (foamBank.y - foamBank.py) * tall,
      foamBank.w,
      foamBank.h * tall,
    );
    ctx.globalAlpha = 1;
  }
  suds(ctx, Math.max(0.5, act.foam), t);
  // Both his paws on the side he hangs out of.
  part(ctx, 'pawL', 1.6 * out, 0.03 + 0.02 * Math.sin(t / 700), 0.02 * Math.sin(t / 650));
  part(
    ctx,
    'pawR',
    0.85 * out,
    -0.05 * out + 0.02 * Math.sin(t / 700 + 1),
    act.brush > 0 ? 0.12 : 0.02 * Math.sin(t / 650 + 2),
  );
  tip ??= reachOut();
  const crown = onHead(head, MARKS.crown[0], MARKS.crown[1]);
  const top: Point = [crown[0], crown[1] - 0.05];
  if (act.lather !== null) {
    // A dollop of foam out of the air: it flops over to one side.
    const p = between(act.lather, 0, 280);
    const flat = bow(between(act.lather, 270, 620));
    const { foamQuiff: lick } = PLACES;
    ctx.save();
    ctx.translate(top[0] - 0.5, top[1] + 0.42 - 4 * (1 - p * p));
    ctx.rotate(head.turn);
    ctx.scale(-(1 + 0.2 * flat), 1 - 0.25 * flat);
    ctx.drawImage(ART.foamQuiff, lick.x - lick.px, lick.y - lick.py, lick.w, lick.h);
    ctx.restore();
  }
  const first = act.duck.perch > 0 ? cells(f, numbers)[0] : undefined;
  const perch: Point = first
    ? [(first.x + first.w * 0.56 - at) / size, (first.y + act.push(0)[1] * first.h - floor) / size]
    : [0, 0];
  const seat: Point = [
    top[0] + (act.lather === null ? 0 : 0.35 * between(act.lather, 200, 300)),
    top[1] + 0.14,
  ];
  duckling(ctx, act.duck, seat, tip, perch, head.turn, ride, t);
  const [ends, comes] = act.shower;
  if (comes > ends) jet(ctx, [tip.x, tip.y], [crown[0] - 0.8, crown[1] + 0.35], 1.1, ends, comes, t);
  if (n !== null && Number.isFinite(f.since)) aside(ctx, n, f.since / 1000, head, t);
  if (act.sneezed !== null) sneezed(ctx, act.sneezed, [tip.x, tip.y], t);
  ctx.restore();
  if (q !== null && q > 90)
    fountain(
      ctx,
      [tip.x, tip.y - how.hop],
      0.12,
      q - 90,
      [-at / size, -floor / size, (w - at) / size, (h - floor) / size],
      t,
    );
  if (q === null && act.wave > 0.075 && n === null) {
    // It goes over the edge, on the side the waves go to.
    for (const side of [-1, 1]) splash(ctx, side * 3.3, MARKS.rimFront[1] - 0.1, t + side * 300, 0.55, 5);
  }
  ctx.restore();

  bubbles(ctx, f, 5, true);
  if (q !== null) {
    curtain(ctx, w, h, q - 330, f.message ? 0.55 : 0.95);
    onGlass(ctx, w, h, q - 330, f.message || f.text !== '');
    if (f.text !== '') digits(ctx, f, numbers, great, over, n, act);
    if (f.message) quiet(ctx, f, 0.9 * smooth(between(q, 150, 700)));
  }
  quietLabel(ctx, f, 0.75);
};

/** Foam along the rim, more of it as the tub fills. */
function suds(ctx: CanvasRenderingContext2D, much: number, t: number): void {
  if (much <= 0) return;
  const far = MARKS.rimEnd[0];
  for (let i = 0; i < 9; i++) {
    const grown = smooth(unit(much * 1.7 - 0.7 * chance(i, 31)));
    if (grown <= 0.02) continue;
    const q = (i - 4) / 4.35;
    const y = mix(MARKS.rimEnd[1], MARKS.rimFront[1], Math.sqrt(1 - q * q));
    const { foamA, foamB } = PLACES;
    const [at, made] = i % 2 === 0 ? [foamA, ART.foamA] : [foamB, ART.foamB];
    const k = grown * mix(0.62, 0.95, chance(i, 32)) * (1 + 0.025 * Math.sin(t / 500 + i));
    ctx.drawImage(made, q * far + (at.x - at.px) * k, y + 0.16 + (at.y - at.py) * k, at.w * k, at.h * k);
  }
}

function duckling(
  ctx: CanvasRenderingContext2D,
  duck: Duck,
  seat: Point,
  tip: { x: number; y: number },
  perch: Point,
  lean: number,
  ride: boolean,
  t: number,
): void {
  const held = duck.at;
  let [x, y] = seat;
  let turn = lean + duck.turn;
  if (held !== null) {
    const [p, along] = held;
    const to: Point = ride ? [along, MARKS.rimFront[1] - 0.12] : [tip.x + along * 0.4, tip.y + 0.05];
    [x, y] = [mix(x, to[0], p), mix(y, to[1], p)];
    turn = lean * (1 - p) + duck.turn;
  }
  [x, y] = [mix(x, perch[0], duck.perch), mix(y, perch[1], duck.perch) - duck.up];
  const { duckCalm: like, umbrella } = PLACES;
  ctx.save();
  ctx.translate(x, y);
  // It turns over about its middle, not its foot.
  ctx.translate(0, -0.6);
  ctx.rotate(turn);
  ctx.translate(0, 0.6);
  if (duck.umbrella > 0) {
    const k = 1.15 * duck.umbrella;
    ctx.save();
    ctx.translate(0.5, -0.55);
    ctx.rotate(0.12 + 0.05 * Math.sin(t / 150));
    ctx.scale(k * mix(0.25, 1, unit(duck.umbrella)), k);
    ctx.drawImage(ART.umbrella, umbrella.x - umbrella.px, umbrella.y - umbrella.py, umbrella.w, umbrella.h);
    ctx.restore();
  }
  ctx.scale(duck.size[0], duck.size[1]);
  const own = PLACES[duck.kind];
  ctx.drawImage(ART[duck.kind], own.x - like.px, own.y - like.py, own.w, own.h);
  ctx.restore();
}

const rivet = (): HTMLCanvasElement =>
  picture('elephant rivet', 48, 48, (c) => {
    const g = c.createRadialGradient(18, 15, 2, 24, 24, 23);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, '#c3d2ea');
    g.addColorStop(1, '#3f5078');
    c.fillStyle = g;
    c.beginPath();
    c.arc(24, 24, 23, 0, 2 * Math.PI);
    c.fill();
  });
/** What happens beside him in the last ten: at seven bubbles come out of his ears, at four the tub loses its rivets. */
function aside(ctx: CanvasRenderingContext2D, n: number, p: number, head: Face, t: number): void {
  if (n === 7)
    for (const side of [-1, 1]) {
      const q = between(p, side < 0 ? 0.36 : 0.44, 1);
      const [x, y] = onHead(head, side * 3.7, MARKS.eyeL[1] - 0.2);
      if (q > 0)
        float(ctx, x + side * 0.55 * q, y - 1.5 * q * q, 0.5 * land(unit(q * 2)), t, 1, (q - 0.86) / 0.14);
    }
  if (n === 4)
    for (let i = 0; i < 6; i++) {
      const age = p - 0.38 - 0.05 * (i % 3);
      if (age <= 0) continue;
      const side = i < 3 ? -1 : 1;
      const x = side * (2.6 + mix(3, 6.5, chance(i, 41)) * age);
      const y = -1.3 - 0.55 * (i % 3) - mix(4, 7, chance(i, 42)) * age + 15 * age * age;
      ctx.drawImage(rivet(), x - 0.12, y - 0.12, 0.24, 0.24);
    }
}

/** The bubble he sneezed, `c` ms after: it grows at his trunk's end, comes free, trembles away upwards and is gone. */
function sneezed(ctx: CanvasRenderingContext2D, c: number, [x, y]: Point, t: number): void {
  const r = 0.95 * land(between(c, 0, 620)) * mix(0.3, 1, between(c, 0, 620));
  const go = Math.max(0, c - 620) / 1000;
  const burst = (c - 4700) / 260;
  if (r > 0 && burst < 1)
    float(
      ctx,
      x + 0.75 * r + 0.32 * go + 0.12 * Math.sin(go * 3),
      y - 0.6 * r - 0.42 * go ** 1.25,
      r * (1 + 0.05 * Math.sin(t / 120) * Math.exp(-go)),
      t,
      1,
      burst,
    );
  // What came with it.
  for (let i = 0; i < 12; i++) {
    const age = (c - 40 * chance(i, 35)) / 1000;
    if (age <= 0 || age > 0.7) continue;
    drip(
      ctx,
      x + mix(1.4, 4.4, chance(i, 36)) * age,
      y - mix(0.4, 2.6, chance(i, 37)) * age + 5 * age * age,
      0.075,
    );
  }
  if (c > 640 && c < 900) {
    ctx.globalAlpha = bow(between(c, 640, 900));
    ctx.drawImage(sparkle(), x + 0.2, y - 1.5, 1, 1);
    ctx.globalAlpha = 1;
  }
}
