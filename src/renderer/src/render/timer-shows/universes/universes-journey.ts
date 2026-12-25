import { chance, smooth, unit } from '../kit';
import type { Place, Throw, View, World } from './universes-gl';

/*
 * The way through the worlds (alpha.31), worked out from the time alone: which world we are in, how far we have come in
 * it, and how the skin of light throws us into the next. Whole times are one journey: a slow glide through each world, a
 * throw about once a minute, and in the last ten seconds a throw with every second.
 */

/** How long a throw takes: on the way, in the last ten seconds, and to come to rest from the last. */
const THROW_MS = 1700;
const QUICK_MS = 800;
const LAST_MS = 1500;
/** Where in it the skin gives: what is before is pressed against it, what is after has gone through. */
const GIVES = 0.38;
const LAST_TEN = 10_000;
/** About how long we stay in a world. */
const STAY_MS = 60_000;

/** The worlds by how many there is time for: up through the clouds and away from the Earth first, whatever comes after. */
const WAYS: readonly (readonly World[])[] = [
  ['clouds'],
  ['clouds', 'land'],
  ['clouds', 'earth', 'land'],
  ['clouds', 'earth', 'land', 'drop'],
  ['clouds', 'earth', 'land', 'folded', 'drop'],
  ['clouds', 'earth', 'land', 'giant', 'folded', 'drop'],
  ['clouds', 'earth', 'tunnel', 'land', 'giant', 'folded', 'drop'],
];
/** After those: never the same one soon again. */
const ON: readonly World[] = ['tunnel', 'land', 'giant', 'folded', 'drop'];
/** The last ten seconds, the world of ten first; the ring of light comes at the end of the last tunnel. */
const LAST: readonly World[] = [
  'giant',
  'folded',
  'tunnel',
  'land',
  'drop',
  'earth',
  'giant',
  'folded',
  'land',
  'tunnel',
];
const worldOf = (leg: number, legs: number): World => {
  const way = WAYS[Math.min(legs, WAYS.length) - 1] ?? ON;
  const world = way[leg] ?? ON[(leg - way.length) % ON.length] ?? 'land';
  // The last ten seconds begin with another.
  return leg === legs - 1 && world === LAST[0] ? 'drop' : world;
};

const ease = (p: number): number => smooth(unit(p));
/** Which way throw `n` goes: each another than the last, and never the way back. */
const way = (n: number): [number, number] => {
  const a = 0.5 + n * 2.4;
  return [Math.cos(a), Math.sin(a) * 0.8];
};

/** How a world is flung: along the way we fly, to one side; and the next comes from another, past its place and back. */
function flung(p: number, n: number, strong: number): readonly [Throw['before'], Throw['after']] {
  const [x, y] = way(n);
  const after = unit((p - GIVES) / (1 - GIVES));
  // We fly against the skin, which holds us; then it gives, and the world we leave is thrown off behind us.
  const near = 0.17 * ease(p / GIVES);
  const off = -1.5 * unit((p - GIVES) / 0.42) ** 1.5;
  const along = (near + off) * strong;
  const a = 0.5 + n * 2.4 + 1.9;
  const left = Math.exp(-after * 5.2) * (1 - ease((after - 0.6) / 0.4));
  const comes = 1.5 * strong * left * Math.cos(after * 5.6);
  return [
    [x * along, y * along, 1 - 0.16 * ease(p / GIVES)],
    [Math.cos(a) * comes, Math.sin(a) * comes * 0.8, 1 + 0.55 * strong * left * Math.cos(after * 5)],
  ];
}

