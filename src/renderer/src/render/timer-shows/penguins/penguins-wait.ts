import { between, chance, glow, mix, settle, smooth, unit } from '../kit';
import { drawPart, shutFor } from './penguins-bird';
import {
  type Actor,
  along,
  asleep,
  at,
  breath,
  BUILDER,
  CALM,
  CHICK,
  CLIMBER,
  EDGE,
  goAt,
  GROUND,
  holding,
  hop,
  LARGE,
  LIP,
  POOL,
  type Scene,
  SLEEPER,
  slotX,
  star,
  towards,
  waddle,
} from './penguins-crew';
import { powder, slideAt } from './penguins-snow';

/*
 * The penguins before their slide (alpha.31): they queue, and nobody dares; one climbs up from below, one builds, one
 * sits on the time.
 */

// ---- before the last ten seconds ------------------------------------------------------------------

/** Seven of them go round: whoever comes to the front looks down, and goes back to the end. */
const ROUND = 7;
const TURN = 9;
export function queue(s: Scene): Actor[] {
  const { c, t } = s;
  if (c < CALM) return [];
  const left = Math.floor((c - CALM) / TURN);
  const q = TURN - (c - CALM - left * TURN);
  // As the large one comes to stand, the ground shakes and all the others hop.
  const heavy = (LARGE - 1 + left + 1) % ROUND;
  const quake = heavy === 0 ? 0 : hop(between(q, 5.12 + 0.17 * heavy, 5.36 + 0.17 * heavy));
  return Array.from({ length: ROUND }, (_, j): Actor => {
    const i = j + 1;
    const from = (j + left + 1) % ROUND;
    if (from === 0) {
      const first = dares(s, i, q);
      return { ...holding(s, i, first.bird), ...first };
    }
    const moves = 4.5 + 0.17 * from;
    const w = smooth(between(q, moves, moves + 0.62));
    const x = mix(slotX(from), slotX(from - 1), w);
    const steps = w * 2;
    // Bumped by the next one as that one stops.
    const bump = q > moves + 0.6 ? Math.exp(-(q - moves - 0.6) * 5) * Math.sin((q - moves - 0.6) * 16) : 0;
    const look = towards(x, GROUND - 120, ...eyesOn(q));
    const watching = q > 0.6 && q < 8;
    const chat = chance(i + left * 7, 71) > 0.55;
    const bird = at(s, i, x, GROUND + (from % 2) * 9 + 3 - (i === LARGE ? 0 : 20 * quake), {
      yaw: watching ? 45 : chat ? -22 : 22,
      ...(i === SLEEPER ? asleep(t) : { look: watching ? look : chat ? [-0.7, 0.05] : [0.05, 0.05] }),
      ...(w > 0 && w < 1 ? waddle(steps) : { turn: 0.05 * bump + 0.02 * Math.sin(t / 900 + i * 2) }),
      ...(i === SLEEPER && !(w > 0 && w < 1) ? { turn: 0.1 + 0.07 * Math.sin(t / 1100) } : {}),
      squash: breath(t, i),
      wings: quake > 0.1 && i !== LARGE ? [1.1, 1.1] : [0.14 + 0.05 * bump, 0.14 + 0.05 * bump],
      pupil: quake > 0.1 ? 0.7 : 1,
    });
    return { depth: 'queue', bird, ...holding(s, i, bird) };
  });
}
/** What the queue looks at while the first one takes heart: its place at that moment. */
const eyesOn = (q: number): [number, number] => [dareX(q), GROUND - 130];
const dareX = (q: number): number =>
  q < 4
    ? mix(slotX(0), EDGE - 6, smooth(between(q, 0.2, 1)))
    : mix(EDGE - 6, slotX(ROUND - 1), smooth(between(q, 4.4, 8.2)));
