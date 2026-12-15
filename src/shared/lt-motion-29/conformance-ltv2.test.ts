import { describe, expect, it } from 'vitest';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29, sampleLtFromBox29 } from './conformance';
import {
  LT_FROM_INKS_29,
  ltMotion29,
  ltMotionIds29,
  type LtInk29,
  type LtMotion29,
  type LtMotionContext29,
} from './contract';
import './index';

/*
 * sc-ltv2: the conformance check knows the outgoing look's inks (M29-OWNER-LOOK D4) and samples a takeover from an
 * outgoing band laid out elsewhere (D3); all 48 items pass it.
 */

const base: LtMotion29 = {
  id: 'ltv2-conformance-item',
  kind: 'lifecycle',
  sha256: '4814054a',
  owns: ['still', 'takeover'],
  inMs: 0,
  outMs: 0,
  takeoverMs: 400,
  loopMs: 0,
  scene: () => [
    { id: 'from-plate', part: 'from.ground', kind: 'rect', fill: 'fromGround', rest: { opacity: 0 } },
    { id: 'shared', part: 'p0', kind: 'line', stroke: 'fromAccent', rest: { opacity: 1 } },
    { id: 'own', part: 'p1', kind: 'rect', fill: 'ground', rest: { opacity: 1 } },
  ],
  frame: (phase, ms, ctx) =>
    phase === 'takeover'
      ? {
          nodes: [
            { id: 'from-plate', opacity: 1 - ms / 400, width: ctx.from?.width ?? ctx.box.width },
            { id: 'shared', opacity: 1, fromInk: 1 - ms / 400 },
          ],
        }
      : { nodes: [{ id: 'own', opacity: 1 }] },
};

describe('the conformance check and the outgoing look inks', () => {
  it('passes an item that draws its outgoing parts in the from inks and ends in its own', () => {
    expect(ltMotionProblems29(base)).toEqual([]);
  });

  it('knows every ink, and only a takeover may draw in the outgoing look', () => {
    const scene =
      (fill: string): LtMotion29['scene'] =>
      () => [{ id: 'n', part: 'p0', kind: 'rect', fill: fill as LtInk29, rest: {} }];
    expect(ltMotionProblems29({ ...base, scene: scene('gold') })).toContain('scene.n.fill is no ink: gold');
    for (const ink of LT_FROM_INKS_29)
      expect(ltMotionProblems29({ ...base, owns: ['still'], scene: scene(ink) })).toContain(
        `scene.n.fill is ${ink} but the item draws no takeover`,
      );
  });

  it('fromInk: only for a node with a colour ink, only in a takeover, only 0..1', () => {
    const frame =
      (paint: Record<string, unknown>, phase: string): LtMotion29['frame'] =>
      (p) => ({ nodes: p === phase ? [{ id: 'own', ...paint }] : [] });
    // A node in its own ink may take a share of the outgoing look (a morph keeps its scene ink).
    expect(ltMotionProblems29({ ...base, frame: frame({ fromInk: 0 }, 'takeover') })).toEqual([]);
    const inkless: LtMotion29['scene'] = () => [
      { id: 'own', part: 'p0', kind: 'rect', fill: 'none', stroke: 'none', rest: {} },
    ];
    expect(
      ltMotionProblems29({ ...base, scene: inkless, frame: frame({ fromInk: 0 }, 'takeover') }),
    ).toContain('takeover@0 gives fromInk to own, which has no colour ink');
    expect(ltMotionProblems29({ ...base, frame: frame({ fromInk: 0 }, 'still') })).toContain(
      'still@0 gives fromInk to own outside a takeover',
    );
    const shared =
      (fromInk: number): LtMotion29['frame'] =>
      () => ({ nodes: [{ id: 'shared', opacity: 0, fromInk }] });
    expect(ltMotionProblems29({ ...base, frame: shared(1.5) })).toContain(
      'takeover@0 shared.fromInk is not in 0..1',
    );
  });

  it('a part still on screen when the takeover ends holds none of the outgoing look', () => {
    const problems = ltMotionProblems29({
      ...base,
      frame: (phase) => ({ nodes: phase === 'takeover' ? [{ id: 'shared', opacity: 1, fromInk: 0.2 }] : [] }),
    });
    expect(problems).toContain("takeover@400 ends with shared in the outgoing look's ink");
    expect(problems).toContain("takeover from@400 ends with shared in the outgoing look's ink");
    // A share given earlier holds: a part still on screen must be given 0 at the end.
    expect(
      ltMotionProblems29({
        ...base,
        frame: (phase, ms) => ({
          nodes:
            phase === 'takeover'
              ? [{ id: 'own', opacity: 1, ...(ms < 400 && { fromInk: 1 - ms / 400 }) }]
              : [],
        }),
      }),
    ).toContain("takeover@400 ends with own in the outgoing look's ink");
    // Gone by then, or not on screen after it: no problem.
    expect(
      ltMotionProblems29({
        ...base,
        frame: (phase) => ({
          nodes:
            phase === 'takeover'
              ? [{ id: 'shared', opacity: 1, fromInk: 0.2 }]
              : [{ id: 'shared', opacity: 0 }],
        }),
      }),
    ).toEqual([]);
    expect(
      ltMotionProblems29({
        ...base,
        frame: (phase, ms) => ({
          nodes: phase === 'takeover' ? [{ id: 'from-plate', opacity: ms === 400 ? 0 : 1, fromInk: 1 }] : [],
        }),
      }),
    ).toEqual([]);
  });

  it('samples a takeover from an outgoing band laid out elsewhere, its rects translated by its x and y', () => {
    const from = sampleLtFromBox29();
    const own = sampleLtBox29();
    expect(from).toMatchObject({ x: 160, y: -24, width: 820, height: 150, px: 1 });
    expect(from.lines).toHaveLength(1);
    expect(from.lines[0]?.rect).toEqual({ x: 208, y: 0, width: 420, height: 92 });
    expect(from.lines[0]?.graphemes).toHaveLength(own.lines[0]?.graphemes.length ?? -1);
    const seen: (LtMotionContext29['from'] | undefined)[] = [];
    ltMotionProblems29({
      ...base,
      frame: (phase, _ms, ctx) => {
        if (phase === 'takeover') seen.push(ctx.from);
        return {};
      },
    });
    expect(seen.filter((f) => f === undefined)).toHaveLength(10);
    expect(seen.filter((f) => f !== undefined)).toEqual(Array.from({ length: 10 }, () => from));
    // A context that already has its own ctx.from is sampled with it alone.
    seen.length = 0;
    ltMotionProblems29(
      {
        ...base,
        frame: (phase, _ms, ctx) => {
          if (phase === 'takeover') seen.push(ctx.from);
          return {};
        },
      },
      sampleLtContext29({ from: own }),
    );
    expect(seen).toEqual(Array.from({ length: 10 }, () => own));
  });

  it('all 48 reviewed items conform, in Bold and in Calm', () => {
    const ids = ltMotionIds29();
    expect(ids).toHaveLength(48);
    for (const id of ids) {
      const motion = ltMotion29(id);
      if (!motion) throw new Error(id);
      expect(ltMotionProblems29(motion), id).toEqual([]);
      expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' })), `${id} calm`).toEqual([]);
    }
  });
});
