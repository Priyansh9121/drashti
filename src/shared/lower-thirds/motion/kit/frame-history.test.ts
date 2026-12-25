import { describe, expect, it } from 'vitest';
import './index';
import { ltMotion29, ltMotionIds29, type LtMotionContext29, type LtMotionPhase29 } from './contract';
import { sampleLtContext29 } from './conformance';

/*
 * frame() is a pure seek (contract.ts): same inputs, same output. The view keeps one measured band (ctx.box, the same
 * object while the words and look stay) for whatever item its lower third is drawn with, so an item's frames must not
 * depend on another item having been asked first with that band: a lower third whose animation is changed while it is
 * up (it keeps its time and its band) draws the new item exactly as a fresh one would.
 */
const lengthOf = (id: string, phase: LtMotionPhase29): number => {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(id);
  return phase === 'in'
    ? motion.inMs
    : phase === 'out'
      ? motion.outMs
      : phase === 'takeover'
        ? motion.takeoverMs
        : Math.max(1, motion.loopMs);
};

function frames(id: string, ctx: LtMotionContext29): string {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(id);
  const out: unknown[] = [];
  for (const phase of motion.owns)
    for (const share of [0, 0.25, 0.5, 0.75, 1])
      out.push(motion.frame(phase, lengthOf(id, phase) * share, ctx));
  return JSON.stringify(out);
}

describe('an item frame does not depend on another item asked before it with the same band', () => {
  it.each(ltMotionIds29().map((id) => [id] as const))('%s', (id) => {
    const fresh = frames(id, sampleLtContext29());
    // Every other item first, with one band object, as one lower third's view hands it on when its animation changes.
    const band = sampleLtContext29();
    for (const other of ltMotionIds29()) if (other !== id) frames(other, band);
    expect(frames(id, band)).toBe(fresh);
  });

  it('ribbon-left after corner-brackets on one band hides its own loop light in its out, never theirs', () => {
    const band = sampleLtContext29();
    frames('corner-brackets', band);
    const ribbon = ltMotion29('ribbon-left');
    if (!ribbon) throw new Error('ribbon-left');
    const out = (ribbon.frame('out', 0, band).nodes ?? []).map((node) => node.id);
    expect(out).toContain('edgeLight');
    expect(out).not.toContain('traceTl');
    const scene = new Set(ribbon.scene(band).map((node) => node.id));
    for (const phase of ribbon.owns)
      for (const node of ribbon.frame(phase, 100, band).nodes ?? []) expect(scene.has(node.id)).toBe(true);
  });
});