/** The first in the queue: looks over the edge, looks at the hall, thinks better of it, and goes to the end. */
function dares(s: Scene, i: number, q: number): Actor {
  const { t } = s;
  const x = dareX(q);
  if (q > 4.05) {
    const w = between(q, 4.4, 8.2);
    const back = q > 8.35;
    return {
      depth: w > 0.02 && w < 0.985 ? 'back' : 'queue',
      bird: at(s, i, x, GROUND - 12 * smooth(unit(w * 8)) * smooth(unit((1 - w) * 8)), {
        yaw: back ? 22 : -68,
        ...(w > 0 && w < 1 ? waddle(w * 13) : {}),
        ...(i === SLEEPER ? asleep(t) : { look: q < 5 ? [0.1, 0.1] : [-0.85, 0], lids: q > 5 ? 0.3 : 0 }),
        wings: [0.3, 0.3],
        squash: breath(t, i),
      }),
    };
  }
  // It leans out over the edge; what it sees sends it back upright.
  const lean = smooth(between(q, 1, 1.7)) * (1 - smooth(between(q, 2.35, 2.5)));
  const shock = q > 2.38 ? Math.exp(-(q - 2.38) * 4.5) : 0;
  const hall = q > 2.95;
  const no = q > 3.35 && q < 4.05 ? Math.sin((q - 3.35) * 18) : 0;
  const wide = q > 2 && q < 3.3;
  if (i === SLEEPER) {
    // Asleep on its feet: it tips over the edge, further and further, and wakes for a blink.
    const tip = 0.55 * smooth(between(q, 0.8, 2.3)) * (1 - smooth(between(q, 2.35, 2.5)));
    return {
      depth: 'queue',
      bird: at(s, i, x, GROUND, {
        yaw: hall ? 22 : 45,
        turn: tip - 0.12 * shock,
        lids: q > 2.35 && q < 3.2 ? 0 : 0.96,
        look: [0.1, 0],
        wings: q > 2.35 && q < 3 ? [2.4 + 0.4 * Math.sin(q * 40), 2.4 + 0.4 * Math.sin(q * 40)] : [0.1, 0.1],
      }),
    };
  }
  return {
    depth: 'queue',
    bird: at(s, i, x, GROUND - 26 * hop(between(q, 2.38, 2.66)), {
      yaw: hall ? 14 * no : 68,
      ...(q < 1 ? waddle(between(q, 0.2, 1) * 2) : {}),
      ...(q >= 1 ? { turn: 0.42 * lean - 0.2 * shock } : {}),
      look: hall ? [0.03 - 0.25 * no, 0.02] : lean > 0.2 ? [0.55, -0.75] : [0.8, 0],
      lids: q > 3 && q < 3.12 ? 1 : 0,
      pupil: wide ? 0.6 : 1,
      worry: wide || hall ? 1 : 0,
      open: q > 2.3 && q < 2.95,
      wings: [
        0.15 + 1.9 * shock + 0.5 * lean + (hall ? 0.75 : 0),
        0.15 + 1.9 * shock + 0.5 * lean + (hall ? 0.75 : 0),
      ],
      squash: -0.07 * shock + breath(t, i),
    }),
    before: (ctx) => {
      // Snow it has kicked off goes down in its stead.
      const fall = q - 1.7;
      if (fall > 0 && fall < 0.9)
        for (let k = 0; k < 3; k++)
          drawPart(
            ctx,
            'snowball',
            s.p.x(692 + 26 * k + 60 * fall),
            s.p.y(486 + 12 * k + 260 * fall * fall),
            (9 - 2 * k) * 2 * s.p.k,
          );
    },
  };
}

