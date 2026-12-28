import { between, type Cell, chance, mix, settle, smooth, unit } from '../kit';
import type { PartName } from './penguins-atlas';
import {
  alive,
  along,
  blink,
  breath,
  BUILDER,
  CALM,
  CHICK,
  CLIMBER,
  EDGE,
  FAR_OFF,
  goAt,
  groundAt,
  hop,
  LARGE,
  lay,
  type Lay,
  lifted,
  LIP,
  POOL,
  powder,
  round,
  type Scene,
  shade,
  SHY,
  sized,
  SLEEPER,
  slotX,
  waddle,
} from './penguins-crew';
import { type Place, type Spot, slideAt } from './penguins-snow';

/*
 * The penguins before their slide: they queue, and nobody dares; one climbs up from below, one builds, the smallest sits on
 * the time.
 */

const standing = (i: number): PartName & `stand${string}` =>
  `stand${String(i)}` as PartName & `stand${string}`;
/** One in the queue, its shade with it. */
function queues(s: Scene, i: number, x: number, how: Lay & { up?: number } = {}): void {
  const far = FAR_OFF[i] ?? 7.7;
  const y = groundAt(x) + (7.7 - far) * 9;
  const size = sized(far);
  const { up = 0, ...laid } = how;
  shade(s, x, y, size * (i === LARGE ? 1.2 : 1), 0, 0.6 * (1 - up / 60));
  const bird = { tall: breath(s.t, i), ...laid };
  if (i === SLEEPER) lay(s, 'stand4', x, y - up, size, bird);
  else alive(s, standing(i), i, x, y - up, size, bird);
}
/** The queue from its back to its front: whoever is farther from us first. */
const ORDER = [LARGE, SLEEPER, 3, 1, BUILDER, SHY, 2, 5];

/** Seven of them go round: whoever comes to the front looks down, and goes back to the end. */
const ROUND = 7;
const TURN = 9;
export function queue(s: Scene): void {
  const { c, t } = s;
  if (c < CALM) return;
  const left = Math.floor((c - CALM) / TURN);
  const q = TURN - (c - CALM - left * TURN);
  // As the large one comes to stand, the ground shakes and all the others hop.
  const heavy = (LARGE - 1 + left + 1) % ROUND;
  const quake = heavy === 0 ? 0 : hop(between(q, 5.12 + 0.17 * heavy, 5.4 + 0.17 * heavy));
  const placed = (i: number): number => (i - 1 + left + 1) % ROUND;
  // The one who goes back does so behind them all.
  const first = ORDER.find((i) => i !== BUILDER && placed(i) === 0) ?? 1;
  if (q > 4.3) returns(s, first, q);
  for (const i of ORDER) {
    if (i === BUILDER) continue;
    const from = placed(i);
    if (from === 0) {
      if (q <= 4.3) dares(s, i, q);
      continue;
    }
    const moves = 4.5 + 0.17 * from;
    const w = smooth(between(q, moves, moves + 0.7));
    const after = q - moves - 0.6;
    const bump = after > 0 ? Math.exp(-after * 5) * Math.sin(after * 16) * smooth(unit(after * 9)) : 0;
    const walks = w > 0 && w < 1;
    // They crane to see how the first one fares.
    const crane = smooth(between(q, 0.8, 1.5)) * (1 - smooth(between(q, 2.4, 3)));
    queues(s, i, mix(slotX(from), slotX(from - 1), w), {
      up: (walks ? lifted(w * 2) : 0) + (i === LARGE ? 0 : 20 * quake),
      turn:
        waddle(w * 2) +
        0.05 * bump +
        0.018 * Math.sin(t / 900 + i * 2) +
        0.05 * crane * (0.4 + 0.6 * chance(i + left * 7, 71)) +
        (i === SLEEPER ? 0.05 * Math.sin(t / 1100) : 0),
    });
  }
}
/** The first in the queue: looks over the edge, looks again, thinks better of it. */
function dares(s: Scene, i: number, q: number): void {
  const w = smooth(between(q, 0.2, 1));
  const lean = smooth(between(q, 1, 1.8)) * (1 - smooth(between(q, 2.35, 2.55)));
  const shock = q > 2.38 ? Math.exp(-(q - 2.38) * 4.5) * smooth(unit((q - 2.38) * 12)) : 0;
  const no = 0.07 * Math.sin((q - 3.1) * 18) * smooth(unit((q - 3.1) * 5)) * smooth(unit((4 - q) * 5));
  // It turns round on the spot.
  const round_ = 1 - 2 * smooth(between(q, 3.95, 4.3));
  // One is asleep: it tips over the edge, further and further, and wakes for a blink.
  const tip = i === SLEEPER ? 0.34 : 0.27;
  queues(s, i, mix(slotX(0), EDGE, w), {
    turn: waddle(w * 2) + tip * lean - 0.16 * shock + no,
    up: lifted(w * 2) + 26 * hop(between(q, 2.38, 2.68)),
    wide: round_,
    tall: breath(s.t, i) + 0.06 * shock,
  });
  // Snow it has kicked off goes down in its stead.
  powder(s, 722, 500, q - 1.7, 34, 40 + i);
}
function returns(s: Scene, i: number, q: number): void {
  const w = between(q, 4.4, 8.2);
  const x = mix(EDGE, slotX(ROUND - 1), smooth(w));
  const face = 2 * smooth(between(q, 8.4, 8.9)) - 1;
  const walks = w > 0 && w < 1 ? 1 : 0;
  // Behind the others it stands a little higher; at the end it comes round them.
  queues(s, i, x, {
    up: 9 * smooth(unit(w * 8)) * smooth(unit((1 - w) * 8)) + walks * lifted(w * 13),
    turn: walks * waddle(w * 13),
    wide: face,
  });
}

