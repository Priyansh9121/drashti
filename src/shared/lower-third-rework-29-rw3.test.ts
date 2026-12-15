import { describe, expect, it } from 'vitest';
import { lowerThirdFadeEase } from './lower-third-29-frame';
import {
  reworkDesignRw3,
  reworkPartIds,
  reworkPhaseLengthMs,
  reworkSnapshot29,
  REWORK_IDS_RW3_29,
  sampleReworkTrack29,
} from './lower-third-rework-29-rw3';
import type { ReworkPhase29 } from './lower-third-rework-types-29-rw3';

function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('missing');
  return value;
}
type Row = readonly [ReworkPhase29, string, string, number, number];
// Expected values are copied from LT-ANIMATION-REWORKS-29.json (sha f3513cf1...), start / mid-keyframe / end per item.
const CASES: Record<string, readonly Row[]> = {
  'word-cascade-settle': [
    ['in', 'p0', 'scaleX', 0, 0],
    ['in', 'p0', 'scaleX', 180, 1],
    ['in', 'p1[*word]', 'scaleY', 40, 0],
    ['in', 'p1[*word]', 'scaleY', 340, 1],
    ['in', 'p2[*word]', 'translateYpx', 80, -12],
    ['in', 'p2[*word]', 'translateYpx', 480, 0],
    ['in', 'name', 'opacity', 240, 0],
    ['in', 'name', 'opacity', 500, 1],
    ['in', 'role', 'opacity', 560, 1],
    ['out', 'p1[*word]', 'dashDetach', 260, 1],
    ['out', 'p2[*word]', 'opacity', 140, 1],
    ['out', 'p2[*word]', 'opacity', 420, 0],
    ['out', 'p0', 'opacity', 420, 0],
    ['takeover', 'shared.connectors', 'endpointMorph', 360, 1],
    ['takeover', 'to.words', 'opacity', 560, 1],
    ['loop', 'p0+p1', 'contourHighlight', 0, 0],
    ['loop', 'p0+p1', 'contourHighlight', 6000, 1],
    ['loop', 'p0+p1', 'contourHighlight', 12000, 0],
    ['loop', 'p0+p1', 'opacity', 6000, 0.18],
  ],
  'letter-drop': [
    ['in', 'p0[*grapheme]', 'opacity', 0, 0],
    ['in', 'p0[*grapheme]', 'opacity', 180, 1],
    ['in', 'p0[*grapheme]', 'opacity', 500, 0],
    ['in', 'p1[*grapheme]', 'dotToCell', 80, 0],
    ['in', 'p1[*grapheme]', 'dotToCell', 500, 1],
    ['in', 'p2', 'drawProgress', 260, 0],
    ['in', 'p2', 'drawProgress', 500, 1],
    ['out', 'p1[*grapheme]', 'cellToDot', 280, 1],
    ['out', 'p0[*grapheme]', 'opacity', 160, 1],
    ['out', 'p0[*grapheme]', 'opacity', 420, 0],
    ['takeover', 'shared.cells', 'graphemeContourMorph', 360, 1],
    ['takeover', 'to.p1[*grapheme]', 'opacity', 300, 1],
    ['loop', 'p1[*grapheme].edge', 'relayProgress', 6000, 1],
    ['loop', 'p1[*grapheme].edge', 'opacity', 0, 0.08],
    ['loop', 'p1[*grapheme].edge', 'opacity', 6000, 0.18],
  ],
  'type-both': [
    ['in', 'p0', 'pressProgress', 0, 0],
    ['in', 'p0', 'pressProgress', 130, 0.7],
    ['in', 'p0', 'pressProgress', 280, 1],
    ['in', 'p1', 'pressProgress', 260, 0.7],
    ['in', 'p1', 'pressProgress', 420, 1],
    ['in', 'p2', 'opacity', 0, 0.3],
    ['in', 'p2', 'opacity', 420, 0.08],
    ['out', 'p2', 'translateXpx', 280, 12],
    ['out', 'p2', 'translateYpx', 280, 8],
    ['out', 'p0+p1', 'blockErase', 100, 0],
    ['out', 'p0+p1', 'blockErase', 420, 1],
    ['takeover', 'shared.depth', 'boundsMorph', 280, 1],
    ['takeover', 'to.p0+p1', 'pressProgress', 340, 1],
    ['loop', 'p2.edge', 'highlightProgress', 6000, 1],
    ['loop', 'p2.edge', 'opacity', 6000, 0.16],
  ],
  'ticker-in': [
    ['in', 'p0[*word]', 'rotateXdeg', 0, -70],
    ['in', 'p0[*word]', 'rotateXdeg', 220, 0],
    ['in', 'p1[*word]', 'rotateXdeg', 100, 70],
    ['in', 'p1[*word]', 'rotateXdeg', 380, 0],
    ['in', 'p2', 'opacity', 0, 0],
    ['in', 'p2', 'opacity', 300, 1],
    ['out', 'p0[*word]', 'scaleY', 80, 1],
    ['out', 'p0[*word]', 'scaleY', 300, 0],
    ['out', 'p1[*word]', 'translateYpx', 300, 10],
    ['out', 'p2', 'scaleX', 180, 1],
    ['out', 'p2', 'scaleX', 420, 0],
    ['takeover', 'shared.seams', 'wordBoundsMorph', 300, 1],
    ['takeover', 'to.p0[*word]', 'rotateXdeg', 0, -40],
    ['takeover', 'to.p1[*word]', 'rotateXdeg', 80, 40],
    ['takeover', 'to.p1[*word]', 'rotateXdeg', 340, 0],
    ['loop', 'p2', 'highlightProgress', 6000, 1],
    ['loop', 'p2', 'opacity', 12000, 0.1],
  ],
  'swap-slide': [
    ['in', 'p0', 'scaleY', 0, 0],
    ['in', 'p0', 'scaleY', 240, 1],
    ['in', 'p1', 'scaleX', 120, 0],
    ['in', 'p1', 'scaleX', 420, 1],
    ['in', 'p2', 'opacity', 200, 0],
    ['in', 'p2', 'opacity', 460, 1],
    ['out', 'p2', 'jointSplit', 220, 1],
    ['out', 'p0', 'eraseProgress', 100, 0],
    ['out', 'p0', 'eraseProgress', 340, 1],
    ['out', 'p1', 'eraseProgress', 180, 0],
    ['out', 'p1', 'eraseProgress', 420, 1],
    ['takeover', 'shared.joint', 'boundsMorph', 280, 1],
    ['takeover', 'to.p0+p1', 'drawProgress', 420, 1],
    ['loop', 'p0+p1', 'branchProgress', 6000, 1],
    ['loop', 'p2', 'opacity', 0, 0.1],
    ['loop', 'p2', 'opacity', 6000, 0.18],
  ],
};

