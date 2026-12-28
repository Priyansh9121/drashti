import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { between, cells, lastSecond, quietLabel, resting, smooth, unit } from '../kit';
import { oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import crew from '../rendered-pictures/penguins/crew.webp';
import map from '../rendered-pictures/penguins/map.webp';
import place from '../rendered-pictures/penguins/place.webp';
import sits from '../rendered-pictures/penguins/sits.webp';
import still from '../rendered-pictures/penguins/still.webp';
import wide from '../rendered-pictures/penguins/wide.webp';
import { colonOf, newSeen, type Scene, sized } from './penguins-crew';
import { Penguins, type Seen } from './penguins-gl';
import { finale, goes, pool, snowGlasses, splashes } from './penguins-go';
import { FAR, HIGH, type Place, placeOf, WIDE } from './penguins-snow';
import { builder, chick, climber, queue, seated, waiting } from './penguins-wait';

/*
 * Penguin slide (alpha.31, from a Blender render since alpha.32): ten penguins queue at the top of a slide of ice, and nobody
 * dares. Each who comes to the front looks over the edge and goes back to the end; one climbs up the slide the wrong way; one
 * builds a penguin of snow; the smallest sits on the time's colon. In the last ten seconds they go, one a second, each in its
 * own way. At zero the smallest gives a tiny hop: the greatest splash of all, and ten pairs of golden sunglasses.
 */
const chip = oneChip('penguins', () => new Penguins());
const ART = art('penguins', { place, wide, map, crew, still, sits }, chip, ['still', 'wide', 'sits']);

const hush = '#070c1e';
const seen: Seen = newSeen();
const scene: Scene = { c: 0, t: 0, seen };

/** What is seen at a moment; told into the same object each time. */
export function penguinsView(f: ShowFrame, p: Place = placeOf(f)): Seen {
  const past = resting(f.past ?? 0) / 1000;
  // A clock and a count up have no end: a queue that never dares.
  const c = f.left === null ? 3600 - ((f.t / 1000) % 3500) : f.past === null ? f.left / 1000 : -past;
  const t = f.t - (f.past ?? 0) + past * 1000;
  const s = scene;
  [s.c, s.t] = [c, t];
  seen.many = seen.row = seen.thrown = 0;
  seen.seconds = (t / 1000) % 3600;
  const last = f.left === null ? 0 : 1;
  seen.dusk =
    f.left === null
      ? 0.2
      : c > 0
        ? 0.1 + 0.9 * smooth(1 - f.share)
        : mixed(1, 0.25, smooth(unit((past - 0.4) / 1.6)));
  // The sea comes up before the ice as the first of them goes in, and heaves at zero.
  seen.water = 1108 - 62 * last * smooth(between(-c, -12.5, -9));
  seen.heave = 14 * smooth(unit((past - 0.3) / 0.25)) * (1 - smooth(unit((past - 0.6) / 1.6)));
  seen.snow = 0.7 + 0.3 * last * smooth(between(-c, -60, -10));
  // At zero what flies stays under the time that stays, and calm behind words.
  const calm = f.message ? 0.62 : 1;
  const room = p.high || f.text === '';
  if (c > 0) {
    queue(s);
    waiting(s);
    climber(s);
  }
  builder(s, f.share, f.left);
  if (c <= 0) snowGlasses(s, 100, 857, sized(5.6));
  if (c > 0) {
    chick(s, c > 10 ? null : seatOf(f, p), p);
    goes(s);
  }
  splashes(s, calm, room, false);
  seen.row = seen.many;
  if (c > 0) pool(s);
  else finale(s, calm, room);
  splashes(s, calm, room, true);
  return seen;
}
const mixed = (a: number, b: number, p: number): number => a + (b - a) * p;
/** The colon that the smallest sits on; as it leaves, the one that was there. */
const seatOf = (f: ShowFrame, p: Place) =>
  lastSecond(f) === null
    ? colonOf(cells(f, p.time))
    : f.since < 900 && f.was.includes(':')
      ? colonOf(cells({ ...f, text: f.was }, p.time))
      : null;

export const penguins: DrawShow = (ctx, f) => {
  const p = placeOf(f);
  const own = chip.here();
  const drawn = own?.draw(f.w, f.h, penguinsView(f, p), p) ?? false;
  if (drawn && own) ctx.drawImage(own.canvas, 0, 0);
  else {
    // At rest they stand and wait. Over the picture its sky goes on, and beside it its sky and its sea.
    const [x, y, w, h] = [-p.left * p.k, -p.top * p.k, WIDE * p.k, HIGH * p.k];
    ctx.fillStyle = '#20375f';
    ctx.fillRect(0, 0, f.w, f.h);
    if (p.across > WIDE + 1) ctx.drawImage(ART.wide, x + FAR.left * p.k, y, FAR.wide * p.k, h);
    ctx.drawImage(ART.still, x, y, w, h);
    if (y > 0) {
      const g = ctx.createLinearGradient(0, 0, 0, y + h * 0.1);
      for (const [at, a] of [
        [0, 1],
        [y / (y + h * 0.1), 1],
        [1, 0],
      ] as const)
        g.addColorStop(at, `rgba(32, 55, 95, ${String(a)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, f.w, y + h * 0.1);
    }
  }
  quietLabel(ctx, f, 0.8);
  if (f.message) drawQuiet(ctx, f, hush, 0.9 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, p.time, p.great, { hush, quiet: 0, from: 1.14, to: 0.74 });
  // On the still it stands beside the slide.
  const leaves = lastSecond(f) === null ? 0 : unit((10_000 - (f.left ?? 0)) / 130);
  const colon = drawn && f.past === null && leaves < 1 ? seatOf(f, p) : null;
  if (colon) seated(ctx, ART.sits, colon, f.t, f.since, 1 - leaves);
};

/** Where the time stands. */
export const penguinsTime = (f: ShowFrame): Box => placeOf(f).time;