/** The skin of light at `p` (0 to 1) of throw `n`, which takes `ms`: pressed, stretched, then gone, both worlds flung. */
export function throwAt(p: number, n: number, aspect: number, ms: number): Throw {
  const after = unit((p - GIVES) / (1 - GIVES));
  const strong = ms > 1000 ? 1 : 0.72;
  const [before, next] = flung(p, n, strong);
  const [was, wasNext] = flung(p - 24 / ms, n, strong);
  return {
    // Held at its fullest for a breath before it gives.
    press:
      p < GIVES
        ? ease(p / (GIVES * 0.88)) ** 1.3
        : Math.exp(-after * 11) * Math.cos(after * 16) * (1 - after),
    // Wide enough at the end that no corner still shows what was before.
    open: after <= 0 ? 0 : (Math.hypot(aspect, 1) / 2 + 0.16) * 1.45 * unit(after / 0.66) ** 1.5,
    shine: unit((p - GIVES + 0.03) * 16) * (1 - ease((after - 0.5) / 0.3)),
    push: way(n),
    before,
    after: next,
    drag: [before[0] - was[0], before[1] - was[1], next[0] - wasNext[0], next[1] - wasNext[1]],
  };
}

/** How far we have come `t` ms after we were thrown into a world we stay `stay` ms in: quick at first, then a glide. */
function come(t: number, stay: number, pace: number): number {
  const s = Math.max(0, t) / 1000;
  const rush = 3.4 * (1 - Math.exp(-s * 1.7)) + 2.2 * unit(1 - (stay - t) / 1300) ** 3;
  return s * pace + rush;
}
/** We lean as we land in a world and come upright, and sway a little; at most a few turns of the wrist a second. */
const lean = (t: number, n: number, quick: boolean): number => {
  const s = Math.max(0, t) / 1000;
  const side = chance(n, 7) < 0.5 ? -1 : 1;
  return (
    side * (quick ? 0.26 : 0.4) * Math.exp(-s * 2.2) +
    0.05 * Math.sin(s * 0.21 + n * 2) * (1 - Math.exp(-s * 0.3))
  );
};

/** World `n` of a way, `t` ms after we were thrown into it; `quick`: for a second only. */
export const place = (world: World, n: number, t: number, stay: number, quick = false): Place => ({
  world,
  seed: chance(n, 3),
  go: come(t, stay, quick ? 2.4 : 1),
  at: quick ? 0.3 + 0.35 * chance(n, 5) + 0.1 * unit(t / 1000) : unit(t / stay),
  roll: world === 'earth' || world === 'rest' ? 0 : lean(t, n, quick),
});
/** A world seen as it is. */
export const SEEN = { glass: null, dim: 1, grain: 0, calm: 0, bright: 0 };
/** Great brightness is held back while we are thrown, and all through the last ten seconds. */
const held = (p: number): number => 0.7 * ease(p / GIVES) * (1 - ease((p - 0.6) / 0.4));
/** A hall's eyes are used to the dark: the light comes up in its first moments. */
const comesUp = (t: number): number => 0.62 + 0.38 * ease(t / 2600);

/** Which leg of the last ten seconds `left` is in: 0 with ten seconds left, 9 in the last one. */
const beat = (left: number): number => 9 - Math.min(9, Math.floor(left / 1000));

/** The still a timer stands on that does not move at all (reduced motion): out of the clouds, the stars above. */
export const STILL: View = {
  from: { world: 'clouds', seed: 0.31, go: 9, at: 0.72, roll: 0 },
  to: null,
  through: null,
  ...SEEN,
};
/** Rest: the edge of the Earth, `past` ms after zero. */
const resting = (past: number): Place => ({
  world: 'rest',
  seed: 0,
  go: 0,
  at: 1 - (1 - unit(past / 3000)) ** 3,
  roll: 0,
});