describe('rework designs rw3 (LT-ANIMATION-REWORKS-29)', () => {
  it('holds exactly the five assigned items', () => {
    expect([...REWORK_IDS_RW3_29]).toEqual(Object.keys(CASES));
  });
  for (const [id, rows] of Object.entries(CASES)) {
    describe(id, () => {
      const design = reworkDesignRw3(id);
      it('keeps authored phase lengths, parts and text rules', () => {
        expect(design?.in.durationMs).toBe(700);
        expect(design?.out.durationMs).toBe(420);
        expect(design?.takeover.durationMs).toBe(600);
        expect(design?.loop.durationMs).toBe(12000);
        expect(design?.parts).toHaveLength(3);
        expect(design?.maxTravelPx1080).toBe(24);
        expect(design?.readableByMs).toBe(560);
      });
      it.each(rows)('%s %s %s @%ims = %f', (phase, target, property, ms, expected) => {
        const track = design?.[phase].tracks.find((t) => t.target === target && t.property === property);
        expect(track).toBeDefined();
        expect(sampleReworkTrack29(must(track), ms)).toBeCloseTo(expected, 9);
        expect(reworkSnapshot29(must(design), phase, ms).get(`${target}|${property}`)).toBeCloseTo(
          expected,
          9,
        );
      });
      it('eases inside a segment and holds outside the keyframes', () => {
        const track = must(
          must(design).in.tracks.find((t) => t.property === 'opacity' && t.target === 'name'),
        );
        expect(sampleReworkTrack29(track, -50)).toBe(0);
        expect(sampleReworkTrack29(track, 9999)).toBe(1);
        const mid = sampleReworkTrack29(track, 370);
        expect(mid).toBeCloseTo(lowerThirdFadeEase(0.5), 9);
        expect(mid).toBeGreaterThan(0);
        expect(mid).toBeLessThan(1);
      });
      it('Calm uses its own lengths and moves only word faces; Reduced yields nothing', () => {
        expect(reworkPhaseLengthMs(must(design), 'in', 'calm')).toBe(250);
        expect(reworkPhaseLengthMs(must(design), 'out', 'calm')).toBe(180);
        const calm = reworkSnapshot29(must(design), 'in', 250, 'calm');
        expect([...calm.keys()].sort()).toEqual(['name|opacity', 'role|opacity']);
        expect(calm.get('name|opacity')).toBe(1);
        expect(reworkSnapshot29(must(design), 'in', 100, 'reduced').size).toBe(0);
        expect(reworkSnapshot29(must(design), 'loop', 6000, 'calm').size).toBe(0);
        expect(reworkPhaseLengthMs(must(design), 'loop', 'reduced')).toBe(0);
      });
    });
  }
  it('maps tracks to bare part ids', () => {
    expect(reworkPartIds('p0+p1')).toEqual(['p0', 'p1']);
    expect(reworkPartIds('to.p1[*grapheme]')).toEqual(['p1']);
    expect(reworkPartIds('p1[*grapheme].edge')).toEqual(['p1']);
    expect(reworkPartIds('shared.joint')).toEqual([]);
    expect(reworkPartIds('from.words')).toEqual([]);
  });
});
