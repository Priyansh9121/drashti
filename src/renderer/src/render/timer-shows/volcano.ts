import { type Casting, castTime } from './cast';
import { type DrawShow, END_MS } from './frame';
import {
  between,
  chance,
  lastSecond,
  light,
  type Metal,
  metalFor,
  mix,
  settle,
  smooth,
  tone,
  unit,
} from './kit';
import { molten, scratch } from './matter';
import { ABOVE, DEEP, ground, MOUTH, SIDE, stand, STARS, TALL, veins, VEINS, WAYS } from './mountain';
import { embers, FIRE, laySky, shaft, smoke, stream, surge, thrown } from './volcano-fire';

/*
 * A volcano under the time (alpha.31): lava rises in its open shaft as the time runs out, the ground trembles in the last
 * minute, each of the last ten seconds throws a gout of it higher, and at zero it erupts in molten gold, then lies still
 * under a rain of embers. Everything lights everything: `heat` is the crater's light, on the rock, the smoke, the clouds
 * and the underside of the numbers.
 */

const MOLTEN: Metal = ['#fff4cc', '#ffc94a', '#ee9a1e', '#b4600c', '#4e2004'];

export const volcano: DrawShow = (ctx, f) => {
  const { w, h, t, left, past } = f;
  const m = stand(w, h, f.numbers.y + f.numbers.h * 0.85);
  const last = lastSecond(f);
  // A time that stands has its gout in the air.
  const age = Number.isFinite(f.since) ? f.since : 430;
  const force = last === null ? 0 : (11 - last) / 10;
  const minute =
    left === null ? 0 : past === null ? smooth(between(left, 60_000, 9000)) : 1 - smooth(unit(past / 2600));
  const kick = last === null ? 0 : (0.35 + 0.65 * force) * surge(age, 110, 330);
  const burst = past === null ? 0 : surge(past, 420, 1150);
  const risen = left === null ? 0.52 + 0.03 * Math.sin(t / 5200) : 0.14 + 0.66 * (1 - unit(f.share)) ** 0.9;
  const level =
    past === null && left !== null
      ? mix(risen, 0.98, smooth(between(left, 12_000, 300)))
      : past === null
        ? risen
        : 0.98;
  const heat =
    0.3 +
    0.34 * level +
    0.12 * minute +
    0.4 * kick +
    0.95 * burst +
    0.035 * (Math.sin(t / 310) + Math.sin(t / 470 + 2));

  laySky(ctx, m, w, 1, 0);
  ctx.fillStyle = '#dfe8ff';
  for (const [i, star] of STARS.entries()) {
    ctx.globalAlpha = star.a * (0.75 + 0.25 * Math.sin(t / 700 + i * 2.4));
    ctx.beginPath();
    ctx.arc(star.x * w, star.y * m.lip, (star.r * h) / 1080, 0, 7);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = unit(0.1 + 0.62 * heat);
  laySky(ctx, m, w, 1, 1, m.tall * 0.05 * Math.sin(t / 5000));
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;

  // The ground trembles, and only the ground. From here on in the mountain's own pixels.
  const shake = 0.0045 * minute + 0.012 * kick + 0.016 * burst;
  const sx = m.tall * shake * (Math.sin(t / 17) + Math.sin(t / 26 + 1)) * 0.6;
  const sy = m.tall * shake * (Math.sin(t / 21 + 2) + Math.sin(t / 15)) * 0.5;
  ctx.save();
  ctx.translate(m.x + sx, m.lip + sy);
  ctx.scale(m.across, m.down);
  const both = ABOVE + TALL;
  ctx.drawImage(ground(), 0, 0, 2 * SIDE, both, -SIDE, -ABOVE, 2 * SIDE, both);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = unit(0.22 + 0.75 * heat);
  ctx.drawImage(ground(), 0, both, 2 * SIDE, both, -SIDE, -ABOVE, 2 * SIDE, both);
  // The cracks burn as far up as the lava has come, with a soft end.
  const lit = scratch('cracks', VEINS.w, VEINS.h);
  if (lit) {
    const reach = ABOVE + TALL * (1 - level * 1.04);
    const up = lit.createLinearGradient(0, reach - TALL * 0.07, 0, reach + TALL * 0.07);
    up.addColorStop(0, 'rgba(0, 0, 0, 0)');
    up.addColorStop(1, 'rgba(0, 0, 0, 1)');
    lit.fillStyle = up;
    lit.fillRect(0, 0, VEINS.w, VEINS.h);
    lit.globalCompositeOperation = 'source-in';
    lit.drawImage(veins(), 0, 0);
    ctx.globalAlpha = unit(0.74 + 0.18 * Math.sin(t / 900) + 0.3 * kick);
    ctx.drawImage(lit.canvas, -VEINS.w / 2, -ABOVE);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  const pool = smooth(between(level, 0.62, 0.95));
  shaft(ctx, t, level, heat, pool);
  ctx.globalAlpha = pool;
  ctx.fillStyle = molten(ctx, MOUTH * 1.1, Math.sin(t / 1900) * MOUTH * 0.2, t * 0.003);
  ctx.beginPath();
  ctx.ellipse(0, DEEP * 0.12, MOUTH * 0.88, DEEP * 0.66, 0, 0, 7);
  ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = unit(0.2 + 0.4 * heat);
  ctx.drawImage(light('#ff7a20'), -MOUTH * 1.2, -DEEP * 1.4, MOUTH * 2.4, DEEP * 2.8);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  // Rivulets from the last minute on; rivers at zero.
  WAYS.forEach((way, i) => {
    const first =
      left === null ? 0 : between(left, 46_000 - 5500 * ((i * 5) % 6), 4000) * (0.3 + 0.26 * chance(i, 61));
    const flood = past === null ? 0 : settle(between(past, 120 + 170 * ((i * 5) % 6), 2700));
    const wide = MOUTH * mix(0.05, 0.2 + 0.1 * chance(i, 62), past === null ? 0 : settle(past / 1100));
    stream(ctx, way, past === null ? first : Math.max(first, flood), wide, t, unit(0.6 + 0.5 * heat));
  });
  ctx.restore();
  // The scene goes to nothing at its sides: never a hard edge, in a corner or over what is up.
  ctx.globalCompositeOperation = 'destination-out';
  for (const from of [0, w]) {
    const ink = ctx.createLinearGradient(from, 0, Math.abs(from - w * 0.14), 0);
    for (let k = 0; k <= 4; k++) ink.addColorStop(k / 4, `rgba(0, 0, 0, ${String(1 - smooth(k / 4))})`);
    ctx.fillStyle = ink;
    ctx.fillRect(from === 0 ? 0 : w * 0.86, 0, w * 0.14 + 1, h);
  }
  ctx.globalCompositeOperation = 'source-over';

  smoke(ctx, f, m, heat, kick, past);
  // It simmers, more as the end comes near; each of the last ten seconds throws a gout; zero throws it all.
  const u = m.tall / 340;
  // It begins little by little: drops already in the air would be there all at once.
  const simmers = left === null || past !== null ? 1 : smooth(between(minute, 0.004, 0.05));
  if (simmers > 0)
    for (const half of [0, 1]) {
      const run = t / 1300 + half / 2;
      thrown(ctx, m, h, (run % 1) * 1300, {
        many: Math.round(8 + 16 * minute),
        over: 420,
        high: h * (0.05 + 0.1 * minute),
        lean: 0.5,
        apart: 0,
        size: 5 * u,
        salt: Math.floor(run) * 2 + half + 40,
        seen: simmers,
      });
    }
  // Each gout until its last drop is down, those of the last seconds after zero too.
  const thrownLast = last ?? (past === null ? null : 0);
  if (thrownLast !== null)
    for (const back of [2, 1, 0]) {
      const n = thrownLast + back;
      const ms = (last === null ? (past ?? 0) : age) + back * 1000;
      if (n > 10 || n < 1 || ms > 3200) continue;
      const p = (11 - n) / 10;
      const gout = { high: h * (0.24 + 0.48 * p), lean: 0.95 - 0.4 * p, apart: 0.08 };
      thrown(ctx, m, h, ms, {
        ...gout,
        many: Math.round(60 + 60 * p),
        over: 170,
        size: (6.5 + 3 * p) * u,
        salt: n,
      });
      thrown(ctx, m, h, ms, {
        ...gout,
        many: Math.round(40 + 50 * p),
        over: 900,
        high: gout.high * 0.7,
        size: 5 * u,
        salt: n + 80,
      });
    }
  if (past !== null && past < END_MS) {
    const apart = f.text === '' ? 0.3 : 0.08;
    const seen = 1 - smooth(between(past, 2500, END_MS));
    thrown(ctx, m, h, past, {
      many: 420,
      over: 1700,
      high: h * 0.98,
      lean: 0.72,
      apart,
      size: 10 * u,
      salt: 20,
      seen,
    });
    thrown(ctx, m, h, past, {
      many: 34,
      over: 1100,
      high: h * 0.9,
      lean: 0.6,
      apart: apart + 0.06,
      size: 17 * u,
      salt: 21,
      seen,
      rocks: true,
    });
  }
  embers(ctx, f, m, 0.55 + 0.45 * minute, past);
  const metal = metalFor(f, MOLTEN);
  const n = f.numbers;
  const cast: Casting = {
    metal,
    round: 0.075,
    deep: 0.05,
    sides: [tone(metal[4], -0.3), '#f08024'],
    under: FIRE,
    hot: '#fff4d6',
    poured: 0.42,
  };
  castTime(ctx, f, cast, 0.2 + 0.62 * heat, {
    usual: [n, n.y, n.y + n.h * 0.72],
    // Clear of a label, in a corner too, where the numbers stand close under it.
    large: [n, Math.max(n.y - n.h * 0.22, h * 0.185), n.y + n.h * 0.73],
    back: 1000,
  });
};