/** From fourteen on: those who still wait, more and more eager. */
export function waiting(s: Scene): void {
  const { c, t } = s;
  if (c >= CALM) return;
  for (const i of ORDER) {
    if (c <= goAt(i)) continue;
    let n = i - 1;
    for (let j = 1; j < i; j++)
      n -= smooth(between(-c, -goAt(j) + 0.3 + 0.05 * (i - j), -goAt(j) + 0.8 + 0.05 * (i - j)));
    if (i === BUILDER) n += 2.2 * (1 - smooth(between(-c, -13.9, -11.2)));
    // At first a push runs through them, from the last to the first.
    const shove = hop(between(-c, -12.5 + 0.09 * (8 - i), -12.1 + 0.09 * (8 - i)));
    const between_ = Math.abs(n - Math.round(n)) * 2;
    const glee = i === SHY || i === SLEEPER ? 0 : smooth(between(-c, -9.5, -7));
    const jump = hop(((t / 1000) * 1.9 + i * 0.37) % 1) * glee * (1 - 0.7 * between_);
    const fear = i === SHY ? smooth(between(-c, -8, -7)) : 0;
    queues(s, i, slotX(n) + 26 * shove + 1.6 * fear * Math.sin(t / 26), {
      up: 18 * jump + 6 * between_,
      turn:
        waddle(n * 2) +
        0.13 * shove +
        0.02 * Math.sin(t / 300 + i) -
        0.1 * fear +
        (i === SLEEPER ? 0.06 * Math.sin(t / 900) : 0),
      tall: breath(t, i) + 0.05 * jump,
    });
  }
}

/** The one with the bow: where on the slide it is (0 the top, 1 the lip) by the seconds left; between two, evenly. */
const CLIMBS: readonly (readonly [c: number, s: number])[] = [
  [54, 0.93],
  [47, 0.5],
  [46, 0.5],
  [44.2, 0.9],
  [42.2, 0.9],
  [35, 0.2],
  [34, 0.2],
  [31.2, 0.92],
  [28.6, 0.92],
  [14.8, 0.13],
  [13.8, 0.095],
];
/** Before the last minute it tries again and again: seconds into its round, and where it is then. */
const TRIES: readonly (readonly [at: number, s: number])[] = [
  [0, 0.93],
  [3, 0.93],
  [11, 0.56],
  [12.4, 0.56],
  [13.9, 0.93],
  [16.2, 0.93],
  [23, 0.4],
  [24, 0.4],
  [26, 0.93],
];
const TRY = 26;
/** From one picture of someone to another: the new one comes over the old, and then that is gone. */
const CHANGE = 0.16;

