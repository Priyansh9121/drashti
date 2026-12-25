import { type Casting, castTime } from '../others/cast';
import type { Box, DrawShow, ShowFrame } from '../frame';
import {
  between,
  chance,
  glow,
  labelled,
  lastSecond,
  light,
  type Metal,
  metalFor,
  mix,
  settle,
  smooth,
  tone,
  unit,
} from '../kit';
import {
  ARM,
  armAt,
  ARMS,
  beam,
  dusk,
  FRAME,
  GAUGE,
  hillAt,
  LAMPS,
  PAD,
  padAt,
  rocketAt,
  STARS,
  TOWER,
  TOWER_FRAME,
  towerAt,
} from './launch-site';
import { fadeSides, scratch, shine } from '../others/matter';
import { type Ctx, flame, flightAt, LIT, powerAt, ready, type Site, steam, trail } from './rocket-flight';

/*
 * A rocket beside the time (alpha.31): it stands on its pad in the evening, white, gold and sapphire, while its fuel
 * climbs in the tower's glass. In the last ten seconds a lamp comes on with each, the arms let go one by one and the
 * engines light at three; at zero it climbs away on a curve and leaves gold among the stars.
 */

const POLISHED: Metal = ['#fffbe4', '#ffd768', '#f4b23a', '#c67c18', '#5a3208'];

/** Where things stand: beside each other in a wide picture, the rocket under the time in a tall one. */
function place(f: ShowFrame): {
  site: Site;
  time: Box;
  horizon: number;
  large: [number, number];
  back: number;
} {
  const { w, h, numbers: n } = f;
  if (w > h * 1.1) {
    const long = Math.round(Math.min(0.69 * h, 0.42 * w));
    const x = w - Math.max(0.5 * long, 0.193 * w);
    const from = 0.035 * w;
    return {
      site: { x, base: 0.885 * h, long },
      time: { x: from, w: x - 0.265 * long - from, y: n.y, h: n.h },
      horizon: 0.835 * h,
      // Never up into a label: it may have two lines.
      large: [labelled(f) ? n.y : n.y - 0.14 * n.h, n.y + 1.03 * n.h],
      back: 1400,
    };
  }
  const long = Math.round(Math.min(0.42 * h, 0.8 * w));
  const over = labelled(f) ? 0.26 * h : 0;
  return {
    site: { x: 0.46 * w, base: 0.915 * h, long },
    time: { x: n.x, w: n.w, y: Math.max(over, 0.285 * h - n.h / 2), h: n.h },
    horizon: 0.875 * h,
    large: [Math.max(over, 0.07 * h), 0.455 * h],
    // Its way goes through where the time stands.
    back: 2300,
  };
}