/** The one with the bow: leans on the time, then tries the slide from below, twice, and gets up it at last. */
const CLIMBS: readonly (readonly [c: number, s: number])[] = [
  [54, 0.93],
  [47, 0.5],
  [46.4, 0.5],
  [44.6, 0.9],
  [42.6, 0.92],
  [35, 0.17],
  [34.2, 0.17],
  [31.4, 0.92],
  [28.6, 0.93],
  [14.6, 0.03],
  [13.8, 0],
];
export function climber(s: Scene): Actor | null {
  const { c, t, p, time, f } = s;
  if (c <= goAt(CLIMBER)) return null;
  const last = time.at(-1);
  if (c > 58) {
    if (!last || (f.left === null && time.length === 0)) return null;
    // Each new second gives it a push.
    const age = Number.isFinite(f.since) ? f.since / 1000 : 9;
    const hit = age < 0.6 ? Math.exp(-age * 7) * Math.sin(Math.min(1, age * 9) * Math.PI) : 0;
    const x = (last.x + last.w * 0.97) / p.x(1) + 34;
    const glance = (t / 1000) % 11 > 8;
    return {
      depth: 'time',
      bird: at(s, CLIMBER, p.tall ? 1700 : Math.min(1858, x), 768, {
        yaw: glance ? -45 : -22,
        // On a tall screen the time is out of its reach: it only stands there.
        turn: p.tall ? 0 : -0.17 + 0.11 * hit,
        wings: p.tall ? [0.2, 0.2] : [1.35, 0.55],
        look: glance ? [-0.8, 0.4] : [0, 0.02],
        lids: Math.max(shutFor(t, 3), 0.34),
        squash: breath(t, 0) + 0.05 * hit,
      }),
    };
  }
  if (c > 54) {
    const w = smooth(between(-c, -58, -54));
    return {
      depth: 'time',
      bird: at(s, CLIMBER, mix(1850, 1330, w), 770, {
        yaw: -68,
        ...waddle(w * 9),
        wings: [0.35, 0.35],
        look: [-0.9, 0.1],
      }),
    };
  }
  if (c < 13.8) {
    // Up at last, and proud of it. Behind it the queue is moving.
    const proud = c < 13.2;
    return {
      depth: 'queue',
      bird: at(s, CLIMBER, EDGE + 14, GROUND + 4 - 12 * hop(between(-c, -13.2, -12.9)), {
        yaw: proud ? 0 : -45,
        glad: proud ? 0.7 : 0,
        wings: proud ? [0.95, 0.95] : [0.3, 0.3],
        look: [0, 0],
        squash: proud ? -0.03 + breath(t, 0) : 0,
      }),
    };
  }
  const k = CLIMBS.findIndex(([when]) => when < c);
  const [c1, s1] = CLIMBS[k] ?? [13.8, 0];
  const [c0, s0] = CLIMBS[k - 1] ?? [54, 0.93];
  const w = (c0 - c) / (c0 - c1);
  const falls = s1 > s0 + 0.05;
  const waits = Math.abs(s1 - s0) < 0.03 && s0 > 0.8;
  const stuck = Math.abs(s1 - s0) < 0.03 && !waits;
  const way = mix(s0, s1, falls ? w ** 1.5 : w);
  const here = slideAt(way);
  if (falls)
    return {
      depth: 'slide',
      bird: at(s, CLIMBER, here.x, here.y, {
        ...along(here),
        lies: 'belly',
        look: [0, 0.05],
        lids: 0.42,
        wings: [1.1, 1.1],
      }),
    };
  if (waits)
    // It lies where it has come to rest, and looks at us.
    return {
      depth: 'slide',
      bird: at(s, CLIMBER, here.x, here.y, {
        lies: 'belly',
        look: [0, 0],
        lids: w > 0.45 && w < 0.52 ? 1 : 0.4,
        wings: [0.1, 0.1],
      }),
    };
  const quick = c < 43 && c > 34 ? 34 : 18;
  const legs = (c0 - c) * quick * 0.16;
  const steep = Math.min(0.5, Math.abs(here.dy));
  return {
    depth: 'slide',
    bird: at(s, CLIMBER, here.x + (stuck ? 10 * Math.sin(t / 34) : 0), here.y + 2, {
      yaw: here.dx > 0.15 ? -68 : here.dx < -0.15 ? 68 : 180,
      ...waddle(stuck ? t / 45 : legs, stuck ? 0.6 : 1),
      ...(stuck ? {} : { turn: (here.dx > 0 ? -1 : 1) * 0.2 * steep + 0.1 * Math.sin(legs * Math.PI) }),
      look: here.dx > 0 ? [-0.7, 0.45] : [0.7, 0.3],
      wings: stuck ? [1.7 + 0.6 * Math.sin(t / 40), 1.7 - 0.6 * Math.sin(t / 40)] : [0.7, 0.7],
      worry: stuck ? 1 : 0,
      pupil: stuck ? 0.65 : 1,
      open: stuck,
    }),
  };
}