export function climber(s: Scene): void {
  const { c, t } = s;
  if (c <= goAt(CLIMBER)) return;
  const size = (at: Spot): number => sized(at.far);
  if (c < 13.8) {
    // Up at last, and proud of it. Behind it the queue is moving.
    const came = 13.8 - c;
    const w = smooth(unit(came / 0.35));
    const x = mix(slideAt(0.095).x, EDGE, w);
    const y =
      mix(slideAt(0.095).y, groundAt(EDGE), w) -
      16 * hop(between(came, 0.5, 0.85)) -
      8 * hop(between(came, 1.1, 1.4));
    shade(s, x, y, sized(7.6));
    if (came < CHANGE) alive(s, 'climb', CLIMBER, x, y, sized(7.6), { a: 1 - unit(came / CHANGE - 0.5) * 2 });
    lay(s, 'fly0', x, y, sized(7.6), {
      a: unit((came / CHANGE) * 2),
      turn: 0.05 * Math.sin(came * 5),
      tall: breath(t, 0),
    });
    return;
  }
  const early = c > 54;
  const into = early ? TRY - ((c - 54) % TRY) : 0;
  const plan = early ? TRIES : CLIMBS;
  const now = early ? into : -c;
  const when = (n: number): number => (early ? (plan[n]?.[0] ?? TRY) : -(plan[n]?.[0] ?? 13.8));
  let n = 1;
  while (n < plan.length - 1 && when(n) <= now) n++;
  const [from, to] = [when(n - 1), when(n)];
  const [s0, s1] = [plan[n - 1]?.[1] ?? 0.93, plan[n]?.[1] ?? 0.93];
  const w = unit((now - from) / (to - from));
  const kind = (a: number, b: number): 'falls' | 'rests' | 'sticks' | 'climbs' =>
    b > a + 0.05 ? 'falls' : Math.abs(a - b) > 0.02 ? 'climbs' : a > 0.8 ? 'rests' : 'sticks';
  const does = kind(s0, s1);
  // It slips more and more quickly, and comes to rest slowly.
  const at = slideAt(mix(s0, s1, does === 'falls' ? smooth(w ** 1.2) : w));
  const { x, y, far } = at;
  const side = at.dx / Math.hypot(at.dx, 0.22);
  const hide = far - 0.02;
  const since = now - from;
  const climbs = (a: number): void => {
    const legs = does === 'sticks' ? t / 90 : since * 3.1;
    alive(
      s,
      'climb',
      CLIMBER,
      x + (does === 'sticks' ? 4 * Math.sin(t / 38) : 0),
      y - (does === 'climbs' ? 0.6 * lifted(legs) : 0),
      size(at),
      {
        wide: side,
        turn:
          (does === 'rests' ? 0 : waddle(legs, does === 'sticks' ? 0.5 : 0.9)) +
          0.5 * Math.atan2(at.dy, Math.max(0.5, Math.abs(at.dx))) * side * Math.abs(side),
        far: hide,
        a,
      },
    );
  };
  const slips = (a: number): void => {
    const on = along(at, 0.7);
    lay(s, 'slide0', x, y + 2, size(at), {
      ...on,
      turn: (on.turn ?? 0) + (does === 'falls' ? 0.07 * Math.sin(t / 60) : 0.02 * Math.sin(t / 800)),
      far: hide,
      a,
    });
  };
  shade(s, x, y, size(at), hide, 0.5);
  const sits = does === 'falls' || does === 'rests';
  // Up from its rest, and off its feet.
  const turned = does === 'falls' || (does === 'climbs' && s0 > 0.8);
  const p = turned ? unit(since / CHANGE) : 1;
  if (p < 1) (sits ? climbs : slips)(1 - unit(p * 2 - 1));
  (sits ? slips : climbs)(unit(p * 2));
  // Loose snow from its feet as it scrabbles.
  if (does === 'sticks')
    powder(s, x + 20 * side, y + 4, (since % 0.5) * 1.5, 26, Math.floor(since * 2) + 60, hide - 0.1);
}

