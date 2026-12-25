import type { Casting } from '../others/cast';
import type { DrawShow, ShowFrame } from '../frame';
import {
  between,
  type Cell,
  cells,
  lastSecond,
  metalFor,
  RICH_GOLD,
  settle,
  smooth,
  tone,
  unit,
} from '../kit';
import { type Bird, type Ctx, drawBird } from './penguins-bird';
import { type Actor, CHICK, type Depth, type Scene } from './penguins-crew';
import { finale, goes, pool, splashes, waiting } from './penguins-go';
import {
  drawBrink,
  drawHill,
  drawNight,
  drawWater,
  fade,
  flakes,
  glitter,
  lamps,
  layNumber,
  type Place,
  placeOf,
  powder,
  snowed,
  veil,
} from './penguins-snow';
import { builder, chick, climber, queue } from './penguins-wait';

/*
 * Penguin slide (alpha.31): ten penguins queue at the top of an ice slide, and nobody dares. Each who comes to the front
 * looks over the edge and goes back to the end; one climbs up the slide the wrong way; one builds a penguin of snow; the
 * smallest sits on the time's colon. In the last ten seconds they go, one a second, each in its own way, and the hall
 * counts them into the pool. At zero the smallest gives a tiny hop: the greatest splash of all, and ten pairs of golden
 * sunglasses.
 *
 * All is worked out from `c`, the seconds that are left (below nought after zero), in the hill's own pixels
 * (1920 x 1080).
 */

// ---- the time -------------------------------------------------------------------------------------

const CAST = (f: ShowFrame): Casting => {
  const metal = metalFor(f, RICH_GOLD);
  return {
    metal,
    round: 0.034,
    deep: 0.05,
    sides:
      f.warn === null && f.color === null
        ? ['#2b5cc9', '#0b1748']
        : [tone(metal[4], 0.05), tone(metal[4], -0.5)],
    under: '#9cc4ff',
    edge: '#24427e',
    hot: '#ffffff',
    poured: 0.12,
  };
};
/** The new number drops into the snow and gives a little; the old one has sunk in it. */
function numbers(ctx: Ctx, s: Scene): void {
  const { f, p, time } = s;
  const cast = CAST(f);
  const age = f.since;
  const down = between(age, 0, 130);
  // Never from above the numbers' own place, where a label may stand.
  const fall = (cell: Cell): { a: number; up: number; flat: number } => ({
    a: smooth(unit(age / 60)),
    up: (1 - down ** 1.6) * Math.max(0, Math.min(0.2 * cell.h, cell.y - p.lid)),
    flat: age > 120 ? 0.075 * Math.exp(-(age - 120) / 70) * Math.cos((age - 120) / 42) : 0,
  });
  const sink = {
    a: 1 - smooth(between(age, 10, 90)),
    up: -0.1 * settle(age / 150),
    flat: 0.2 * unit(age / 110),
  };
  const alone = lastSecond(f);
  const old: readonly Cell[] =
    !Number.isFinite(age) || age > 150
      ? []
      : f.past !== null
        ? standing(f, p, '1', true)
        : alone !== null
          ? alone < 10
            ? standing(f, p, String(alone + 1), true)
            : standing(f, p, f.was, false)
          : time.filter((cell) => cell.changed).map((cell) => ({ ...cell, ch: cell.was }));
  const land = age < 450 && Number.isFinite(age);
  if (f.past !== null) {
    for (const cell of old)
      layNumber(ctx, snowed(ctx, f, cell, cell.ch, cast), cell, { ...sink, up: sink.up * cell.h });
    // 0:00, for one that stays, drops in at once and whole.
    for (const cell of time)
      layNumber(ctx, snowed(ctx, f, cell, cell.ch, cast), cell, land ? fall(cell) : {});
    return;
  }
  for (const cell of old)
    if (cell.ch.trim() !== '')
      layNumber(ctx, snowed(ctx, f, cell, cell.ch, cast), cell, { ...sink, up: sink.up * cell.h });
  for (const cell of time) {
    const moves = land && (alone !== null || cell.changed);
    layNumber(ctx, snowed(ctx, f, cell, cell.ch, cast), cell, moves ? fall(cell) : {});
  }
  if (!land) return;
  for (const cell of time)
    if (alone !== null || cell.changed)
      powder(
        ctx,
        { ...p, x: (v) => v, y: (v) => v, k: 1 },
        cell.x + cell.w / 2,
        cell.y + cell.h * 0.9,
        age - 110,
        cell.w * 0.75,
        7,
      );
}
const standing = (f: ShowFrame, p: Place, text: string, alone: boolean): Cell[] =>
  cells({ ...f, text, was: text }, alone ? p.great : p.time);