/** The view `left` ms before the end of a countdown of `total` ms; below zero, past it. */
export function journey(left: number, total: number, aspect: number): View {
  const grain = (Math.floor(Math.abs(left) / 42) % 97) / 97;
  const seen = { ...SEEN, grain, dim: comesUp(total - left) };
  if (left <= 0) {
    const p = GIVES - left / LAST_MS;
    const from = place(LAST[9] ?? 'tunnel', 109, 1000 - left, 1000, true);
    return p < 1
      ? {
          ...seen,
          from,
          to: resting(-left),
          through: throwAt(p, 110, aspect, LAST_MS),
          calm: 1 - ease((p - GIVES) / (1 - GIVES)),
        }
      : { ...seen, from: resting(-left), to: null, through: null };
  }
  const short = Math.min(LAST_TEN, total);
  if (left <= short) {
    seen.calm = 1;
    // A throw with every second: pressed before the number changes, through as it does.
    const n = beat(left);
    const since = (n + 1) * 1000 - (10_000 - left);
    const t = 1000 - since;
    const own = (k: number, ms: number) => place(LAST[k] ?? 'tunnel', 100 + k, ms, 1000, true);
    const next = GIVES - since / QUICK_MS;
    if (next > 0) {
      const to = n === 9 ? resting(0) : own(n + 1, 0);
      return { ...seen, from: own(n, t), to, through: throwAt(next, 101 + n, aspect, QUICK_MS) };
    }
    const p = GIVES + t / QUICK_MS;
    if (p < 1 && left > short - 1000 && total > LAST_TEN) {
      const [legs, stay] = legsOf(total);
      return {
        ...seen,
        from: place(worldOf(legs - 1, legs), legs - 1, stay + t, stay),
        to: own(n, t),
        through: throwAt(p, 100, aspect, QUICK_MS),
      };
    }
    if (p < 1 && n > 0 && left <= short - 1000)
      return {
        ...seen,
        from: own(n - 1, 1000 + t),
        to: own(n, t),
        through: throwAt(p, 100 + n, aspect, QUICK_MS),
      };
    return { ...seen, from: own(n, t), to: null, through: null };
  }
  const [legs, stay] = legsOf(total);
  return along(total - left, stay, legs, seen, aspect, true);
}
/** How many worlds there are before the last ten seconds, and how long we stay in each. */
function legsOf(total: number): [number, number] {
  const time = Math.max(1, total - LAST_TEN);
  const legs = Math.max(1, Math.round(time / STAY_MS));
  return [legs, time / legs];
}
/** The view `gone` ms into a way of `legs` worlds of `stay` ms each; `ends`: the last ten seconds come after it. */
function along(
  gone: number,
  stay: number,
  legs: number,
  seen: Pick<View, 'glass' | 'dim' | 'grain' | 'calm' | 'bright'>,
  aspect: number,
  ends: boolean,
): View {
  const n = Math.floor(gone / stay);
  const t = gone - n * stay;
  const own = (k: number, ms: number) => place(worldOf(k, legs), k, ms, stay);
  const last = ends && n === legs - 1;
  const ms = last ? QUICK_MS : THROW_MS;
  const next = GIVES - (stay - t) / ms;
  if (next > 0) {
    const to = last ? place(LAST[0] ?? 'giant', 100, 0, 1000, true) : own(n + 1, 0);
    return {
      ...seen,
      from: own(n, t),
      to,
      through: throwAt(next, last ? 100 : n + 1, aspect, ms),
      calm: last ? ease(next / GIVES) : held(next),
    };
  }
  const p = GIVES + t / THROW_MS;
  if (n > 0 && p < 1)
    return {
      ...seen,
      from: own(n - 1, stay + t),
      to: own(n, t),
      through: throwAt(p, n, aspect, THROW_MS),
      calm: held(p),
    };
  return { ...seen, from: own(n, t), to: null, through: null };
}
/** A clock or a count up has no end: a world a minute, for as long as it is up. */
export const forever = (t: number, aspect: number): View =>
  along(
    t,
    STAY_MS,
    WAYS.length,
    { ...SEEN, dim: comesUp(t), grain: (Math.floor(t / 42) % 97) / 97 },
    aspect,
    false,
  );

/** The world shown where only stills can be, and how far into it: the same worlds, without the throws. */
export const mostly = (view: View): Place =>
  view.to && (view.through?.open ?? 0) > 0.5 ? view.to : view.from;