/** The one who builds a penguin of snow, in front at the left; it goes to the queue when that is done. */
const BUILT = 24;
export function builder(s: Scene): Actor[] {
  const { c, t, f, p } = s;
  const done = 1 - f.share;
  const stage = c < BUILT || c < 0 ? 4 : c < 60 || done > 0.7 ? 3 : done > 0.3 ? 2 : 1;
  const wind = c > 0 && c < goAt(0) - 1 ? 0.03 * Math.sin(t / 90) * Math.exp(-(((c + 60) % 1) * 3)) : 0;
  const x = 138;
  const y = 922;
  const all: Actor[] = [
    {
      depth: 'front',
      bird: { x: -9999, y: 0, size: 0 },
      before: (ctx) => {
        // In its own blue shadow: white upon white nobody sees it.
        ctx.globalCompositeOperation = 'multiply';
        glow(ctx, '#2c55b4', p.x(x), p.y(y - (stage > 2 ? 100 : 50)), (stage > 2 ? 215 : 150) * p.k, 0.85);
        ctx.globalCompositeOperation = 'source-over';
        drawPart(ctx, `snow${String(stage)}`, p.x(x), p.y(y), 200 * p.k, wind);
        const worn = c < 0 ? settle(between(-c, 2.75, 2.95)) : 0;
        if (worn > 0) drawPart(ctx, 'glass0', p.x(x), p.y(y + 6 - 230 * (1 - worn)), 200 * p.k);
      },
    },
  ];
  if (c <= 11.4) return all;
  if (c > BUILT - 2) {
    // It pats, twice left, twice right; now and then it steps back to see.
    const beat = (t / 1000) % 9;
    const looks = beat > 6 || (c < BUILT + 0.5 && f.left !== null);
    const pat = Math.sin(t / 105);
    const glad = beat > 7 || c < BUILT;
    const bx = x + (looks ? 176 : 132) + (looks ? 0 : 5 * pat);
    all.push({
      depth: 'front',
      bird: at(s, BUILDER, bx, y + 16, {
        yaw: looks && glad ? 0 : -68,
        wings: looks
          ? glad
            ? [1.4 + 0.2 * Math.sin(t / 130), 0.3]
            : [0.7, 0.7]
          : [0.9 + 0.5 * pat, 0.9 - 0.5 * pat],
        swing: looks ? 0 : 0.9,
        look: looks && glad ? [0, 0] : [-0.85, -0.05],
        glad: looks && glad ? 0.75 : 0,
        turn: looks ? 0 : -0.06 + 0.03 * pat,
        squash: breath(t, 8),
      }),
      before: (ctx) => {
        if (!looks) powder(ctx, p, x + 62, y - 70, (t % 330) * 1.4, 40, Math.floor(t / 330));
      },
    });
    return all;
  }
  // Off to the left, and up behind the hill to the end of the queue.
  const w = between(-c, -(BUILT - 2), -(BUILT - 5.5));
  if (w < 1)
    all.push({
      depth: 'front',
      bird: at(s, BUILDER, mix(294, -90, w), y + 26, {
        yaw: -68,
        ...waddle(w * 9),
        wings: [0.4, 0.4],
        look: [-0.9, 0],
      }),
    });
  return all;
}

