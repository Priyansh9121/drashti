import { between, chance, mix, settle, smooth, unit } from '../kit';
import { type Bird, type Ctx, shutFor } from './penguins-bird';
import {
  type Actor,
  along,
  asleep,
  at,
  BUILDER,
  CALM,
  CHICK,
  CLIMBER,
  type Depth,
  EDGE,
  FLY,
  goAt,
  GROUND,
  holding,
  hop,
  landsAt,
  LARGE,
  PARASOL,
  POOL,
  PUSH,
  type Put,
  REST,
  RINGED,
  ROW,
  rowX,
  RUN,
  type Scene,
  SHY,
  SIZE,
  SKIER,
  SLEEPER,
  slid,
  slotX,
  star,
  swell,
  towards,
  waddle,
  WEARS,
  wetAt,
  whereRuns,
} from './penguins-crew';
import { type Place, rings, slideAt, splash } from './penguins-snow';

/*
 * The penguins' last ten seconds and their zero (alpha.31): one slides each second, each in its own way; then the
 * smallest gives a tiny hop.
 */

// ---- the last ten seconds -------------------------------------------------------------------------

const facing = (dx: number, dy: number): number =>
  (Math.atan2(dx, Math.max(0, dy) * 1.5 + 0.35) * 180) / Math.PI;

/** Those who still wait on the hill, more and more eager. */
export function waiting(s: Scene): Actor[] {
  const { c, t } = s;
  if (c >= CALM) return [];
  const all: Actor[] = [];
  const watch = star(c);
  for (let i = 1; i <= BUILDER; i++) {
    const go = goAt(i);
    if (c <= go) continue;
    let k = i - 1;
    for (let j = 1; j < i; j++)
      k -= smooth(between(-c, -goAt(j) + 0.3 + 0.05 * (i - j), -goAt(j) + 0.75 + 0.05 * (i - j)));
    if (i === BUILDER) k += 5 * (1 - smooth(between(-c, -13.6, -11.2)));
    // At first a push runs through them, from the last to the first.
    const push = between(-c, -12.5 + 0.09 * (8 - i), -12.2 + 0.09 * (8 - i));
    const shove = hop(push);
    const moving = Math.abs((k % 1) - 0.5) < 0.47;
    const glee = i === SHY || i === SLEEPER ? 0 : smooth(between(-c, -9.5, -7));
    const jump = hop(((t / 1000) * 1.9 + i * 0.37) % 1) * glee * (moving ? 0.3 : 1);
    const x = slotX(k) + 26 * shove;
    const fear = i === SHY && c < 8;
    const bird = at(s, i, x, GROUND + 4 - 20 * jump, {
      yaw: i === BUILDER && k > 7.6 ? 68 : 45,
      ...(moving ? waddle(k * 2) : { turn: 0.14 * shove + 0.03 * Math.sin(t / 300 + i) }),
      ...(i === SLEEPER
        ? { ...asleep(t), turn: 0.12 + 0.07 * Math.sin(t / 900) + 0.14 * shove }
        : { look: watch ? towards(x, GROUND - 120, watch.x, watch.y) : [0.8, 0] }),
      wings: fear ? [0.5, 0.5] : [0.2 + 2.1 * jump + 1.1 * shove, 0.2 + 2.1 * jump + 1.1 * shove],
      ...(fear ? { pupil: 0.62, worry: 1 } : {}),
      open: jump > 0.35,
      squash: -0.05 * jump + 0.05 * (glee > 0 && jump < 0.1 ? 1 : 0),
    });
    all.push({ depth: 'queue', bird, ...holding(s, i, bird) });
  }
  return all;
}

