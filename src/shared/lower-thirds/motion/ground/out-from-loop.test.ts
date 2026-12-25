import { describe, expect, it } from 'vitest';
import '../kit/index';
import { ltMotion29, ltOutContext29, type LtMotion29, type LtMotionFrame29 } from '../kit/contract';
import { sampleLtContext29 } from '../kit/conformance';
import { ltOutFromLoop29 } from './out-from-loop';

const ctx = sampleLtContext29();
const motion = (id: string): LtMotion29 => {
  const found = ltMotion29(id);
  if (!found) throw new Error(`not registered: ${id}`);
  return found;
};
const node = (frame: LtMotionFrame29, id: string) => frame.nodes?.find((n) => n.id === id);

/**
 * A three-node item: its loop slides a dot right and brightens it; its out fades the dot from the landed pose, and an
 * overlay copy that the still keeps hidden takes over at the out's first frame (a hand-over the loop never moves). A
 * halo in the dot's part has a dash the loop never moves, written differently in the out (the same solid line).
 */
const dot: LtMotion29 = ltOutFromLoop29({
  id: 'out-from-loop-dot',
  kind: 'rework',
  sha256: '00000000',
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: 100,
  outMs: 400,
  takeoverMs: 100,
  loopMs: 1000,
  scene: () => [
    { id: 'dot', part: 'p0', kind: 'dot', fill: 'accent', rest: { cx: 0, cy: 10, r: 2, opacity: 1 } },
    { id: 'halo', part: 'p0', kind: 'path', fill: 'accent', rest: { d: 'M0 0 L10 0', opacity: 1 } },
    {
      id: 'copy',
      part: 'p1',
      kind: 'rect',
      fill: 'ground',
      rest: { x: 0, y: 0, width: 10, height: 10, opacity: 0 },
    },
  ],
  frame: (phase, ms) => {
    const at = ms % 1000;
    if (phase === 'still')
      return {
        nodes: [
          {
            id: 'dot',
            cx: at,
            cy: 10,
            opacity: 0.2 + at / 2000,
            transform: `translate(${String(at)}px, 0px)`,
          },
          { id: 'halo', dashArray: '1 0', opacity: 1 },
          { id: 'copy', opacity: 0 },
        ],
      };
    if (phase === 'out')
      return {
        nodes: [
          { id: 'dot', cx: 0, cy: 10, opacity: 1 - ms / 400, transform: 'translate(0px, 0px)' },
          { id: 'halo', dashArray: '0.2 0', opacity: 1 },
          { id: 'copy', opacity: 1 - ms / 400 },
        ],
      };
    return { nodes: [{ id: 'dot', cx: 0, cy: 10, opacity: 1, transform: 'translate(0px, 0px)' }] };
  },
});

