/** Test helpers shared by the three rw3a item tests (not imported by production code). */
import type { LtBox29, LtMotionContext29, LtMotionFrame29, LtNodeFrame29 } from './contract';
import { sampleLtBox29, sampleLtContext29 } from './conformance';

export const node = (f: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const hit = f.nodes?.find((n) => n.id === id);
  if (!hit) throw new Error(`no node ${id}`);
  return hit;
};
/** An outgoing band: the same lines, shifted 40px right, one word fewer on the name line. */
export function outgoingBox(): LtBox29 {
  const b = sampleLtBox29();
  const shift = (r: { x: number; y: number; width: number; height: number }) => ({ ...r, x: r.x + 40 });
  return {
    ...b,
    lines: b.lines.map((l, i) => ({
      rect: shift(l.rect),
      words: (i === 0 ? l.words.slice(0, 1) : l.words).map(shift),
      graphemes: (i === 0 ? l.graphemes.slice(0, 3) : l.graphemes).map(shift),
    })),
  };
}
export const ctxOf = (more: Partial<LtMotionContext29> = {}) => sampleLtContext29(more);
