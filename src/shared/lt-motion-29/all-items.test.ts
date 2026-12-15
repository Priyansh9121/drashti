/**
 * The blanket gate: every registered lower-third motion, through the one registry the view uses (./index), holds
 * the contract in bold, calm and reduced, and on every edge band (edge-boxes.ts), not only the one sample band.
 */
import { describe, expect, it } from 'vitest';
import type { LtBox29, LtMotion29, LtMotionContext29 } from './contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from './conformance';
import {
  ltEdgeCases29,
  ltEdgeContexts29,
  ltEdgeProblems29,
  ltEdgeTimes29,
  type LtEdgeCase29,
} from './edge-boxes';
import { ltMotion29, ltMotionIds29 } from './index';

/** The 25 item ids of LT-ANIMATION-REWORKS-29.json (sha256 f3513cf1…), in file order. */
const REWORK_IDS = [
  'hairline-type',
  'tab-stack',
  'split-stagger',
  'sidebar-push',
  'sidebar-glint',
  'corner-close',
  'underline-dual',
  'glint-edge',
  'glint-twice',
  'word-cascade-fade',
  'word-cascade-settle',
  'letter-drop',
  'type-both',
  'ticker-in',
  'swap-slide',
  'swap-cross',
  'plate-shutter',
  'plate-slant',
  'plate-drop',
  'gold-sparks',
  'ribbon-gl',
  'beam-gl',
  'ribbon-wave',
  'gold-thread',
  'particles-gl',
];

/** The 23 item ids of LT-ANIMATION-LIFECYCLES-29.json (sha256 4814054a…), in file order. */
const LIFECYCLE_IDS = [
  'hairline-centre',
  'double-hairline',
  'ribbon-left',
  'ribbon-unfold',
  'tab-pop-slide',
  'tab-flip',
  'split-meet',
  'split-cross',
  'sidebar-rise',
  'corner-brackets',
  'corner-fill',
  'underline-sweep',
  'underline-ink',
  'word-cascade-up',
  'letter-rise',
  'letter-spread',
  'type-caret',
  'ticker-band',
  'swap-roll',
  'plate-iris',
  'plate-breath',
  'card-lift',
  'name-first',
];

function item(id: string): LtMotion29 {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(`not registered: ${id}`);
  return motion;
}

/**
 * One set of band objects for every item, on purpose: the view keeps one band object while its measure is unchanged
 * (sameLtBox29), so an item that caches by band must not see another item's entries.
 */
const EDGES = ltEdgeCases29();

function edge(name: string): LtEdgeCase29 {
  const found = EDGES.find((e) => e.name === name);
  if (!found) throw new Error(`no edge band: ${name}`);
  return found;
}

/** Every owned phase's frames at the gate's sample points, as one string. */
const framesOf = (motion: LtMotion29, ctx: LtMotionContext29) =>
  JSON.stringify(
    motion.owns.map((phase) => ltEdgeTimes29(motion, phase, ctx).map((ms) => motion.frame(phase, ms, ctx))),
  );

describe('lt-motion-29: the edge bands', () => {
  it('are the shapes they are named for', () => {
    const sample = sampleLtBox29();
    const shape = (box: LtBox29) => box.lines.map((line) => line.words.length);
    expect(shape(edge('name only').box)).toEqual([2]);
    expect(shape(edge('one short word').box)).toEqual([1]);
    expect(edge('one short word').box.lines[0]?.graphemes).toHaveLength(2);
    expect(shape(edge('one short word on each line').box)).toEqual([1, 1]);
    expect(shape(edge('long ten-word Gujarati name').box)).toEqual([10, 2]);
    expect(shape(edge('Latin only').box)).toEqual([2, 3]);
    for (const px of [0.5, 2]) {
      const box = edge(`px ${String(px)}`).box;
      expect([box.px, box.width, box.height]).toEqual([px, sample.width * px, sample.height * px]);
      expect(box.lines[0]?.rect).toEqual({ x: 48 * px, y: 24 * px, width: 420 * px, height: 92 * px });
    }
    for (const [name, bigger] of [
      ['from a bigger band', true],
      ['from a smaller band', false],
    ] as const) {
      const { box, from } = edge(name);
      expect(box).toEqual(sample);
      expect(from && from.width > box.width && from.height > box.height).toBe(bigger);
      expect(from?.x).not.toBe(0);
      expect(from?.y).not.toBe(0);
      // its rects are already in the incoming band's pixels
      const k = (from?.width ?? 0) / sample.width;
      expect(from?.lines[0]?.rect.x).toBeCloseTo((from?.x ?? 0) + 48 * k, 9);
      expect(from?.lines[1]?.graphemes[0]?.y).toBeCloseTo((from?.y ?? 0) + 128 * k, 9);
    }
    for (const { box } of EDGES)
      for (const line of box.lines) {
        const right = line.rect.x + line.rect.width;
        expect(line.graphemes.at(-1)?.x).toBeLessThan(right);
        for (const word of line.words) expect(word.x + word.width).toBeLessThanOrEqual(right + 1e-9);
      }
  });
});

describe('lt-motion-29: every registered item', () => {
  it('shares no state with another item through one band', () => {
    const shared = sampleLtContext29();
    const ids = ltMotionIds29();
    for (const id of ids) framesOf(item(id), shared);
    const leaks = [...ids]
      .reverse()
      .filter((id) => framesOf(item(id), shared) !== framesOf(item(id), sampleLtContext29()));
    expect(leaks).toEqual([]);
  });

  it('registers exactly the reviewed 48, each as its own kind', () => {
    expect(REWORK_IDS).toHaveLength(25);
    expect(LIFECYCLE_IDS).toHaveLength(23);
    expect(ltMotionIds29()).toEqual([...REWORK_IDS, ...LIFECYCLE_IDS].sort());
    for (const id of REWORK_IDS) expect(item(id).kind, id).toBe('rework');
    for (const id of LIFECYCLE_IDS) expect(item(id).kind, id).toBe('lifecycle');
  });

  describe.each(ltMotionIds29())('%s', (id) => {
    it('conforms in bold, calm and reduced', () => {
      const motion = item(id);
      expect(motion.id).toBe(id);
      expect({
        bold: ltMotionProblems29(motion),
        calm: ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' })),
        reduced: ltMotionProblems29(motion, sampleLtContext29({ reduced: true })),
      }).toEqual({ bold: [], calm: [], reduced: [] });
    });

    it.each(EDGES.map((edge) => [edge.name, edge] as const))('holds on the edge band: %s', (_, edge) => {
      const motion = item(id);
      const [bold, calm, reduced] = ltEdgeContexts29(edge).map((ctx) => ltEdgeProblems29(motion, ctx));
      expect({ bold, calm, reduced }).toEqual({ bold: [], calm: [], reduced: [] });
    });
  });
});
