import { describe, expect, it } from 'vitest';
import { ltMotion29, ltSample29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { LNA_LOOP_OPACITY_MAX } from '../kit/lifecycle-kit-lna';
import {
  mergedStrip,
  RELAY_LIGHT_LENGTH,
  STEP_CONNECTED_AT,
  STEP_MERGED_AT,
  STEP_PAD_X_PX1080,
  STEP_WORDS_GONE_AT,
  stepOrigin,
  wordCascadeUpMotion as motion,
  WORD_CASCADE_UP_OUT_KEYS,
  WORD_CASCADE_UP_TAKEOVER_KEYS,
  wordSteps,
} from './word-cascade-up';

const ctx = sampleLtContext29();
const node = (f: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const n = f.nodes?.find((x) => x.id === id);
  if (!n) throw new Error(`no node ${id}`);
  return n;
};
const steps = wordSteps(ctx.box);

describe('word-cascade-up lifecycle (LtMotion29)', () => {
  it('conforms and registers under its reviewed id with the item hash', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotion29('word-cascade-up')).toBe(motion);
    expect(motion.sha256).toBe('c998e656c3fa007d2971c4448f4c6e8c7a2fb4ef039177098128692749938aa3');
    expect(motion.owns).toEqual(['out', 'still', 'takeover']);
    expect([motion.inMs, motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([900, 420, 600, 12000]);
  });

  it('pins the JSON keyframes verbatim', () => {
    expect(WORD_CASCADE_UP_OUT_KEYS).toEqual([
      { atMs: 0, value: 0 },
      { atMs: 189, value: 0.7 },
      { atMs: 420, value: 1 },
    ]);
    expect(WORD_CASCADE_UP_TAKEOVER_KEYS).toEqual([
      { atMs: 0, value: 0 },
      { atMs: 270, value: 0.76 },
      { atMs: 600, value: 1 },
    ]);
  });

  it('has one ground step and one lower edge per measured whole word, hidden when landed', () => {
    expect(steps.map((s) => s.id)).toEqual(['0-0', '0-1', '1-0', '1-1']);
    expect(steps[0]?.rect).toEqual({ x: 48 - STEP_PAD_X_PX1080, y: 24, width: 250 + 20, height: 92 });
    const scene = motion.scene(ctx);
    expect(scene.map((n) => n.id)).toEqual([
      'step-0-0',
      'edge-0-0',
      'step-0-1',
      'edge-0-1',
      'step-1-0',
      'edge-1-0',
      'step-1-1',
      'edge-1-1',
    ]);
    expect(scene.every((n) => n.rest.opacity === 0)).toBe(true);
    expect(scene.find((n) => n.id === 'step-0-0')?.fill).toBe('ground');
  });

  it('out: words fade together, the plate recedes to the steps, the steps merge into one strip which clears', () => {
    const start = motion.frame('out', 0, ctx);
    expect(start.native?.panel?.op).toBe(1);
    expect(start.native?.name?.op).toBe(1);
    expect(node(start, 'step-0-0')).toMatchObject({ ...steps[0]?.rect, opacity: 1 });
    // 189 ms: the authored 0.7 = merged; every step is the one strip, still opaque; words and plate are gone.
    const strip = mergedStrip(steps, ctx.box);
    const mid = motion.frame('out', 189, ctx);
    for (const s of steps)
      expect(node(mid, `step-${s.id}`)).toMatchObject({
        x: strip.x,
        y: strip.y,
        width: strip.width,
        height: strip.height,
        opacity: 1,
      });
    expect(mid.native?.name?.op).toBe(0);
    expect(mid.native?.role?.op).toBe(0);
    expect(mid.native?.panel?.op).toBe(0);
    // Inside the merge the steps follow the authored track.
    const v = ltSample29(WORD_CASCADE_UP_OUT_KEYS, 60);
    const merge = Math.min(1, Math.max(0, (v - STEP_WORDS_GONE_AT) / (STEP_MERGED_AT - STEP_WORDS_GONE_AT)));
    const first = steps[0]?.rect ?? strip;
    expect(node(motion.frame('out', 60, ctx), 'step-0-0').height).toBeCloseTo(
      first.height + (strip.height - first.height) * merge,
      2,
    );
    const end = motion.frame('out', 420, ctx);
    for (const s of steps) expect(node(end, `step-${s.id}`).opacity).toBe(0);
    // Word positions never move: only opacity changes.
    expect(end.native?.name?.y ?? 0).toBe(0);
  });

  it('takeover: steps grow from the outgoing word cells to the incoming widths, then the plate fills in', () => {
    const base = sampleLtBox29();
    const name = base.lines[0];
    if (!name) throw new Error('sample has a name');
    // An outgoing name of three words.
    const from = {
      ...base,
      lines: [
        {
          ...name,
          words: [
            { x: 48, y: 24, width: 120, height: 92 },
            { x: 190, y: 24, width: 140, height: 92 },
            { x: 350, y: 24, width: 200, height: 92 },
          ],
        },
        ...base.lines.slice(1),
      ],
    };
    const t = sampleLtContext29({ from });
    const at = (ms: number) => motion.frame('takeover', ms, t);
    const first = steps[0];
    const second = steps[1];
    if (!first || !second) throw new Error('sample has two name words');
    // Two incoming name steps cover all three outgoing cells: [0] and [1, 2].
    expect(stepOrigin(first, steps, from)).toEqual({ x: 38, y: 24, width: 140, height: 92 });
    expect(stepOrigin(second, steps, from)).toEqual({ x: 180, y: 24, width: 380, height: 92 });
    expect(node(at(0), 'step-0-1')).toMatchObject({ x: 180, width: 380, opacity: 1 });
    expect(at(0).native?.panel?.op).toBe(0);
    // 270 ms: the authored 0.76 = connected to the incoming widths; the plate starts to fill beneath.
    expect(node(at(270), 'step-0-1')).toMatchObject({ x: second.rect.x, width: second.rect.width });
    expect(at(270).native?.panel?.op).toBe(0);
    const v = ltSample29(WORD_CASCADE_UP_TAKEOVER_KEYS, 450);
    expect(at(450).native?.panel?.op).toBeCloseTo((v - STEP_CONNECTED_AT) / (1 - STEP_CONNECTED_AT), 12);
    expect(at(600).native?.panel?.op).toBe(1);
    expect([at(300).fromWords, at(300).native?.name?.op]).toEqual([1, 0]);
    expect(at(560).native?.role?.op).toBe(1);
    expect(at(600).fromWords).toBe(0);
  });

  it('loop: a short light is relayed along the step edges, one edge at a time, within the dim maximum', () => {
    const at = (ms: number) => motion.frame('still', ms, ctx);
    const lit = (f: LtMotionFrame29) =>
      steps.filter((s) => (node(f, `edge-${s.id}`).opacity ?? 0) > 0).map((s) => s.id);
    expect(lit(at(0))).toEqual([]);
    for (const ms of [500, 1500, 2500, 4000, 8000]) expect(lit(at(ms)).length).toBeLessThanOrEqual(1);
    // Early in the loop the first name edge holds the light; the light sits on that edge only.
    const early = node(at(200), 'edge-0-0');
    expect(early.opacity ?? 0).toBeGreaterThan(0);
    expect(early.opacity ?? 0).toBeLessThanOrEqual(LNA_LOOP_OPACITY_MAX);
    expect(early.dashArray).toBe(`${String(RELAY_LIGHT_LENGTH)} 2`);
    expect(at(12000)).toEqual(at(0));
    for (const s of steps) expect(node(at(3000), `step-${s.id}`).opacity).toBe(0);
  });

  it('calm and reduced: calm crossfades in 250 ms; reduced cuts and never loops', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(motion.frame('takeover', 250, calm).native?.panel?.op).toBe(1);
    expect(motion.frame('takeover', 250, calm).fromWords).toBe(0);
    expect(motion.frame('out', 180, calm).native?.name?.op).toBe(0);
    const reduced = sampleLtContext29({ reduced: true });
    expect(motion.frame('takeover', 0, reduced).native?.name?.op).toBe(1);
    expect(motion.frame('takeover', 0, reduced).fromWords).toBe(0);
    expect(motion.frame('still', 3000, reduced)).toEqual(motion.frame('still', 0, reduced));
  });
});