/** How each goes down: on the slide, and in the air. `q` 0 to 1 through each. */
export function goes(s: Scene, i: number): Actor | null {
  const { c, t } = s;
  const a = goAt(i) - c;
  if (i === CHICK || a <= 0 || a > RUN) return null;
  const here = whereRuns(i, a);
  const flying = a >= RUN - FLY;
  const q = flying ? (a - (RUN - FLY)) / FLY : between(a, PUSH, RUN - FLY);
  const depth: Depth = flying ? 'air' : a < PUSH + 0.12 ? 'queue' : 'slide';
  const near = flying ? 1 + 0.42 * smooth(q) : 1;
  if (a < PUSH) {
    // It sets out, each as it is.
    const w = a / PUSH;
    const from = i === CLIMBER ? EDGE + 14 : slotX(0);
    const x = mix(from, slideAt(0.02).x + 40, smooth(w));
    const crouch = hop(unit(w * 1.4));
    const base = at(s, i, x, GROUND + 4, {
      yaw: 45,
      look: [0.7, -0.2],
      squash: 0.14 * crouch,
      wings: [0.4 + 1.2 * crouch, 0.4 + 1.2 * crouch],
      turn: 0.2 * w,
    });
    if (i === CLIMBER)
      // Pushed from behind, in the middle of its triumph.
      return {
        depth: 'queue',
        bird: {
          ...base,
          yaw: 22,
          squash: -0.05,
          turn: 0.75 * w ** 2,
          wings: [2.6 - 0.8 * Math.sin(a * 60), 2.6 + 0.8 * Math.sin(a * 60)],
          look: [-0.5, 0.2],
          pupil: 0.6,
          open: true,
        },
      };
    if (i === SLEEPER)
      return {
        depth: 'queue',
        bird: { ...base, ...asleep(t), squash: 0, wings: [0.1, 0.1], turn: 0.9 * w ** 1.6, wears: ['cap'] },
      };
    if (i === SHY)
      return {
        depth: 'queue',
        bird: {
          ...base,
          yaw: -45,
          look: [-0.8, 0.1],
          pupil: 0.6,
          worry: 1,
          open: true,
          wings: [1.9, 1.9],
          turn: -0.12 * w,
          squash: 0,
        },
      };
    return { depth: 'queue', bird: base, ...holding(s, i, base, i === SKIER ? a : 0) };
  }
  const go = flying ? { dx: 0.4, dy: 0 } : slideAt(slid(a));
  const slope = along(go);
  const angle = flying ? 0 : (slope.turn ?? 0);
  const yaw = Math.max(-68, Math.min(68, facing(go.dx, go.dy)));
  const put = (how: Put, dy = 0): Bird => at(s, i, here.x, here.y + dy, { size: near, ...how });
  const spin = q * 2 * Math.PI;
  let bird: Bird;
  switch (i) {
    case CLIMBER:
      // Backwards and against its will, then head over heels.
      bird = flying
        ? put({
            yaw: 0,
            turn: -0.5 - spin,
            wings: [2 + Math.sin(t / 30), 2 - Math.sin(t / 30)],
            look: [0, 0],
            pupil: 0.6,
            open: true,
            out: 0.4,
          })
        : put(
            {
              yaw: yaw > 0 ? -45 : 45,
              turn: angle * 0.6 - 0.25 * Math.sign(go.dx),
              wings: [2 + 0.8 * Math.sin(t / 32), 2 - 0.8 * Math.sin(t / 32)],
              look: [0, 0],
              pupil: 0.6,
              open: true,
              out: 1,
            },
            6,
          );
      break;
    case RINGED: {
      // Round and round like a top, and dizzy in the air.
      const round = a * 1150;
      bird = put({
        yaw: flying ? q * 300 : round,
        turn: flying ? 0.25 * Math.sin(q * 9) : angle * 0.4 + 0.1 * Math.sin(a * 21),
        wings: [1.5, 1.5],
        open: true,
        lids: flying ? 0.3 : 0,
      });
      break;
    }
    case SKIER: {
      const wob = Math.sin(a * 17);
      bird = put(
        {
          yaw: flying ? 45 : yaw,
          turn: flying ? -0.55 * Math.sin(q * 3.1) : angle * 0.7 + 0.16 * wob,
          wings: [1.5 + 0.6 * wob, 1.5 - 0.6 * wob],
          open: flying,
          look: flying ? [0, 0] : [0.8 * Math.sign(go.dx), -0.1],
          squash: flying ? -0.05 : 0.08,
        },
        -8,
      );
      break;
    }
    case SLEEPER:
      bird = flying
        ? put({
            lies: 'back',
            turn: -0.2 + 0.35 * q,
            lids: q > 0.62 ? 0 : 0.96,
            pupil: 0.6,
            look: q > 0.62 ? [0, 0] : [0, -0.2],
            open: q > 0.62,
            wings: q > 0.62 ? [1.8 + Math.sin(t / 28), 1.8] : [0.1, 0.1],
          })
        : put({ ...slope, lies: 'back', ...asleep(t), wings: [0.1, 0.1] });
      break;
    case PARASOL:
      bird = put(
        {
          yaw: flying ? 0 : yaw * 0.7,
          turn: flying ? 0.16 * Math.sin(q * 6) : angle * 0.45 - 0.14 * Math.sign(go.dx),
          out: 1,
          wings: [2.35 + 0.4 * Math.sin(t / 90), 1.9],
          look: [0, 0.02],
          glad: 0.55,
          open: flying,
        },
        8,
      );
      break;
    case LARGE:
      bird = flying
        ? put({
            lies: 'belly',
            turn: -0.55 + 1.3 * q,
            wings: [1.5, 1.5],
            look: [0, 0],
            glad: 0.6,
            open: true,
          })
        : put({
            ...slope,
            lies: 'belly',
            look: [0, 0.05],
            open: true,
            wings: [1.2 + 0.3 * Math.sin(t / 40), 1.2],
            squash: 0.05 + 0.03 * Math.sin(t / 45),
          });
      break;
    case SHY:
      // Its back to the way, holding on to the air; in the air it finds that it is fun.
      bird = flying
        ? put({
            yaw: q < 0.4 ? -45 : 0,
            turn: 0.3 * Math.sin(q * 5),
            wings: [2.5, 2.5],
            look: [0, 0],
            open: true,
            pupil: q < 0.4 ? 0.6 : 1,
            glad: q > 0.45 ? 0.75 : 0,
            worry: q < 0.4 ? 1 : 0,
            squash: -0.05,
          })
        : put(
            {
              yaw: go.dx > 0 ? -45 : 45,
              turn: angle * 0.55 + 0.14 * Math.sign(go.dx),
              wings: [1.4 + 0.25 * Math.sin(t / 26), 1.4 - 0.25 * Math.sin(t / 26)],
              swing: 0.8,
              look: [go.dx > 0 ? -0.7 : 0.7, 0.35],
              pupil: 0.55,
              worry: 1,
              open: true,
              out: 0.8,
            },
            6,
          );
      break;
    case BUILDER:
      bird = flying
        ? put({ yaw: 22, turn: spin * 1.5, wings: [1.6, 1.6], open: true, look: [0.2, 0], lids: 0.25 })
        : put(
            {
              yaw: 0,
              turn: a * 11 * Math.sign(go.dx || 1),
              wings: [1.5, 1.5],
              look: [0.3, 0.3],
              pupil: 0.7,
              open: true,
            },
            -10,
          );
      break;
    default:
      // The scarf flying: a hero.
      bird = flying
        ? put({
            lies: 'belly',
            turn: -0.75 + 1.75 * q,
            wings: [0.5, 0.5],
            wind: 1,
            look: [0.5, -0.1],
            open: true,
          })
        : put({ ...slope, lies: 'belly', wings: [0.12, 0.12], wind: 1, lids: 0.22, open: false });
  }
  return { depth, bird, ...holding(s, i, bird, a, q, flying) };
}