/** The evening: sky, stars, two lamps' beams crossing behind the rocket, low hills, and water that has the light in it. */
function evening(
  ctx: Ctx,
  f: ShowFrame,
  s: Site,
  horizon: number,
  power: number,
  beat: number,
  own: string,
): void {
  const { w, h, t } = f;
  const by = Math.sin(t / 9000) * w * 0.012;
  ctx.drawImage(dusk(), -w * 0.02 + by, 0, w * 1.04, horizon + 1);
  shine(ctx, STARS, w, horizon * 0.8, t);
  ctx.globalCompositeOperation = 'lighter';
  for (const [x, lean, hex] of [
    [-0.46, 0.17, '#bcd2ff'],
    [0.5, -0.2, '#ffe2b0'],
    [-0.4, 0.34, '#bcd2ff'],
  ] as const) {
    ctx.save();
    ctx.translate(s.x + x * s.long, s.base);
    ctx.rotate(lean + 0.035 * Math.sin(t / 4300 + x * 9));
    ctx.globalAlpha = 0.3 + 0.1 * beat;
    ctx.drawImage(beam(hex), -0.2 * s.long, -1.5 * s.long, 0.4 * s.long, 1.5 * s.long);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  // The last of the sun, behind the rocket.
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.5;
  ctx.drawImage(light('#ff9c3a'), s.x - 0.42 * w, horizon - 0.2 * h, 0.84 * w, 0.4 * h);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  for (const [n, colour, high] of [
    [0, '#4b4f6a', 0.052],
    [1, '#1b2340', 0.034],
  ] as const) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, horizon + 2);
    for (let k = 0; k <= 60; k++)
      ctx.lineTo((k / 60) * w, horizon - high * h * unit(hillAt(k / 60, n) * 2 - 0.55));
    ctx.lineTo(w, horizon + 2);
    ctx.fill();
  }
  const sea = ctx.createLinearGradient(0, horizon, 0, h);
  sea.addColorStop(0, 'rgba(150, 110, 78, 0.96)');
  sea.addColorStop(0.2, 'rgba(52, 58, 92, 0.95)');
  sea.addColorStop(0.62, 'rgba(14, 22, 56, 0.92)');
  sea.addColorStop(1, 'rgba(6, 10, 30, 0)');
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizon, w, h - horizon);
  // The light on the water, line by line; under the time it is the time's own.
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 150; i++) {
    const deep = chance(i, 111) ** 1.4 * 0.86;
    const x = chance(i, 112) * w + Math.sin(t / 2300 + i) * w * 0.006;
    const wide = w * (0.006 + 0.028 * deep) * (0.5 + 1.1 * chance(i, 113) ** 2);
    const near = Math.exp(-(((x - s.x) / (0.5 * s.long)) ** 2));
    ctx.globalAlpha =
      (0.16 + 0.5 * unit(0.5 + 0.5 * Math.sin(t / (500 + 500 * chance(i, 114)) + i * 1.9)) ** 2) *
      (0.75 - 0.5 * deep) *
      (1 + near * power * 1.2);
    ctx.fillStyle = near * power > 0.3 ? '#ffab4c' : x < s.x - 0.3 * s.long && deep > 0.2 ? own : '#ffd296';
    ctx.beginPath();
    ctx.ellipse(
      x,
      horizon + deep * (h - horizon),
      wide,
      Math.max(0.6, h * (0.0007 + 0.0012 * deep)),
      0,
      0,
      7,
    );
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** The tower: its fuel climbing in the glass, its ten lamps, and the arms that hold the rocket until it is time. */
function tower(ctx: Ctx, f: ShowFrame, s: Site, clock: number, last: number | null, beat: number): void {
  const { t, left, past } = f;
  const L = s.long;
  const at = (y: number): number => s.base + (y - 1) * L;
  ctx.drawImage(towerAt(L), s.x + TOWER_FRAME.x * L, at(TOWER_FRAME.top));

  const full = left === null ? 0.56 + 0.03 * Math.sin(t / 5200) : 0.03 + 0.97 * (1 - unit(f.share));
  const level = past === null ? full : 1 - smooth(unit(past / 1500));
  const [x, r] = [s.x + GAUGE.x * L, GAUGE.r * L];
  const foot = at(GAUGE.foot);
  const high = (GAUGE.foot - GAUGE.top) * L * level;
  if (level > 0.004) {
    const fuel = ctx.createLinearGradient(x - r, 0, x + r, 0);
    for (const [k, colour] of ['#b8640e', '#ffb638', '#ffe08a', '#f29a22', '#8f4a08'].entries())
      fuel.addColorStop(k / 4, colour);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - r * 0.86, foot - high, r * 1.72, high);
    ctx.clip();
    ctx.fillStyle = fuel;
    ctx.fillRect(x - r, foot - high, 2 * r, high);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 16; i++) {
      const run = t / (2600 + 1500 * chance(i, 121)) + chance(i, 122);
      const n = Math.floor(run) * 16 + i;
      const size = r * (0.14 + 0.3 * chance(n, 123));
      ctx.globalAlpha = 0.75 * smooth(unit((1 - (run % 1)) * 6));
      ctx.drawImage(
        light('#ffdf9a'),
        x + (chance(n, 124) - 0.5) * r * 1.1 + Math.sin(run * 20) * r * 0.1 - size,
        foot - (run % 1) * high - size,
        2 * size,
        2 * size,
      );
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, '#ffae3c', x, foot - high, r * 4.4, 0.75 + 0.25 * beat);
    glow(ctx, '#ffae3c', x, foot - high / 2, r * 3, 0.12);
    ctx.fillStyle = '#fff3cc';
    ctx.fillRect(x - r * 0.86, foot - high - r * 0.07, r * 1.72, r * 0.16);
    ctx.globalCompositeOperation = 'source-over';
  }
  // The glass over it.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.fillRect(x - r * 0.62, at(GAUGE.top) + r * 0.6, r * 0.24, (GAUGE.foot - GAUGE.top) * L - r * 1.2);

  for (const [k, y] of ARMS.entries()) {
    const open = left === null ? 0 : smooth(between(clock, -9000 + 2000 * k, -8000 + 2000 * k));
    const wide = ARM.w * L * mix(1, 0.14, open);
    ctx.drawImage(armAt(L), s.x + (TOWER.x + 0.008) * L - wide, at(y) - (ARM.h * L) / 2, wide, ARM.h * L);
  }

  // Ten lamps up its side: one more is lit with each of the last ten seconds, and a light runs up past them.
  const lit = last === null ? (past === null ? 0 : 10) : 11 - last;
  for (let i = 0; i < 10; i++) {
    const y = at(mix(1, TOWER.top, (i + 0.5) / 10));
    const on = i < lit ? 1 : 0.22 + 0.2 * unit(1 - Math.abs(((t / 900) % 14) - i - 1));
    const fresh = i === lit - 1 ? beat : 0;
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, '#ffb040', s.x + TOWER.x * L, y, L * (0.026 + 0.03 * on + 0.03 * fresh), on);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = on === 1 ? '#fff0c4' : '#c98a34';
    ctx.beginPath();
    ctx.arc(s.x + TOWER.x * L, y, L * 0.0058, 0, 7);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'lighter';
  if (last !== null) {
    const p = unit((Number.isFinite(f.since) ? f.since : 300) / 760);
    glow(
      ctx,
      '#ffc860',
      s.x + (TOWER.x + TOWER.w / 2) * L,
      at(mix(0.98, TOWER.top, smooth(p))),
      0.13 * L,
      (1 - p) * 0.8,
    );
  }
  const wink = 0.35 + 0.65 * smooth(0.5 + 0.5 * Math.sin(t / 620));
  glow(ctx, '#ffb450', s.x + (TOWER.x + TOWER.w / 2) * L, at(TOWER_FRAME.top + 0.012), 0.05 * L, wink);
  ctx.globalCompositeOperation = 'source-over';
}

