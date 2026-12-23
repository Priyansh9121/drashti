import { castBox, castOf, type Casting, lay } from './cast';
import type { DrawShow, ShowFrame } from './frame';
import { between, cells, chance, light, type Metal, metalFor, mix, settle, smooth, tone, unit } from './kit';
import { type Laid, mountain } from './mountain';
import { type Ctx, embers, FIRE, molten, shaft, smoke, stream, surge, thrown } from './volcano-fire';

/*
 * A volcano under the time (alpha.31): lava rises in its open shaft as the time runs out, the ground trembles in the last
 * minute, each of the last ten seconds throws a gout of it higher, and at zero it erupts in molten gold, then lies still
 * under a rain of embers. Everything lights everything: `heat` is the crater's light, on the rock, the smoke, the clouds
 * and the underside of the numbers.
 */

const MOLTEN: Metal = ['#fff4cc', '#ffc94a', '#ee9a1e', '#b4600c', '#4e2004'];

/** The numbers: each comes up out of the fire white hot and cools to gold; the last ten land alone and large. */
function numbers(ctx: Ctx, f: ShowFrame, heat: number, last: number | null): void {
  const { numbers: n } = f;
  const metal = metalFor(f, MOLTEN);
  const c: Casting = {
    metal,
    round: 0.075,
    deep: 0.05,
    sides: [tone(metal[4], -0.3), '#f08024'],
    under: FIRE,
    poured: 0.42,
  };
  const draw = (
    cell: ReturnType<typeof cells>[number],
    ch: string,
    a: number,
    white: number,
    size: number,
    up: number,
  ) => {
    if (a <= 0 || ch === ' ' || ch === '') return;
    const cast = castOf(f, ch, cell, c);
    ctx.globalAlpha = a;
    lay(ctx, cast.body, cell, size, up);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a * unit(0.2 + 0.62 * heat);
    lay(ctx, cast.under, cell, size, up);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = a * white;
    if (white > 0.01) lay(ctx, cast.hot, cell, size, up);
    ctx.globalAlpha = 1;
  };
  const come = smooth(unit(f.since / 130));
  const white = (1 - unit(f.since / 440)) ** 1.5;
  const usual = castBox(n, n.y, n.y + n.h * 0.72);
  const large = castBox(n, n.y - n.h * 0.22, n.y + n.h * 0.73);
  if (last !== null) {
    const beat = (text: string, a: number, hot: number, size: number): void => {
      for (const cell of cells({ ...f, text }, large)) draw(cell, cell.ch, a, hot, size, 0);
    };
    if (f.since < 200 && last < 10)
      beat(String(last + 1), 1 - smooth(unit(f.since / 170)), 0, 1 + f.since / 700);
    beat(String(last), come, white * 0.9, 1 + 0.3 * (1 - settle(f.since / 260)));
    return;
  }
  if (f.past !== null && f.past < 260)
    for (const cell of cells({ ...f, text: '1' }, large))
      draw(cell, '1', 1 - smooth(f.past / 260), 0.8 * smooth(f.past / 260), 1 + f.past / 420, 0);
  // At zero the mountain has the picture to itself for a second; then the time stands there again.
  const back = f.past === null ? 1 : smooth(between(f.past, 1000, 1600));
  for (const cell of cells(f, usual)) {
    const moves = cell.changed && (f.past === null || f.past > 1000);
    if (moves && f.since < 200)
      draw(cell, cell.was, 1 - smooth(unit(f.since / 170)), 0, 1, cell.h * 0.12 * settle(f.since / 200));
    const up = moves ? -cell.h * 0.14 * (1 - settle(f.since / 280)) : 0;
    draw(cell, cell.ch, (moves ? come : 1) * back, moves ? white * 0.85 : 0, 1, Math.abs(up) < 0.4 ? 0 : up);
  }
}