/** How deep something lies in the water: as the birds are drawn, which is less than the hill where a picture is narrow. */
const deep = (p: Place): number => p.k / (p.y(1) - p.y(0));

/** Those who are in: they come up in their places, one beside the other, and cheer for the next. */
export function pool(s: Scene): Actor[] {
  const { c, t, p } = s;
  const all: Actor[] = [];
  const watch = star(c);
  for (let i = 0; i < CHICK; i++) {
    const since = wetAt(i) - c - 0.5;
    if (since <= 0 || c < -0.3) continue;
    const up = unit(since / 0.34);
    const rise = 1 - (1 - up) ** 2 * (1 - 2.2 * up);
    // As the next goes in, all throw up their wings.
    const splashAge = c > 0 ? (1 - (c % 1)) % 1 : 0;
    const cheer = since > 0.7 ? hop(between(splashAge, 0.03 + 0.012 * (9 - i), 0.5 + 0.012 * (9 - i))) : 0;
    const x = rowX(i);
    const shake = since < 0.75 ? Math.sin(since * 60) * (1 - since / 0.75) : 0;
    const wet = ROW + swell(t, i);
    all.push({
      depth: 'pool',
      wet,
      bird: at(s, i, x, wet + deep(p) * (140 * (SIZE[i] ?? 1) + 230 * (1 - rise) - 34 * cheer), {
        size: 1.52,
        wide: 1,
        yaw: since < 0.7 ? 20 * shake : watch ? 45 : 22,
        turn: 0.05 * Math.sin(t / 500 + i * 2) + 0.05 * shake,
        look: since < 0.7 ? [0, 0] : watch ? towards(x, 950, watch.x, watch.y) : [0.5, 0.2],
        glad: cheer > 0.2 ? 0.7 : 0,
        lids: since < 0.4 ? 1 : i === SLEEPER ? 0.5 : shutFor(t, i),
        wings: [0.5 + 2.1 * cheer, 0.5 + 2.1 * cheer],
        open: cheer > 0.2 || (since > 0.4 && since < 0.7),
        wears: (WEARS[i] ?? []).filter((w) => w !== 'ring'),
      }),
      behind: (ctx) => {
        rings(ctx, p, x, wet, (since * 1000) % 1400, 104);
      },
    });
  }
  return all;
}