/** Sets the rocket's own place and lean, its tip above, and draws there. */
function aboard(ctx: Ctx, f: ShowFrame, s: Site, power: number, draw: (high: number) => void): void {
  const at = flightAt(f.past);
  if (at.y < -2.6) return;
  const shake = f.past === null ? 0.0022 * power * Math.sin(f.t / 13) : 0;
  ctx.save();
  // It leans about its nozzle.
  ctx.translate(s.x + (at.x + shake) * s.long, s.base + at.y * s.long);
  ctx.rotate(at.lean);
  ctx.translate(0, -s.long);
  draw(-at.y);
  ctx.restore();
}

/** The rocket, its engine's light on it, and a gleam that runs along it now and then. */
function ship(ctx: Ctx, f: ShowFrame, s: Site, power: number): void {
  const L = s.long;
  const [w, h] = [FRAME.w * L, FRAME.h * L];
  ctx.drawImage(rocketAt(L), -w / 2, -FRAME.top * L, w, h);
  ctx.globalCompositeOperation = 'lighter';
  if (power > 0.01) {
    ctx.globalAlpha = unit(power * (0.95 + 0.05 * Math.sin(f.t / 43)));
    ctx.drawImage(rocketAt(L, true), -w / 2, -FRAME.top * L, w, h);
  }
  const run = ((f.t + 5200) % 7000) / 1500;
  const shine = run < 1 ? scratch('gleam', w / 3, h / 3) : null;
  if (shine) {
    const y = (mix(1.15, -0.15, run) * h) / 3;
    const ink = shine.createLinearGradient(0, y - h * 0.035, w * 0.04, y + h * 0.035);
    ink.addColorStop(0, 'rgba(255, 255, 255, 0)');
    ink.addColorStop(0.5, 'rgba(255, 246, 220, 0.34)');
    ink.addColorStop(1, 'rgba(255, 255, 255, 0)');
    shine.fillStyle = ink;
    shine.fillRect(0, 0, w, h);
    shine.globalCompositeOperation = 'destination-in';
    shine.drawImage(rocketAt(L), 0, 0, w / 3, h / 3);
    ctx.globalAlpha = 1;
    ctx.drawImage(shine.canvas, -w / 2, -FRAME.top * L, w, h);
  }
}

