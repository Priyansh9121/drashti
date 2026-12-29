import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { between, mix, quietLabel, resting, smooth, unit } from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import around from '../rendered-pictures/watch/around.webp';
import lit from '../rendered-pictures/watch/lit.webp';
import mask from '../rendered-pictures/watch/mask.webp';
import parts from '../rendered-pictures/watch/parts.webp';
import under from '../rendered-pictures/watch/under.webp';
import whole from '../rendered-pictures/watch/whole.webp';
import { Watch, type WatchSeen } from './watch-gl';
import { BEAT, ESCAPE, escapeOf, shown, TRAINS, turnOf } from './watch-train';

/*
 * Grand watch (alpha.31; our own render since alpha.32): the open works of a fine watch, close up. Its wheels have true
 * teeth: they mesh, and turn at the ratios of their teeth, all driven by one beat of six ticks a second; so does the hand
 * of the seconds. A thread of light grows round the ring with the time that is over. In the last ten seconds the whole
 * movement holds its breath and makes one clean jump a second; at zero both hands meet at twelve, the thread closes, a
 * light runs once round the gold rim, and the watch stands still.
 */
const chip = oneChip('watch', () => new Watch());
const ART = art('watch', { whole, under, lit, mask, parts, around }, chip, ['whole', 'around']);

const TURN = 2 * Math.PI;
/** The picture, in the points everything here is told in, and its width for its height. */
const [WIDE, HIGH] = [1920, 1080];
const SHAPE = WIDE / HIGH;
/** What stands round about it: so much of its width to either side, and of its height above. */
const [BESIDE, ABOVE] = [0.36, 0.62];
/** The middle of the great dark bridge, where the time stands. */
const [TIME_X, TIME_Y] = [938, 482];
/** What lies behind words that come. */
const hush = '#08080b';

/** The part of the picture that is seen, in shares of it; a screen of another shape sees more of the bench about it. */
export function watchFrom(w: number, h: number): readonly [x: number, y: number, w: number, h: number] {
  const s = w / h / SHAPE;
  // A wide screen sees more beside the watch, a narrow one more of the bench above it, and always all of its near side.
  const across = s >= 1 ? Math.min(s ** 0.77, 1 + 2 * BESIDE) : Math.max(0.5, s ** 0.6);
  const up = across / s;
  const x = s >= 1 ? 0.5 - across / 2 : Math.max(0, Math.min(1 - across, TIME_X / WIDE - across / 2));
  return [x, s >= 1 ? 0 : Math.max(-ABOVE, 1 - up), across, up];
}
/** A place of the picture, on the screen. */
const placed = (f: ShowFrame, x: number, y: number, w: number, h: number): Box => {
  const [left, top, across, up] = watchFrom(f.w, f.h);
  const [sx, sy] = [f.w / (across * WIDE), f.h / (up * HIGH)];
  return { x: (x - left * WIDE) * sx, y: (y - top * HIGH) * sy, w: w * sx, h: h * sy };
};
/** The time stands on the great bridge. */
export const watchTime = (f: ShowFrame): Box => placed(f, TIME_X - 385, TIME_Y - 125, 770, 250);
/** Each of the last numbers stands there too, larger. */
export const watchNumber = (f: ShowFrame): Box => placed(f, TIME_X - 300, TIME_Y - 142, 600, 284);

/** The lamps of the render, as a hand's polished face mirrors them: where each stands, how strong and how wide it is seen, its colour. */
const LAMPS = [
  [-25, 17, 25, 6, 0.0123, 1, 0.86, 0.68],
  [-9, 34, 34, 0.5, 0.074, 1, 0.88, 0.74],
  [-28, 26, 13, 1.25, 0.074, 1, 0.82, 0.6],
  [-4, -37, 32, 0.8, 0.061, 1, 0.86, 0.7],
  [27, 21, 5, 0.4, 0.061, 0.55, 0.72, 1],
] as const;
/** Where the render's eye is, and how far out a hand is looked at. */
const EYE = [-1.574, -28.191, 37.351] as const;
const OUT = 8;
const [GOLD, STEEL] = [
  [0.95, 0.6, 0.235],
  [0.78, 0.79, 0.81],
] as const;

const seen: WatchSeen = {
  wheels: new Float32Array(24),
  swing: 0,
  fast: 0,
  hands: new Float32Array(4),
  faces: new Float32Array(12),
  over: 0,
  warm: 0,
  step: 0,
  ran: 0,
  head: 0,
  strong: 0,
  stays: 0,
  lamp: 0,
};
/** The light on both faces of a hand that points to (x, y), each leaning by `lean`. */
function faces(
  at: number,
  x: number,
  y: number,
  lean: number,
  metal: readonly [number, number, number],
): void {
  const [px, py, pz] = [OUT * x, OUT * y, 2.2];
  let [ex, ey, ez] = [px - EYE[0], py - EYE[1], pz - EYE[2]];
  const far = Math.hypot(ex, ey, ez);
  [ex, ey, ez] = [ex / far, ey / far, ez / far];
  for (const side of [0, 1]) {
    const s = side === 0 ? Math.sin(lean) : -Math.sin(lean);
    const [nx, ny, nz] = [-y * s, x * s, Math.cos(lean)];
    // The eye's way to it, thrown back by the face.
    const by = 2 * (ex * nx + ey * ny + ez * nz);
    const [rx, ry, rz] = [ex - by * nx, ey - by * ny, ez - by * nz];
    const o = at + 3 * side;
    seen.faces[o] = seen.faces[o + 1] = seen.faces[o + 2] = 0.07;
    for (const lamp of LAMPS) {
      const [lx, ly, lz] = [lamp[0] - px, lamp[1] - py, lamp[2] - pz];
      const like = (rx * lx + ry * ly + rz * lz) / Math.hypot(lx, ly, lz);
      const light = lamp[3] * Math.exp((like - 1) / lamp[4]);
      seen.faces[o] = (seen.faces[o] ?? 0) + light * lamp[5];
      seen.faces[o + 1] = (seen.faces[o + 1] ?? 0) + light * lamp[6];
      seen.faces[o + 2] = (seen.faces[o + 2] ?? 0) + light * lamp[7];
    }
    // Very bright metal goes white.
    for (let k = 0; k < 3; k++)
      seen.faces[o + k] = 1 - Math.exp(-2.4 * (seen.faces[o + k] ?? 0) * (metal[k] ?? 1));
    const [most, white] = [seen.faces[o] ?? 0, 0.9 * (seen.faces[o + 1] ?? 0) ** 2];
    for (let k = 0; k < 3; k++) seen.faces[o + k] = mix(seen.faces[o + k] ?? 0, most * (1 - 0.08 * k), white);
  }
}