/** A bird in the water up to `level`: the water goes round it, darkens what is just under, and ripples at its front. */
function wade(ctx: Ctx, f: ShowFrame, bird: Bird, level: number): void {
  const [rx, ry] = [0.36 * bird.size * (bird.wide ?? 1), 0.075 * bird.size];
  const y = level - ry * 0.4;
  if (bird.y < level - ry) {
    drawBird(ctx, bird);
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, f.w, y);
  ctx.ellipse(bird.x, y, rx, ry, 0, 0, Math.PI);
  ctx.clip();
  drawBird(ctx, bird);
  ctx.restore();
  if (bird.y - bird.size > level) return;
  ctx.lineWidth = 0.022 * bird.size;
  ctx.strokeStyle = 'rgba(232, 243, 255, 0.85)';
  ctx.beginPath();
  ctx.ellipse(bird.x, y, rx, ry, 0, 0.06, Math.PI - 0.06);
  ctx.stroke();
  ctx.lineWidth = 0.012 * bird.size;
  ctx.strokeStyle = 'rgba(150, 195, 255, 0.5)';
  ctx.beginPath();
  ctx.ellipse(bird.x, y + ry * 0.35, rx * 1.22, ry * 1.35, 0, 0.35, Math.PI - 0.35);
  ctx.stroke();
}

function draw(ctx: Ctx, s: Scene, actors: readonly Actor[], depth: Depth): void {
  const { p, f } = s;
  for (const { depth: own, bird, wet, behind, before } of actors) {
    if (own !== depth) continue;
    behind?.(ctx);
    if (bird.size > 0) {
      if (wet !== undefined) wade(ctx, f, bird, p.y(wet));
      else drawBird(ctx, bird);
    }
    before?.(ctx);
  }
}

export const penguins: DrawShow = (ctx, f) => {
  const p = placeOf(f);
  // A clock and a count up have no end: a queue that never dares.
  const c = f.left === null ? 3600 - ((f.t / 1000) % 3500) : f.past === null ? f.left / 1000 : -f.past / 1000;
  const alone = lastSecond(f);
  const time =
    f.text === ''
      ? []
      : alone === null
        ? cells(f, p.time)
        : cells({ ...f, text: String(alone), was: '' }, p.great);
  const s: Scene = { f, p, c, t: f.t, time };
  const actors: Actor[] = [];
  if (c > 0) {
    actors.push(...queue(s), ...waiting(s));
    const one = climber(s);
    if (one) actors.push(one);
    for (let i = 0; i < CHICK; i++) {
      const run = goes(s, i);
      if (run) actors.push(run);
    }
    const small = chick(s);
    if (small) actors.push(small);
    actors.push(...pool(s));
  } else actors.push(...finale(s));
  actors.push(...builder(s));

  drawNight(ctx, f, p);
  draw(ctx, s, actors, 'back');
  drawHill(ctx, f, p);
  // The last minute lights the lamps along the slide, one every five seconds; whoever slides by makes them flare.
  const passing = actors.filter((a) => a.depth === 'slide').map((a) => a.bird.x / p.x(1));
  lamps(ctx, p, f.left === null ? 0 : c <= 0 ? 10 : (62 - c) / 5, f.t, passing);
  draw(ctx, s, actors, 'time');
  draw(ctx, s, actors, 'queue');
  // Whoever is on the upper run is behind its rim; whoever is on the lower one, before that and behind the lower rim.
  const high = (a: Actor): boolean => a.bird.y < p.y(740);
  const low = (a: Actor): boolean => !high(a);
  draw(ctx, s, actors.filter(high), 'slide');
  drawBrink(ctx, f, p, 'upper');
  draw(ctx, s, actors.filter(low), 'slide');
  drawBrink(ctx, f, p, 'lower');
  drawWater(ctx, f, p);
  if (f.message && f.past !== null) veil(ctx, f, smooth(between(f.past, 100, 500)));
  splashes(ctx, s, false);
  draw(ctx, s, actors, 'front');
  draw(ctx, s, actors, 'pool');
  draw(ctx, s, actors, 'air');
  splashes(ctx, s, true);
  // Before them all, always: nobody and no water hides a digit.
  numbers(ctx, s);
  const minute = f.left === null ? 0 : f.past === null ? smooth(between(-c, -60, -10)) : 1;
  flakes(ctx, f, Math.round(16 + 34 * minute), 1.5, 95, f.t);
  fade(ctx, f);
  if (f.past !== null) glitter(ctx, f, smooth(between(f.past, 500, 1100)), f.message ? 1 : 0.3);
};