/** The smallest: on the colon, its feet hanging, till the time stands alone; then on foot to the lip. */
export function chick(s: Scene): Actor | null {
  const { c, t, time, p, f } = s;
  if (c <= 0) return null;
  const colon = time.find((cell) => cell.ch === ':');
  if (colon && c > 10) {
    const foot = colon.y + colon.h * 0.262;
    const age = Number.isFinite(f.since) ? f.since / 1000 : 9;
    const small = Math.min(1, colon.h / (330 * p.k));
    const lookAt = (t / 1000) % 13;
    const wave = lookAt > 9.5 && lookAt < 11.5;
    const bird = at(s, CHICK, 0, 0, {
      yaw: wave ? 0 : lookAt < 5 ? -25 : 25,
      look: wave ? [0, 0] : lookAt < 5 ? [-0.8, 0.1] : lookAt < 9.5 ? [0.75, -0.3] : [0, 0],
      glad: wave ? 0.6 : 0,
      open: wave,
      out: 0.55,
      feet: [0.05 * Math.sin(t / 260), -0.05 * Math.sin(t / 260)],
      wings: wave ? [0.3, 2.2 + 0.5 * Math.sin(t / 110)] : [0.35, 0.35],
      squash: breath(t, 9) + 0.06 * Math.exp(-age * 8),
      turn: 0.04 * Math.sin(t / 800),
    });
    return { depth: 'time', bird: { ...bird, x: colon.x + colon.w / 2, y: foot, size: bird.size * small } };
  }
  if (c > 10) return null;
  // Down from where the colon was; it watches them fly from beside the number, then it is its turn.
  const home = 1300;
  const watch = star(c);
  if (c > 9.3) {
    const q = between(-c, -10, -9.3);
    return {
      depth: 'time',
      bird: at(s, CHICK, mix(1180, home, q), mix(560, 780, q ** 2), {
        yaw: 25,
        turn: 0.2,
        wings: [1.6 + 0.8 * Math.sin(t / 34), 1.6 - 0.8 * Math.sin(t / 34)],
        open: true,
        look: [0.3, 0.2],
        pupil: 0.8,
      }),
    };
  }
  if (c > 1.75) {
    const wet = c % 1;
    // Each splash makes it jump.
    const up = c < 9 ? hop(between(1 - wet, 0.05, 0.4)) : 0;
    return {
      depth: 'time',
      bird: at(s, CHICK, home, 782 - 42 * up, {
        yaw: 55,
        look: watch ? towards(home, 730, watch.x, watch.y) : [0.8, 0.1],
        wings: up > 0 ? [2.5, 2.5] : [0.4, 0.4],
        open: up > 0,
        squash: -0.08 * up + (up === 0 ? breath(t, 9) : 0),
      }),
    };
  }
  // To the lip, a look down, a look at the hall; and a tiny hop.
  const w = smooth(between(-c, -1.75, -1.05));
  const lx = LIP.x - 8;
  if (c > 0.3) {
    const hall = c < 0.72;
    return {
      depth: 'air',
      bird: at(s, CHICK, mix(home, lx, w), mix(782, LIP.y + 6, w ** 1.4), {
        yaw: hall ? 0 : 55,
        ...(w < 1 ? waddle(w * 6) : { turn: 0.16 * (c > 0.72 ? smooth(between(-c, -1.02, -0.86)) : 0) }),
        look: hall ? [0, 0] : [0.6, w < 1 ? 0 : -0.7],
        lids: c < 0.62 && c > 0.52 ? 1 : 0,
        wings: [0.4, 0.4],
        squash: c < 0.42 ? 0.16 * smooth(between(-c, -0.42, -0.32)) : 0,
      }),
    };
  }
  const q = between(-c, -0.3, 0);
  return {
    depth: 'air',
    bird: at(s, CHICK, mix(lx, 1500, q), LIP.y + 6 - 78 * hop(q * 0.62) + (POOL - LIP.y) * q ** 2.2, {
      yaw: 25,
      wings: [2.2, 2.2],
      look: [0.2, 0.2],
      squash: -0.05,
    }),
  };
}
