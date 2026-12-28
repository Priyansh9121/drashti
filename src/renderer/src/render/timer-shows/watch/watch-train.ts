import type { ShowFrame } from '../frame';
import { settle, smooth, unit } from '../kit';

/*
 * The movement of Grand watch (alpha.31; laid out as our render of alpha.32 has it): its wheels, where they stand so that
 * their teeth mesh, and the one beat that drives them and the hand of the seconds. One unit is about a millimetre, the
 * middle of the watch at 0, twelve towards +y; a turn is counted against the clock, as the render counts it.
 */

const TURN = 2 * Math.PI;
/** Ticks a second: a watch's own six. */
export const BEAT = 6;
/** The size of a tooth: every wheel of the movement has teeth of one size. */
export const MODULE = 0.15;

export type Part = 'gold' | 'steel' | 'rose';
interface Wheel {
  teeth: number;
  /** Its spokes: after each of them it looks the same, so their number goes evenly into its teeth. */
  spokes: number;
}
export const WHEELS: Record<Part, Wheel> = {
  gold: { teeth: 72, spokes: 6 },
  steel: { teeth: 36, spokes: 4 },
  rose: { teeth: 55, spokes: 5 },
};
/** The escape wheel lets three teeth go in a second: half of one with each tick. */
export const ESCAPE = { x: -5.35, y: -5.6, teeth: 15, spokes: 5 } as const;

interface Standing {
  part: Part;
  x: number;
  y: number;
  /** Its turning, in turns of the seconds' wheel, and where it stands at zero so that its teeth mesh. */
  pace: number;
  from: number;
}
/** Three wheels that mesh, from the first one's place and the way to each next one. */
function train(x: number, y: number, ways: readonly [number, number], pace: number): Standing[] {
  const run: Standing[] = [{ part: 'gold', x, y, pace, from: 0 }];
  (['steel', 'rose'] as const).forEach((part, i) => {
    const before = run[i];
    if (!before) return;
    const way = ((ways[i] ?? 0) / 180) * Math.PI;
    const [a, b] = [WHEELS[before.part].teeth, WHEELS[part].teeth];
    const far = ((a + b) / 2) * MODULE;
    run.push({
      part,
      x: before.x + far * Math.cos(way),
      y: before.y + far * Math.sin(way),
      pace: (-before.pace * a) / b,
      // A tooth of the one stands in the gap of the other, on the line between them.
      from: way + Math.PI + Math.PI / b - ((before.from - way) * a) / b,
    });
  });
  return run;
}
export const TRAINS = [...train(-8.7, 4.1, [-98, -80], 0.5), ...train(8.5, -3, [84, 150], -0.5)];

/** How far a wheel has turned with so many seconds left. */
export const turnOf = ({ from, pace }: Pick<Standing, 'from' | 'pace'>, sec: number): number =>
  from + (sec / 60) * TURN * pace;
/** The same for the escape wheel. */
export const escapeOf = (sec: number): number => ((-sec * BEAT) / ESCAPE.teeth / 2) * TURN;

/** A jump from 0 to 1 in the first tenth of a second, a little too far and back. */
const jump = (s: number): number =>
  s >= 0.3 ? 1 : s < 0.09 ? smooth(s / 0.09) * 1.07 : 1 + 0.07 * (1 - smooth(unit((s - 0.09) / 0.2)));

/** The seconds left as the movement has them: in ticks, and in whole seconds for the last ten. */
export function shown(f: ShowFrame): number {
  if (f.past !== null) return 1 - jump(f.past / 1000);
  // A clock and a count up go on without an end, a turn a minute.
  const left = f.left === null ? 60 - (f.counted ?? f.t) / 1000 : f.left / 1000;
  if (f.left !== null && left <= 10) {
    const n = Math.ceil(left);
    return n === 10 || !Number.isFinite(f.since) ? n : n + 1 - jump(n - left);
  }
  const tick = Math.ceil(left * BEAT);
  // Let go at once, and then it settles: from a slow start it would come late.
  return (tick - settle(unit((tick - left * BEAT) / 0.5))) / BEAT;
}
