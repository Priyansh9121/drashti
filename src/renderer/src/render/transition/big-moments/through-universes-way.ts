import { UNIVERSES_WAIT } from '../../../../../shared/wallpapers/big-moments';
import { smooth, unit } from '../../timer-shows/kit';
import type { Sheet, View, World } from '../../timer-shows/universes/universes-gl';
import { place, SEEN, throwAt } from '../../timer-shows/universes/universes-journey';

/*
 * Through the universes (alpha.31), a Big moment: the slide is pulled off its place like a sheet of paper and flies away
 * into space, we are thrown from one world into the next, and the new slide comes from afar as a point of light, lands
 * and stands. This is where all of it is at each moment, worked out from the time alone, so that a key, its fill and a
 * second hall show the same; through-universes.ts draws it.
 */

/** The new slide is there, its words to be read, this long before the end, or this share of a short change. */
const READ_MS = 610;
const READ_SHARE = 0.36;
/** How far away a slide is a point of light: that many times smaller. */
const POINT = Math.log(70);
/** The worlds we are thrown through, by how many throws there is time for; and how long one takes at the least. */
const WAYS: readonly (readonly World[])[] = [
  ['earth', 'drop'],
  ['earth', 'land', 'drop'],
  ['earth', 'land', 'folded', 'drop'],
];
const THROW_MS = 400;
/** The new slide's coming, a spring: slow from afar, then quick, once a little too near (by 1.7 %), then still. */
const HOLDS = 2.3;
/** How far brightness is held back while worlds go by this fast: no part of the picture flashes. More on a tall one. */
const held = (aspect: number): number => 2.6 / Math.min(1, aspect ** 0.8);

/** From 0 to 1 between two moments. */
const rise = (t: number, from: number, to: number): number => smooth(unit((t - from) / (to - from)));

interface Moment {
  /** What is seen of the worlds and how much; null where a slide alone is all there is. */
  view: View | null;
  seen: number;
  /** The slide itself, sharp, over it: which, how much of it, how large, and how far from the middle, in heights. */
  slide: 'old' | 'new';
  sharp: number;
  size: number;
  at: readonly [number, number];
  lean: number;
  /** The light that the new slide is, from afar. */
  point: number;
}
const alone = (slide: 'old' | 'new', size: number): Moment => ({
  view: null,
  seen: 0,
  slide,
  sharp: 1,
  size,
  at: [0, 0],
  lean: 0,
  point: 0,
});

/** The moment `progress` (0 to 1) of a change that takes `ms`. */
export function throughUniverses(progress: number, ms: number, aspect: number): Moment {
  const t = progress * ms;
  const starts = UNIVERSES_WAIT * ms;
  const lands = ms - Math.min(READ_MS, READ_SHARE * ms);
  const way = lands - starts;
  /** The slide stands by itself again: the worlds have gone from behind it. */
  const bare = lands + Math.min(150, 0.4 * (ms - lands));
  if (t <= starts) return alone('old', 1);
  // The old slide's way out and the new one's way in, and between them as many throws as there is time for.
  const away = Math.min(570, way * 0.4);
  const home = Math.min(610, way * 0.42);
  const throws = Math.min(WAYS.length, 1 + Math.floor((way - away - home) / THROW_MS));
  const every = throws > 1 ? (way - away - home) / (throws - 1) : Math.min(560, way * 0.5);
  const gives = (n: number) => starts + away + n * every;
  const last = gives(throws - 1);

  const s = unit((t - last) / (lands - last));
  const past = Math.max(0, t - lands);
  const w = (Math.PI / 2) * (past > 0 ? 1 + (1.8 * past) / (lands - last) : s ** 1.8);
  const spring = -POINT * Math.exp(-HOLDS * w) * Math.cos(w);
  const size = Math.exp(spring * (1 - rise(t, lands, ms - 90)));
  if (t >= bare) return alone('new', size);

  const gone = unit((t - starts) / (away * 1.02));
  const sheet: Sheet = {
    bend: rise(gone, 0.14, 0.55),
    x: 0.16 * smooth(gone),
    y: 0.1 * smooth(gone),
    away: Math.exp(POINT * gone ** 1.7) - 1,
    lean: 0.7 * rise(gone, 0.14, 1),
    show: 1 - rise(gone, 0.86, 1),
  };
  const worlds = WAYS[throws - 1] ?? [];
  const world = (n: number) => ({
    ...place(
      worlds[n] ?? 'drop',
      200 + n,
      n === 0 ? t - starts : t - gives(n - 1),
      n === 0 ? away : every,
      true,
    ),
    ...(n === 0 ? { sheet } : {}),
  });
  // Which throw we are in: pressed before it gives, both worlds flung after.
  let n = 0;
  while (n < throws - 1 && t > gives(n) + 0.62 * every) n++;
  const p = 0.38 + (t - gives(n)) / every;
  const through = p > 0 && p < 1 ? throwAt(p, 31 + n * 3, aspect, every) : null;
  const first = t < last;
  return {
    view: {
      ...SEEN,
      from: world(p >= 1 ? n + 1 : n),
      to: through ? world(n + 1) : null,
      through,
      grain: (Math.floor(t / 42) % 97) / 97,
      // Not before we are thrown: the old slide keeps its own light and colours on its way.
      calm: held(aspect) * rise(t, gives(0) - 0.38 * every, gives(0)),
      // Less on a narrower screen: a world fills it whole there, and its light would come and go.
      bright: Math.min(1, (aspect / (16 / 9)) ** 2),
    },
    seen: rise(t, starts, starts + 45) * (1 - rise(t, lands - 20, bare)),
    slide: first ? 'old' : 'new',
    sharp: first ? 1 - rise(t, starts + 50, starts + 120) : rise(s, 0.02, 0.12),
    size: first ? 1 / (1 + sheet.away) : size,
    at: first ? [sheet.x, sheet.y] : [0, 0],
    lean: first ? 0 : 0.3 * (1 - rise(s, 0.1, 0.8)),
    point: rise(s, 0.04, 0.2) * (1 - rise(s, 0.24, 0.46)),
  };
}