describe('an out taken mid-loop starts from the live loop pose (ctx.loopMsAtOut)', () => {
  it('ltOutContext29 sets the still ms only for an out begun during the still', () => {
    expect(ltOutContext29(ctx, 2500).loopMsAtOut).toBe(2500);
    expect(ltOutContext29(ctx, 0).loopMsAtOut).toBe(0);
    expect(ltOutContext29(ctx, -40)).toBe(ctx);
    expect(ltOutContext29(ctx, Number.NaN)).toBe(ctx);
  });

  it('carries what the loop moves from its live pose and hands it back to the out by its end', () => {
    const at = ltOutContext29(ctx, 600);
    expect(node(dot.frame('out', 0, at), 'dot')).toEqual({
      id: 'dot',
      cx: 600,
      cy: 10,
      opacity: 0.5,
      transform: 'translate(600px, 0px)',
    });
    // Half way: the out's own value plus half the loop's difference.
    expect(node(dot.frame('out', 200, at), 'dot')).toEqual({
      id: 'dot',
      cx: 300,
      cy: 10,
      opacity: 0.25,
      transform: 'translate(300px, 0px)',
    });
    expect(dot.frame('out', 400, at)).toEqual(dot.frame('out', 400, ctx));
  });

  it('keeps a hand-over the loop never moves exactly as authored', () => {
    const at = ltOutContext29(ctx, 600);
    expect(node(dot.frame('out', 0, at), 'copy')).toEqual({ id: 'copy', opacity: 1 });
    expect(node(dot.frame('out', 200, at), 'copy')).toEqual({ id: 'copy', opacity: 0.5 });
  });

  it("keeps a value the loop never moves as the out's own, even in a part the loop moves", () => {
    for (const ms of [0, 200])
      expect(node(dot.frame('out', ms, ltOutContext29(ctx, 600)), 'halo')?.dashArray).toBe('0.2 0');
  });

  it('changes nothing without loopMsAtOut, in reduced motion, or in another phase', () => {
    for (const ms of [0, 100, 399])
      expect(dot.frame('out', ms, { ...ctx, reduced: true, loopMsAtOut: 600 })).toEqual(
        dot.frame('out', ms, { ...ctx, reduced: true }),
      );
    expect(node(dot.frame('out', 0, ctx), 'dot')?.cx).toBe(0);
    expect(dot.frame('still', 600, ltOutContext29(ctx, 300))).toEqual(dot.frame('still', 600, ctx));
  });

  it('beam-gl: an out from mid-loop starts with the light where the loop had it (it snapped up to 1014 px)', () => {
    const beam = motion('beam-gl');
    const half = beam.loopMs / 2;
    const live = beam.frame('still', half, ctx);
    const first = beam.frame('out', 0, ltOutContext29(ctx, half));
    const lights = (live.nodes ?? []).filter((n) => n.id.includes('light'));
    expect(lights.length).toBeGreaterThan(0);
    for (const light of lights) expect(node(first, light.id)).toMatchObject(light);
    expect(beam.frame('out', beam.outMs, ltOutContext29(ctx, half))).toEqual(
      beam.frame('out', beam.outMs, ctx),
    );
  });

  it('plate-breath: the native accent leaves from its breath, not from rest', () => {
    const breath = motion('plate-breath');
    const quarter = breath.loopMs / 4;
    const live = breath.frame('still', quarter, ctx).native?.accent;
    const first = breath.frame('out', 0, ltOutContext29(ctx, quarter)).native?.accent;
    expect(live?.op).toBeDefined();
    expect(first?.op).toBe(live?.op);
  });

  it('glint-twice: the out shrinks the arc the loop had drawn (none at the loop wrap), not the landed full arc', () => {
    const glint = motion('glint-twice');
    for (const movement of ['bold', 'calm'] as const) {
      const at = sampleLtContext29({ movement });
      for (const still of [0, 3000, 7000])
        expect(glint.frame('out', 0, ltOutContext29(at, still)).nodes).toEqual(
          glint.frame('still', still, at).nodes,
        );
    }
    for (const ms of [0, 200, 419])
      expect(node(glint.frame('out', ms, ltOutContext29(ctx, 0)), 'p0')?.d).toBe('');
  });

  it('gold-thread: the light stays where the loop had it (its path gains a segment at a corner) and leaves nothing', () => {
    const thread = motion('gold-thread');
    for (const movement of ['bold', 'calm'] as const) {
      const at = sampleLtContext29({ movement });
      const outMs = movement === 'calm' ? 180 : thread.outMs;
      for (const still of [1500, 6000, 9000]) {
        const from = ltOutContext29(at, still);
        expect(node(thread.frame('out', 0, from), 'p0-light')).toEqual(
          node(thread.frame('still', still, at), 'p0-light'),
        );
        const end = node(thread.frame('out', outMs - 0.01, from), 'p0-light');
        expect(end?.d === 'M0 0' || (end?.opacity ?? 0) < 1e-3).toBe(true);
      }
    }
  });
});