// ---- zero -----------------------------------------------------------------------------------------

/** `z` seconds after zero: a small plip, nothing; then all the water there is, and all ten go up with it. */
const BURST = 0.3;
export function finale(s: Scene): Actor[] {
  const { c, t, p, f, time } = s;
  const z = -c;
  const all: Actor[] = [];
  const calm = f.message ? 0.5 : 1;
  for (let i = 0; i <= CHICK; i++) {
    const home = rowX(i);
    const small = i === CHICK;
    const start = BURST + (small ? 0 : 0.05 + 0.2 * (1 - home / 1700));
    const long = small ? 1.25 : 1.02 + 0.12 * chance(i, 81);
    const q = (z - start) / long;
    // Those behind the 0:00 go high enough to look over it; under a label it is a little smaller.
    const over = time.length === 0 || p.tall || (!small && home < 640) ? 0 : p.lid > 0 ? 235 : 285;
    const high = (small ? 700 : 330 + 190 * chance(i, 82)) * calm + over;
    if (small && q <= 0) {
      // Is that all? It looks at the hall.
      all.push({
        depth: 'pool',
        wet: POOL,
        bird: at(s, i, 1500, POOL + 44 - 20 * settle(z / 0.2), {
          yaw: 0,
          look: [0, 0],
          lids: 0,
          wings: [0.9, 0.9],
          size: 1.1,
        }),
      });
      continue;
    }
    if (q <= 0) {
      all.push({
        depth: 'pool',
        wet: ROW + swell(t, i),
        bird: at(s, i, home, ROW + swell(t, i) + deep(p) * 140 * (SIZE[i] ?? 1), {
          size: 1.52,
          yaw: 45,
          look: [0.8, 0],
          pupil: 0.8,
          wears: (WEARS[i] ?? []).filter((w) => w !== 'ring'),
        }),
      });
      continue;
    }
    if (q < 1) {
      const from = small ? 1500 : home;
      const flap = Math.sin(t / 45 + i);
      // Up out of the water, and into it again.
      const under = small ? POOL + 24 : ROW + deep(p) * 140 * (SIZE[i] ?? 1);
      const y = mix(under, REST + deep(p) * 270, q) - (high + 130) * hop(q);
      all.push({
        depth: 'air',
        wet: mix(small ? POOL : ROW, REST, q) + 8,
        bird: at(s, i, mix(from, home, smooth(q)), y, {
          size: small ? 1.6 : 1.45,
          yaw: i % 3 === 0 ? 22 : i % 3 === 1 ? -22 : 0,
          turn: (i % 2 ? 1 : -1) * (i % 3 === 0 ? 2 * Math.PI * smooth(q) : 0.35 * Math.sin(q * 6)),
          wings: [2.1 + 0.6 * flap, 2.1 - 0.6 * flap],
          look: [0, 0],
          open: true,
          glad: small || i % 2 ? 0.6 : 0,
          out: 0.5,
          squash: -0.05,
        }),
      });
      continue;
    }
    // Under, up again in its place; then the glasses.
    const back = z - start - long - 0.12;
    const up = unit(back / 0.36);
    if (back <= 0) continue;
    const rise = 1 - (1 - up) ** 2 * (1 - 2.2 * up);
    const on = z - (1.86 + 0.092 * i + (small ? 0.12 : 0));
    const drop = settle(on / 0.16);
    const nod = on > 0.1 ? Math.exp(-(on - 0.1) * 7) : 0;
    const wet = REST + swell(t, i);
    all.push({
      depth: 'pool',
      wet,
      bird: at(
        s,
        i,
        home,
        wet + deep(p) * (104 * (small ? 0.75 : (SIZE[i] ?? 1)) + 240 * (1 - rise) - 14 * nod),
        {
          size: small ? 2 : 1.52,
          yaw: 0,
          look: small && on > 0.16 ? [0, 0.1] : [0, 0],
          lids: up < 1 ? 1 : 0,
          glad: small ? 0 : 0.55,
          turn: 0.035 * Math.sin(t / 600 + i * 1.3),
          wings: small
            ? [0.5 + 1.8 * smooth(between(on, 0.25, 0.45)), 0.5 + 1.8 * smooth(between(on, 0.25, 0.45))]
            : [0.45, 0.45],
          open: on > 0.05,
          squash: 0.06 * nod,
          wears: [
            ...(WEARS[i] ?? []).filter((w) => w !== 'ring'),
            ...(on > 0 ? [small ? ('great' as const) : ('glasses' as const)] : []),
          ],
          // The smallest one's are too large, and slip.
          above: (1 - drop) * 0.9 - (small ? 0.085 * smooth(between(on, 0.2, 0.32)) : 0),
        },
      ),
      behind: (ctx) => {
        rings(ctx, p, home, wet, back * 1000, 110);
      },
    });
  }
  return all;
}