/** The minutes a count up has counted, or a clock shows; a countdown's go with its seconds. */
const minutesOf = (f: ShowFrame, sec: number): number =>
  f.left !== null
    ? -sec / 60
    : f.counted !== null
      ? f.counted / 60_000
      : Number(/:(\d\d)/u.exec(f.text)?.[1] ?? 0);

/** What is seen at a moment: always the same object, filled anew. */
export function watchView(f: ShowFrame): WatchSeen {
  const sec = shown(f);
  const past = f.past === null ? null : resting(f.past);
  // A wheel's outline: gold, steel, rose, the escape wheel's. The rose wheel of the near side is nowhere in sight.
  let i = 0;
  for (const one of TRAINS) {
    if (one.part === 'rose' && one.x < 0) continue;
    seen.wheels[i++] = one.x;
    seen.wheels[i++] = one.y;
    seen.wheels[i++] = turnOf(one, sec) % TURN;
    seen.wheels[i++] = one.part === 'gold' ? 0 : one.part === 'steel' ? 1 : 2;
  }
  seen.wheels[i++] = ESCAPE.x;
  seen.wheels[i++] = ESCAPE.y;
  seen.wheels[i++] = escapeOf(sec) % TURN;
  seen.wheels[i] = 3;
  // The balance swings on with every tick, and comes to rest after zero.
  const beat = ((f.left ?? f.counted ?? f.t) / 1000) * BEAT * Math.PI;
  const wide = 2 * (past === null ? 1 : 1 - smooth(unit(past / 2200)));
  seen.swing = wide * Math.sin(beat);
  seen.fast = Math.abs(wide * Math.cos(beat)) * BEAT * Math.PI * 0.006;
  const [minutes, seconds] = [(minutesOf(f, sec) / 60) * TURN, (-sec / 60) * TURN];
  const [mx, my, sx, sy] = [Math.sin(minutes), Math.cos(minutes), Math.sin(seconds), Math.cos(seconds)];
  seen.hands[0] = mx;
  seen.hands[1] = my;
  seen.hands[2] = sx;
  seen.hands[3] = sy;
  faces(0, mx, my, 0.51, GOLD);
  faces(6, sx, sy, 0.76, STEEL);
  seen.over = past !== null ? 1 : f.left === null ? 0 : 1 - f.share;
  seen.warm = f.left === null ? 0 : smooth(1 - between(f.left, 10_000, 60_000));
  const last = f.left !== null && f.left <= 10_000 && past === null && Number.isFinite(f.since);
  seen.step = last
    ? smooth(unit(f.since / 90)) * Math.exp(-f.since / 330) * (1 - unit((f.since - 600) / 400))
    : 0;
  seen.ran = last ? smooth(unit(f.since / 800)) : 0;
  const run = past === null ? 0 : smooth(between(past, 60, 1650));
  seen.head = run;
  seen.strong = past === null ? 0 : smooth(unit(past / 220)) * (1 - smooth(between(past, 1450, 2500)));
  seen.stays = past === null ? 0 : smooth(between(past, 700, 2600));
  seen.lamp = Math.sin(f.t / 9000);
  return seen;
}

/** Grand watch: works whose wheels mesh, hands that meet at twelve, a light round the gold rim. */
export const watch: DrawShow = (ctx, f) => {
  const own = chip.here();
  if (own?.draw(f.w, f.h, watchFrom(f.w, f.h), watchView(f))) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // At rest both hands stand at twelve.
    const { width, height } = ART.around;
    const [side, high] = [width / 2, (height * 540) / 763];
    const [left, right, above] = [
      placed(f, -BESIDE * WIDE, 0, BESIDE * WIDE, HIGH),
      placed(f, WIDE, 0, BESIDE * WIDE, HIGH),
      placed(f, 0, -ABOVE * HIGH, WIDE, ABOVE * HIGH),
    ];
    ctx.drawImage(ART.around, 0, 0, side, high, left.x, left.y, left.w + 1, left.h);
    ctx.drawImage(ART.around, side, 0, side, high, right.x - 1, right.y, right.w + 1, right.h);
    ctx.drawImage(ART.around, 0, high, width, height - high, above.x, above.y, above.w, above.h + 1);
    const at = placed(f, 0, 0, WIDE, HIGH);
    ctx.drawImage(ART.whole, at.x, at.y, at.w, at.h);
  }
  // Above a tall screen's watch the bench is dark by itself.
  quietLabel(ctx, f, 0.85 / watchFrom(f.w, f.h)[3] ** 2.5);
  if (f.message) drawQuiet(ctx, f, hush, 0.92 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, watchTime(f), watchNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};