export const volcano: DrawShow = (ctx, f) => {
  const { w, h, t, left, past } = f;
  const m = mountain(w, h, f.numbers.y + f.numbers.h * 0.85);
  const last = left !== null && left > 0 && left <= 10_000 ? Math.ceil(left / 1000) : null;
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

  const over = ({ picture, x, y }: Laid, a: number): void => {
    ctx.globalAlpha = unit(a);
    ctx.drawImage(picture, x, y);
    ctx.globalAlpha = 1;
  };
  over(m.night, 1);
  ctx.globalCompositeOperation = 'lighter';
  over({ ...m.fire, x: m.fire.x + Math.round(m.tall * 0.05 * Math.sin(t / 5000)) }, 0.1 + 0.62 * heat);
  ctx.globalCompositeOperation = 'source-over';

  // The ground trembles, and only the ground: by whole pixels, so that its pictures stay sharp.
  const shake = m.tall * (0.0045 * minute + 0.012 * kick + 0.016 * burst);
  const sx = Math.round(shake * (Math.sin(t / 17) + Math.sin(t / 26 + 1)) * 0.6);
  const sy = Math.round(shake * (Math.sin(t / 21 + 2) + Math.sin(t / 15)) * 0.5);
  ctx.save();
  ctx.translate(sx, sy);
  over(m.ground, 1);
  ctx.globalCompositeOperation = 'lighter';
  over(m.glow, 0.22 + 0.75 * heat);
  // The cracks burn as far up as the lava has come, with a soft end.
  const reach = Math.round(mix(h, m.lip, level * 1.04));
  const step = Math.ceil(m.tall * 0.02);
  const alive = 0.74 + 0.18 * Math.sin(t / 900) + 0.3 * kick;
  for (let k = 0; k <= 6; k++) {
    const from = Math.max(m.veins.y, reach + step * (k - 3));
    const long = (k === 6 ? h : from + step) - from;
    ctx.globalAlpha = unit((alive * (k + 1)) / 7);
    const { picture, x, y } = m.veins;
    if (long > 0) ctx.drawImage(picture, 0, from - y, picture.width, long, x, from, picture.width, long);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  const pool = smooth(between(level, 0.62, 0.95));
  shaft(ctx, m, t, level, heat, pool);
  ctx.globalAlpha = pool;
  ctx.fillStyle = molten(ctx, m.mouth * 1.1, m.x + Math.sin(t / 1900) * m.mouth * 0.2, m.lip + t * 0.004);
  ctx.beginPath();
  ctx.ellipse(m.x, m.lip + m.deep * 0.12, m.mouth * 0.88, m.deep * 0.66, 0, 0, 7);
  ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = unit(0.2 + 0.4 * heat);
  ctx.drawImage(light('#ff7a20'), m.x - m.mouth * 1.2, m.lip - m.deep * 1.4, m.mouth * 2.4, m.deep * 2.8);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  // Rivulets from the last minute on; rivers at zero.
  m.ways.forEach((way, i) => {
    const first =
      left === null ? 0 : between(left, 46_000 - 5500 * ((i * 5) % 6), 4000) * (0.3 + 0.26 * chance(i, 61));
    const flood = past === null ? 0 : settle(between(past, 120 + 170 * ((i * 5) % 6), 2700));
    const wide = m.mouth * mix(0.05, 0.2 + 0.1 * chance(i, 62), past === null ? 0 : settle(past / 1100));
    stream(ctx, m, way, past === null ? first : Math.max(first, flood), wide, t, unit(0.6 + 0.5 * heat));
  });
  ctx.restore();

  smoke(ctx, f, m, heat, kick, past);
  // It simmers, more as the end comes near; each of the last ten seconds throws a gout; zero throws it all.
  const u = m.tall / 340;
  if (minute > 0.02 || left === null || past !== null)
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
      });
    }
  if (last !== null)
    for (const [n, ms] of [
      [last + 1, age + 1000],
      [last, age],
    ] as const) {
      const p = (11 - n) / 10;
      if (n > 10) continue;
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
  if (past !== null && past < 4200) {
    const apart = f.text === '' ? 0.3 : 0.08;
    thrown(ctx, m, h, past + 1000, {
      many: 120,
      over: 170,
      high: h * 0.72,
      lean: 0.55,
      apart: 0.08,
      size: 9.5 * u,
      salt: 1,
    });
    thrown(ctx, m, h, past, {
      many: 420,
      over: 1700,
      high: h * 0.98,
      lean: 0.72,
      apart,
      size: 10 * u,
      salt: 20,
    });
    thrown(ctx, m, h, past, {
      many: 34,
      over: 1100,
      high: h * 0.9,
      lean: 0.6,
      apart: apart + 0.06,
      size: 17 * u,
      salt: 21,
      rocks: true,
    });
  }
  embers(ctx, f, m, 0.55 + 0.45 * minute, past);
  numbers(ctx, f, heat, last);
};