/** All the splashes there are at this moment, behind or before those who make them. */
export function splashes(ctx: Ctx, s: Scene, front: boolean): void {
  const { c, p, f } = s;
  for (let i = 0; i < CHICK; i++) {
    const age = (wetAt(i) - c) * 1000;
    if (age <= 0 || age > 1700) continue;
    const size = (230 + 30 * i) * (i === LARGE ? 1.35 : 1);
    if (!front) rings(ctx, p, landsAt(i), POOL, age, size * 0.9);
    splash(ctx, p, landsAt(i), POOL, age, size, front, 200 + 10 * i);
  }
  const z = -c;
  if (z <= 0) return;
  // The tiny one's: next to nothing.
  if (!front) rings(ctx, p, 1500, POOL + 4, z * 1000, 70);
  if (z < 0.5) splash(ctx, p, 1500, POOL + 4, z * 1000, 44, front, 401);
  const big = (z - BURST) * 1000;
  if (big <= 0) return;
  const calm = f.message ? 0.62 : 1;
  if (big > 1700) return;
  splash(ctx, p, 1540, POOL + 10, big, 860 * calm, front, 411);
  splash(ctx, p, 1740, POOL + 14, big - 60, 620 * calm, front, 421);
  // It runs along the pool to the left, lower and lower.
  for (let k = 0; k < 6; k++)
    splash(ctx, p, 1330 - 235 * k, ROW - 30, big - 70 - 55 * k, (330 - 22 * k) * calm, front, 431 + 10 * k);
  for (let i = 0; i < CHICK; i++) {
    const start = BURST + 0.05 + 0.2 * (1 - rowX(i) / 1700) + 1.02 + 0.12 * chance(i, 81);
    splash(ctx, p, rowX(i), REST - 4, (z - start) * 1000, 170, front, 500 + 10 * i);
  }
}