/** The one who builds a penguin of snow, in front at the left; it goes to the queue when that is done. */
export const BUILT = 24;
const SNOW = { x: 100, y: 857, size: sized(5.6) };
const WORKS = { x: 262, y: 815 };
const SNOWS = ['snow1', 'snow2', 'snow3', 'snow4'] as const;
export function builder(s: Scene, share: number, left: number | null): void {
  const { c, t } = s;
  const done = 1 - share;
  const total = left !== null && share > 0 ? left / share / 1000 : 60;
  // Each stage grows out of the one before it.
  const soft = 0.7 / total;
  const grown = Math.max(
    smooth(between(done, 0.3, 0.3 + soft)) + smooth(between(done, 0.7, 0.7 + soft)),
    2 * smooth(between(-c, -60, -59.3)),
    c < 0 ? 2 : 0,
  );
  const stage = Math.min(3, grown + smooth(between(-c, -BUILT, -BUILT + 0.7)));
  const n = Math.min(2, Math.floor(stage));
  shade(s, SNOW.x, SNOW.y, SNOW.size * 1.25, 0, 0.8);
  lay(s, SNOWS[n] ?? 'snow4', SNOW.x, SNOW.y, SNOW.size, { a: 1 - unit((stage - n) * 2 - 1) });
  if (stage > n) lay(s, SNOWS[n + 1] ?? 'snow4', SNOW.x, SNOW.y, SNOW.size, { a: unit((stage - n) * 2) });
  if (stage > n && stage < n + 1) powder(s, SNOW.x + 10, SNOW.y - 40, (stage - n) * 0.75, 90, n);
  if (c <= BUILT - 5.5) return;
  const size = sized(5.52);
  if (c > BUILT - 2) {
    // It pats, and now and then hops for joy at what it has made.
    const beat = left === null ? (t / 1000) % 9 : c > BUILT + 1 ? 9 - ((c - BUILT - 1) % 9) : 0;
    const ends = c <= BUILT + 1 && left !== null;
    const glad = ends
      ? smooth(between(-c, -BUILT - 0.6, -BUILT - 0.4)) *
        (1 - smooth(between(-c, -BUILT + 1.6, -BUILT + 1.8)))
      : smooth(between(beat, 6.4, 6.6)) * (1 - smooth(between(beat, 8.3, 8.5)));
    const pat = Math.sin(t / 105) * smooth(unit((6.2 - beat) * 3)) * smooth(unit(beat * 3)) * (1 - glad);
    const jump = glad > 0.9 ? hop(((ends ? BUILT + 0.4 - c : beat - 6.6) / 0.42) % 1) * 20 : 0;
    const x = WORKS.x + 9 * pat;
    shade(s, x, WORKS.y, size * 1.15, 0, 0.7);
    if (glad < 1)
      alive(s, 'build', BUILDER, x, WORKS.y, size, {
        turn: 0.035 * pat,
        tall: breath(t, 8),
        a: 1 - unit(glad * 2 - 1),
      });
    if (glad > 0)
      lay(s, 'fly8', x, WORKS.y - 8 - jump, size, { a: unit(glad * 2), turn: 0.05 * Math.sin(t / 130) });
    if (pat !== 0)
      powder(s, SNOW.x + 58, SNOW.y - 95, ((t % 660) / 1000) * 1.1, 26, Math.floor(t / 660) % 40);
    return;
  }
  // Off to the left, and up behind the hill to the end of the queue.
  const w = between(-c, -(BUILT - 2), -(BUILT - 5.5));
  const x = mix(WORKS.x, -150, smooth(w) * 0.4 + w * 0.6);
  const y = WORKS.y + 24 * smooth(unit(w * 3));
  const p = unit((BUILT - 2 - c) / CHANGE);
  shade(s, x, y, size, 0, 0.6);
  if (p < 1) alive(s, 'build', BUILDER, x, y, size, { a: 1 - unit(p * 2 - 1) });
  alive(s, 'stand8', BUILDER, x, y - lifted(w * 9), size, { wide: -1, turn: waddle(w * 9), a: unit(p * 2) });
}

/** The smallest sits so far down the colon's place: on its upper dot. */
const SEAT = 0.3;
/** Pixels of a unit, for one who sits there. */
const seatedSize = (colon: Cell): number => colon.h * 0.42;
/** The smallest on the time's colon, over the numbers: `pic` has it twice, with its eyes open and shut. */
export function seated(
  ctx: CanvasRenderingContext2D,
  pic: ImageBitmap,
  colon: Cell,
  t: number,
  since: number,
  a: number,
): void {
  const size = seatedSize(colon);
  const [w, h] = [pic.width / 2, pic.height];
  const shut = blink(t, CHICK);
  // Each new second gives it a small knock.
  const knock = since < 500 ? 0.05 * Math.exp(-since / 110) * Math.sin(since / 28) : 0;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(colon.x + colon.w / 2, colon.y + colon.h * SEAT);
  ctx.rotate(0.045 * Math.sin(t / 800) + knock);
  ctx.scale((size * 0.8) / w, ((size * 0.8) / w) * breath(t, CHICK));
  ctx.drawImage(pic, 0, 0, w, h, -w / 2, (-h * 0.9) / 1.1, w, h);
  if (shut > 0) {
    ctx.globalAlpha = a * shut;
    ctx.drawImage(pic, w, 0, w, h, -w / 2, (-h * 0.9) / 1.1, w, h);
  }
  ctx.restore();
}