/** Where its time stands. */
export const rocketTime = (f: ShowFrame): Box => place(f).time;

export const rocket: DrawShow = (ctx, f) => {
  const { w, h, t, left, past } = f;
  const { site: s, time, horizon, large, back } = place(f);
  const L = s.long;
  const last = lastSecond(f);
  /** From zero: before it below nothing, after it above. */
  const clock = past ?? (left === null ? -Infinity : -left);
  const age = Number.isFinite(f.since) ? f.since : 300;
  const beat = last === null ? 0 : age < 90 ? smooth(age / 90) : Math.exp(-(age - 90) / 300);
  const minute = left === null ? 0 : past === null ? smooth(between(left, 60_000, 11_000)) : 1;
  const flying = powerAt(clock);
  const high = -flightAt(past).y;
  /** Its fire's light on the ground: less as it climbs. */
  const power = flying * Math.exp(-high * 0.9);
  const metal = metalFor(f, POLISHED);

  if (minute > 0) ready(L);
  evening(ctx, f, s, horizon, power, beat, metal[1]);
  fadeSides(ctx, w, h, w * 0.13, w * 0.07);
  ctx.globalCompositeOperation = 'lighter';
  if (power > 0.01) {
    const breath = 1 + 0.03 * Math.sin(t / 47) + 0.02 * Math.sin(t / 73);
    glow(ctx, '#ff5f10', s.x, s.base - 0.02 * L, L * (0.5 + 0.55 * power) * breath, 0.5 * power);
  }
  ctx.globalCompositeOperation = 'source-over';
  tower(ctx, f, s, clock, last, beat);
  ctx.drawImage(padAt(L), s.x - (PAD.w / 2) * L, s.base + PAD.top * L);
  // Lamps along the pad's edge, one after the other.
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < LAMPS; i++) {
    const near = Math.abs(i - (LAMPS - 1) / 2);
    const on = 0.34 + 0.3 * minute + 0.36 * smooth(unit(1 - Math.abs(((t / 260) % 12) - near)));
    glow(ctx, '#ffc266', s.x + ((i / (LAMPS - 1)) * 0.94 - 0.47) * L, s.base + 0.05 * L, 0.026 * L, on);
  }
  if (clock > -LIT) glow(ctx, '#ffd9a0', s.x, s.base + 0.004 * L, 0.2 * L, power * 1.2);
  ctx.globalCompositeOperation = 'source-over';
  aboard(ctx, f, s, power, () => {
    flame(ctx, L, t, flying, 0.075);
    ship(ctx, f, s, flying);
  });
  steam(ctx, f, s, clock, minute, power);
  // The fire burns through its own smoke.
  ctx.globalCompositeOperation = 'lighter';
  if (power > 0.01) glow(ctx, '#ff6a16', s.x, s.base + 0.01 * L, L * (0.16 + 0.2 * power), 0.85 * power);
  ctx.globalCompositeOperation = 'source-over';
  aboard(ctx, f, s, power, (up) => {
    if (up > 0.004) flame(ctx, L, t, flying * smooth(unit(up * 12)), Math.min(0.72, 0.075 + up));
  });
  trail(ctx, f, s);

  const cast: Casting = {
    metal,
    round: 0.032,
    deep: 0.052,
    sides: ['#2a56c0', '#0a1540'],
    under: '#ff9a3c',
    edge: '#24427e',
    hot: '#fffaf0',
    poured: 0.14,
  };
  castTime(
    ctx,
    f,
    { ...cast, sides: f.warn === null ? cast.sides : [tone(metal[4], 0.1), tone(metal[4], -0.5)] },
    0.1 + 0.6 * settle(power),
    {
      usual: time,
      large: [time, ...large],
      back,
    },
  );
};
