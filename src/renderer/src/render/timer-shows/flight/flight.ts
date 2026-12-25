import { belowLabel, type Casting, castTime } from '../others/cast';
import { layFloor, layLamps, layMountains, layRipples } from './flight-land';
import {
  layBloom,
  layClouds,
  layGlow,
  layGrey,
  layMoon,
  layNight,
  laySea,
  laySky,
  laySun,
  layWater,
} from './flight-sky';
import { flightTime, wayAt } from './flight-way';
import { type DrawShow, END_MS } from '../frame';
import {
  between,
  labelled,
  lastSecond,
  type Metal,
  metalFor,
  quiet,
  quietLabel,
  resting,
  smooth,
  tone,
  unit,
} from '../kit';

/*
 * Flight to sunrise (alpha.31): one flight as long as the time itself. It begins among the stars over a sea of cloud,
 * goes down through it, comes out over a dark valley with a river and lit villages, and follows the river toward the
 * morning. In the last ten seconds the edge of the land burns brighter with each; at zero the sun comes over it, and its
 * light runs down the valley to the eye. flight-way.ts says where one is; the sky and the land have files of their own.
 */

const IVORY: Metal = ['#fffdf2', '#ffe9b4', '#fffaf0', '#e7bd6a', '#8a5a1c'];

export const flight: DrawShow = (ctx, f) => {
  const { w, h, t } = f;
  const way = wayAt(f);
  const past = f.past === null ? 0 : resting(f.past);
  const last = lastSecond(f);
  const age = Number.isFinite(f.since) ? f.since : 300;
  const beat = last === null ? 0 : age < 110 ? smooth(age / 110) : Math.exp(-(age - 110) / 380);
  const burn = f.past !== null ? 1 : last === null ? 0 : (10 - last + smooth(unit(age / 420))) / 10;
  const sun = f.past === null ? 0 : smooth(between(past, 0, 1500));
  const flood = f.past === null ? 0 : smooth(between(past, 260, 2500));
  const hour = way.dawn + 0.85 * smooth(between(past, 100, 2700));
  const land = 1 - smooth(between(way.up, 6, 7.1));

  ctx.save();
  ctx.translate(w / 2, way.horizon);
  ctx.rotate(way.lean);
  ctx.translate(-w / 2, -way.horizon);
  laySky(ctx, way, hour);
  layNight(ctx, way, t);
  layClouds(ctx, way, [0], false, sun);
  layMoon(ctx, way);
  layGlow(ctx, way, burn, beat);
  laySun(ctx, way, sun);
  layClouds(ctx, way, [1, 2], false, sun);
  layWater(ctx, way, hour);
  if (land > 0) {
    layRipples(ctx, way, t, land);
    layFloor(ctx, way, hour, flood, land);
    layLamps(ctx, way, t, land, sun);
    layMountains(ctx, way, hour, t, land);
  }
  layBloom(ctx, way, sun, flood, t);
  laySea(ctx, way);
  layClouds(ctx, way, [2, 1], true, sun);
  layGrey(ctx, way);
  ctx.restore();

  quietLabel(ctx, f, 0.25);
  if (f.message) quiet(ctx, f, 0.8 * smooth(between(past, 0, 700)));
  const metal = metalFor(f, IVORY);
  const burns = last !== null || f.past !== null;
  const cast: Casting = {
    metal,
    round: 0.03,
    deep: 0.05,
    // Blue with the night on them, bronze once the horizon burns.
    sides: f.warn === null && !burns ? ['#2c4580', '#0a1230'] : [tone(metal[4], 0.1), tone(metal[4], -0.5)],
    under: '#ff9a48',
    edge: '#7a4a24',
    hot: '#fffaf0',
    poured: 0.05,
    // The horizon's light on them from the last ten seconds on.
    lit: burns ? 0.8 : 0.2,
  };
  const usual = flightTime(f, ctx);
  castTime(ctx, f, cast, 0, {
    usual,
    large: [usual, ...belowLabel(ctx, f, h * (labelled(f) ? 0.27 : 0.13), h * 0.63)],
    back: f.past !== null && f.past >= END_MS ? 0 : 1500,
  });
};