/** Where it stands beside the slide's lip, watching them fly. */
const WATCHES = { x: 1296, y: 746, far: 6.52 };
/** The smallest: on the colon, its feet hanging, till a number stands alone; then on foot to the lip. */
export function chick(s: Scene, colon: Cell | null, p: Place): void {
  const { c, t } = s;
  if (c <= 0) return;
  if (c > 10) return;
  const size = sized(WATCHES.far);
  if (c > 9.15) {
    // Down from where the colon was, its wings going.
    const q = between(-c, -10, -9.15);
    const from = {
      x: colon ? p.left + (colon.x + colon.w / 2) / p.k : 1290,
      y: colon ? p.top + (colon.y + colon.h * SEAT) / p.k : 220,
      size: colon ? seatedSize(colon) / p.k : 130,
    };
    lay(
      s,
      'fly9',
      mix(from.x, WATCHES.x, smooth(q)),
      mix(from.y, WATCHES.y, q ** 1.8) - 60 * hop(q * 0.8) * (1 - q),
      mix(from.size, size, q),
      {
        turn: 0.16 * Math.sin(q * 11) * (1 - q),
        about: 0.4,
        a: unit((10 - c) / 0.1),
        wide: 1 + 0.04 * Math.sin(t / 24),
      },
    );
    return;
  }
  if (c > 1.75) {
    // Each splash makes it jump.
    const wet = 1 - (c % 1);
    const up = c < 9 && c > 2 ? hop(between(wet, 0.05, 0.42)) : 0;
    shade(s, WATCHES.x, WATCHES.y, size * 0.9, 0, 0.6 * (1 - 0.6 * up));
    const landed = c > 9 ? 1 - smooth(unit((9.15 - c) / 0.12)) : 0;
    const wings = Math.max(landed, unit(up * 1.6));
    if (wings > 0) lay(s, 'fly9', WATCHES.x, WATCHES.y - 46 * up, size, { a: unit(wings * 2) });
    if (wings < 1)
      alive(s, 'chick', CHICK, WATCHES.x, WATCHES.y - 46 * up, size, {
        tall: breath(t, 9),
        a: 1 - unit(wings * 2 - 1),
      });
    return;
  }
  // To the lip, a look down, a look at the hall; and a tiny hop.
  const w = smooth(between(-c, -1.75, -1.0));
  const [lx, ly] = [LIP.x - 4, LIP.y + 2];
  if (c > 0.3) {
    const looks = smooth(between(-c, -0.98, -0.82)) * (1 - smooth(between(-c, -0.7, -0.6)));
    const crouch = smooth(between(-c, -0.42, -0.32));
    const walks = w > 0 && w < 1 ? 1 : 0;
    alive(
      s,
      'chick',
      CHICK,
      mix(WATCHES.x, lx, w),
      mix(WATCHES.y, ly, w ** 1.4) - 26 * hop(w) - walks * lifted(w * 6),
      mix(size, sized(5.98), w),
      {
        turn: walks * waddle(w * 6) + 0.22 * looks,
        tall: breath(t, 9) - 0.12 * crouch,
        wide: 1 + 0.07 * crouch,
      },
      Math.max(blink(t, 9) * 0, hop(between(-c, -0.62, -0.5))),
    );
    return;
  }
  const q = between(-c, -0.3, 0);
  const [x, y] = [mix(lx, 1512, q), ly - 80 * hop(q) + (POOL + 26 - ly) * q ** 1.7];
  if (q < 0.25) lay(s, 'chick', x, y, sized(5.98), { tall: 0.9, a: 1 - unit(q * 8 - 1) });
  lay(s, 'fly9', x, y, sized(5.95), {
    a: unit(q * 8),
    wet: POOL,
    tall: 1 + 0.12 * (1 - settle(q * 3)),
  });
}
/** The water about someone who swims, over its middle. */
export const collar = (s: Scene, x: number, y: number, size: number, a = 1): void => {
  round(s, 'collar', x, y, 0.5 * size, 0.1 * size, a);
};
