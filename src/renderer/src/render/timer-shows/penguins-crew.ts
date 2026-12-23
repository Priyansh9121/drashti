import type { ShowFrame } from './frame';
import { between, type Cell, chance, mix, smooth, unit } from './kit';
import { type Bird, type Ctx, drawPart, shutFor, type Wear } from './penguins-bird';
import { type Place, slideAt } from './penguins-snow';

/*
 * The ten penguins of the slide (alpha.31): who they are, when each goes, where each stands, and what all of their acts
 * are made of. Everything is worked out from `c`, the seconds that are left (below nought after zero), in the hill's own
 * pixels (1920 x 1080).
 */

/** Who they are, in the order they go. */
export const CLIMBER = 0;
export const RINGED = 2;
export const SKIER = 3;
export const SLEEPER = 4;
export const PARASOL = 5;
export const LARGE = 6;
export const SHY = 7;
export const BUILDER = 8;
export const CHICK = 9;
export const WEARS: readonly (readonly Wear[])[] = [
  ['bow'],
  ['scarf'],
  ['ring'],
  [],
  ['cap'],
  [],
  [],
  [],
  [],
  ['hat'],
];
/** How large each is, and how wide. */
export const SIZE = [1, 1.08, 1, 1.03, 0.98, 0.96, 1.16, 0.94, 1, 0.72];
export const WIDE = [1, 1, 1, 0.95, 1, 0.96, 1.22, 0.95, 1.02, 1];
/** Pixels of a unit, in the queue. */
export const TALL = 192;

/** The seconds left as each goes in, and so as it sets out. */
export const wetAt = (i: number): number => 9 - i;
export const RUN = 2.55;
export const PUSH = 0.42;
export const FLY = 0.95;
export const goAt = (i: number): number => wetAt(i) + RUN;

/** From here on nobody goes back to the end any more. */
export const CALM = 14;

export const EDGE = 640;
export const GROUND = 452;
export const slotX = (k: number): number => 584 - 72 * k;
export const LIP = { x: 1416, y: 742 };
export const POOL = 968;
export const landsAt = (i: number): number => 1672 + 60 * (chance(i, 61) - 0.5);
/** Their places in the pool, one beside the other all along its front. */
export const rowX = (i: number): number => 112 + 188 * i;
export const ROW = 1048;
/** At the end they are nearer the shore: nothing laid along the foot of the picture hides them. */
export const REST = 984;
/** A slow wave that runs along the row, and lifts one after the other. */
export const swell = (t: number, i: number): number => 11 * Math.sin(t / 560 - i * 0.75);

/** What is drawn at which depth. */
export type Depth = 'back' | 'queue' | 'time' | 'slide' | 'air' | 'pool' | 'front';
export interface Actor {
  depth: Depth;
  bird: Bird;
  /** It stands in water up to here. */
  wet?: number;
  /** Drawn with it, before it and after it. */
  behind?: (ctx: Ctx) => void;
  before?: (ctx: Ctx) => void;
}

export interface Scene {
  f: ShowFrame;
  p: Place;
  c: number;
  t: number;
  /** The time's characters as they stand now. */
  time: readonly Cell[];
}
export type Put = Omit<Bird, 'x' | 'y' | 'size'> & { size?: number };
/** A bird at a place of the hill. */
export function at({ p, t }: Scene, i: number, x: number, y: number, how: Put): Bird {
  return {
    wears: WEARS[i] ?? [],
    chick: i === CHICK,
    lids: shutFor(t, i),
    ...how,
    wide: (WIDE[i] ?? 1) * (how.wide ?? 1),
    x: p.x(x),
    y: p.y(y),
    size: (how.size ?? 1) * TALL * (SIZE[i] ?? 1) * p.k,
    t,
  };
}
/** Walking as penguins do: from side to side. `step` counts its steps. */
export const waddle = (step: number, how = 1): Pick<Bird, 'turn' | 'feet'> => {
  const s = Math.sin(step * Math.PI);
  return { turn: 0.13 * s * how, feet: [0.055 * Math.max(0, s) * how, 0.055 * Math.max(0, -s) * how] };
};
export const hop = (p: number): number => (p <= 0 || p >= 1 ? 0 : 4 * p * (1 - p));
/** Breathing, a little out of step with each other. */
export const breath = (t: number, i: number): number => 0.012 * Math.sin(t / 520 + i * 1.9);

