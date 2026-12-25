/** Test helpers shared by the rw4 item tests (no test-runner import). */
import type { LtMotionFrame29, LtNodeFrame29 } from './contract';

export function nodeOf(frame: LtMotionFrame29, id: string): LtNodeFrame29 {
  const n = frame.nodes?.find((q) => q.id === id);
  if (!n) throw new Error(`no node ${id}`);
  return n;
}
export function ptsOf(points: string | undefined): [number, number][] {
  return (points ?? '')
    .split(' ')
    .filter(Boolean)
    .map((p) => {
      const [x = '0', y = '0'] = p.split(',');
      return [Number(x), Number(y)];
    });
}
/** Angle in degrees of the first edge (point 0 to point 1). */
export function edgeAngle(points: string | undefined): number {
  const [a, b] = ptsOf(points);
  if (!a || !b) return Number.NaN;
  return (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
}