/** Where someone at `x`, `y` looks to see `tx`, `ty`. */
export const towards = (x: number, y: number, tx: number, ty: number): [number, number] => {
  const [dx, dy] = [tx - x, y - ty];
  const d = Math.hypot(dx, dy, 260);
  return [(dx / d) * 0.9, (dy / d) * 0.75];
};

/** The one everybody watches now, if there is one: on the slide or in the air. */
export function star(c: number): { x: number; y: number } | null {
  for (let i = 0; i < CHICK; i++) {
    const a = goAt(i) - c;
    if (a < PUSH + 0.5 || a > RUN + 0.1) continue;
    return whereRuns(i, a);
  }
  return null;
}
export const slid = (a: number): number => {
  const p = between(a, PUSH, RUN - FLY);
  return 0.34 * p + 0.66 * p ** 2.1;
};
export function whereRuns(i: number, a: number): { x: number; y: number } {
  if (a < RUN - FLY) return slideAt(slid(a));
  const q = (a - (RUN - FLY)) / FLY;
  // Up out of the lip and down into the pool, as a stone flies.
  const g = 5143;
  const s = Math.min(q, 1) * FLY;
  return { x: mix(LIP.x, landsAt(i), unit(q)), y: LIP.y - 2222 * s + (g * s * s) / 2 + 12 * q };
}

export const asleep = (t: number): Put => ({
  lids: 0.97,
  look: [0, -0.3],
  bubble: 0.06 + 0.055 * Math.sin(t / 700),
});

/** One who lies on the slide: turned as the slide goes there. */
export const along = ({ dx, dy }: { dx: number; dy: number }): Pick<Bird, 'flip' | 'turn' | 'wide'> => {
  const flat = Math.max(0.35, Math.abs(dx));
  return {
    flip: dx < 0,
    turn: Math.atan2(dy, flat) * (dx < 0 ? -1 : 1),
    wide: mix(0.72, 1, unit(Math.abs(dx) * 1.3)),
  };
};
/** What some hold: a parasol, skis; `a` seconds after it set out, and how far it is on the slide or in the air. */
export function holding(
  s: Scene,
  i: number,
  b: Bird,
  a = 0,
  q = 0,
  flying = false,
): Pick<Actor, 'behind' | 'before'> {
  const { p } = s;
  const held = (ctx: Ctx, turn: number, draw: () => void): void => {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate((b.turn ?? 0) + turn);
    draw();
    ctx.restore();
  };
  if (i === PARASOL)
    return {
      behind: (ctx) => {
        held(ctx, 0, () => {
          drawPart(ctx, 'parasol', 0.3 * b.size, -0.52 * b.size, b.size * 0.95, 0.16);
        });
      },
    };
  if (i === SKIER)
    return {
      behind: (ctx) => {
        for (const k of [1, 0]) {
          const cross = flying ? (k ? 0.5 : -0.5) * Math.sin(Math.min(1, q * 1.6) * 2) : 0;
          held(ctx, cross, () => {
            // In the queue it has them on its back; and then under its feet.
            if (a <= 0)
              drawPart(ctx, 'ski', (-0.3 - 0.07 * k) * b.size, -0.62 * b.size, b.size, -1.42 - 0.08 * k);
            else {
              if ((b.yaw ?? 0) < 0) ctx.scale(-1, 1);
              drawPart(ctx, 'ski', (k ? 0.1 : -0.04) * b.size, (k ? -0.02 : 0.03) * b.size, b.size * 1.05);
            }
          });
        }
      },
    };
  if (i === BUILDER && !flying && a > PUSH)
    return {
      // It rolls, and the snow rolls with it; at the lip the ball bursts.
      before: (ctx) => {
        const size = mix(70, 300, smooth(unit(q * 1.15))) * p.k;
        ctx.globalAlpha = unit(q * 6);
        ctx.save();
        ctx.translate(b.x, b.y - 0.36 * size);
        ctx.rotate(b.turn ?? 0);
        drawPart(ctx, 'snowball', 0, 0.5 * size, size);
        ctx.restore();
        ctx.globalAlpha = 1;
      },
    };
  return {};
}
