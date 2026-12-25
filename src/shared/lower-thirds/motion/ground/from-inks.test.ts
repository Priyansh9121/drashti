import { describe, expect, it } from 'vitest';
import { sampleLtContext29, sampleLtFromBox29 } from '../kit/conformance';
import { ltMotion29, type LtMotion29, type LtMotionFrame29, type LtNode29 } from '../kit/contract';
import '../kit/index';

/*
 * sc-ltv2 (M29-OWNER-LOOK D4): the parts of a takeover that stand for the outgoing lower third are drawn in the
 * outgoing look. A part that is only the outgoing one is drawn in a from ink; a part that morphs from the outgoing
 * one into this item's own takes the outgoing look's share of its colour with its shape (fromInk 1 -> 0).
 */

const motion = (id: string): LtMotion29 => {
  const found = ltMotion29(id);
  if (!found) throw new Error(`not registered: ${id}`);
  return found;
};
const fromCtx = sampleLtContext29({ from: sampleLtFromBox29() });
const share = (frame: LtMotionFrame29, id: string) => frame.nodes?.find((n) => n.id === id)?.fromInk;
const ids = (scene: readonly LtNode29[], pattern: RegExp) =>
  scene.filter((n) => pattern.test(n.id)).map((n) => n.id);
const inkOf = (scene: readonly LtNode29[], id: string) => {
  const node = scene.find((n) => n.id === id);
  return [node?.fill, node?.stroke];
};

/** Parts that are only the outgoing lower third: their scene inks. */
const OUTGOING: Readonly<Record<string, Readonly<Record<string, readonly [unknown, unknown]>>>> = {
  'swap-roll': {
    'from-ground': ['fromGround', undefined],
    'leaf-out-up': ['fromText', undefined],
    'leaf-out-down': ['fromText', undefined],
  },
  'plate-iris': { 'from-ground': ['fromGround', undefined] },
};

/** Parts that morph from the outgoing one into this item's own, in Bold, with the sample outgoing band. */
const MORPHS: Readonly<Record<string, (scene: readonly LtNode29[]) => readonly string[]>> = {
  'corner-fill': () => ['p1'],
  'split-meet': () => ['nameGround', 'roleGround'],
  'split-cross': () => ['p2'],
  'tab-flip': () => ['p0'],
  'word-cascade-up': (scene) => scene.filter((n) => n.id.startsWith('step-')).map((n) => n.id),
  'plate-breath': () => ['contour'],
  'plate-slant': () => ['p0-fill', 'p1-fill', 'p2-fill', 'p0', 'p1', 'p2'],
  // The sample outgoing band has the name's five graphemes, as many as this band's: every cell morphs.
  'hairline-type': () => ['p0', 'p1-0', 'p1-1', 'p1-2', 'p1-3', 'p1-4'],
  'underline-ink': () => ['ink'],
  'type-caret': () => ['p1'],
  'card-lift': () => ['elevation'],
  'name-first': () => ['contour'],
  'split-stagger': () => ['p2'],
  'tab-stack': () => ['p0'],
  'sidebar-glint': () => ['p0', 'p1'],
  'sidebar-push': () => ['p0'],
  'corner-close': () => ['p2'],
  'glint-edge': (scene) => ids(scene, /^p0-\d+$/u),
  'underline-dual': () => ['p0'],
  'glint-twice': () => ['p0'],
  'word-cascade-fade': () => ['p1', 'p2'],
  'type-both': () => ['p2'],
  'word-cascade-settle': (scene) => ids(scene, /^p1-\d+$/u),
  'plate-drop': () => ['p0-point'],
  'swap-cross': (scene) => ['p0', 'p0-seg-0', 'p0-seg-1', ...ids(scene, /^p1-\d+$/u)],
  'swap-slide': () => ['p2'],
  'ticker-in': (scene) => ids(scene, /^p[01]-\d+$/u),
  'beam-gl': () => ['p0-top', 'p0-front', 'p1', 'p2'],
  'gold-thread': () => ['p2', 'p0-depth', 'p0-front', 'p1'],
  'letter-spread': (scene) => ids(scene, /^p[01]-\d+-[lr]$/u),
  // The six whose takeover pins the lead let change (D4 extended): each the JSON's shared.* part.
  'ribbon-gl': (scene) => scene.map((n) => n.id),
  'gold-sparks': (scene) => ['p0', ...ids(scene, /^p1-\d+$/u)],
  'particles-gl': (scene) => ids(scene, /^p[01]-\d+$/u),
  'plate-shutter': () => ['p1'],
  'ribbon-wave': (scene) => [...ids(scene, /^p0-\d+$/u), 'p1'],
  'ticker-band': () => ['p0'],
};

/** Morphs that say their share only while they are on screen: off screen they keep their last paint. */
const SAID_ON_SCREEN = new Set(['type-caret']);

describe('outgoing parts in the outgoing look (D4)', () => {
  for (const [id, nodes] of Object.entries(OUTGOING))
    it(`${id}: its outgoing-only parts are drawn in the from inks, and only they`, () => {
      const m = motion(id);
      const scene = m.scene(sampleLtContext29());
      for (const [node, inks] of Object.entries(nodes)) expect(inkOf(scene, node), node).toEqual(inks);
      const from = scene.filter((n) => [n.fill, n.stroke].some((ink) => String(ink).startsWith('from')));
      expect(from.map((n) => n.id).sort()).toEqual(Object.keys(nodes).sort());
      // Gone, or never on screen after the takeover.
      const end = m.frame('takeover', m.takeoverMs, fromCtx);
      for (const node of Object.keys(nodes))
        expect(end.nodes?.find((n) => n.id === node)?.opacity ?? 0, node).toBeLessThan(0.15);
      const still = m.frame('still', 0, sampleLtContext29());
      for (const node of Object.keys(nodes))
        expect(still.nodes?.find((n) => n.id === node)?.opacity, node).toBe(0);
    });

  for (const [id, pick] of Object.entries(MORPHS))
    it(`${id}: its morphing parts start in the outgoing look and end in their own`, () => {
      const m = motion(id);
      const nodes = pick(m.scene(sampleLtContext29()));
      expect(nodes.length).toBeGreaterThan(0);
      const at = [0, 0.1, 0.25, 0.5, 0.75, 1].map((k) => m.frame('takeover', m.takeoverMs * k, fromCtx));
      const onScreen = (frame: LtMotionFrame29, node: string) =>
        (frame.nodes?.find((n) => n.id === node)?.opacity ?? 0) > 0;
      for (const node of nodes) {
        // A morph that says its share only on screen is checked where it is on screen.
        const said = SAID_ON_SCREEN.has(id) ? at.filter((frame) => onScreen(frame, node)) : at;
        const shares = said.map((frame) => share(frame, node));
        expect(shares.length, `${node} on screen`).toBeGreaterThan(1);
        expect(shares[0], `${node} at 0`).toBe(1);
        if (SAID_ON_SCREEN.has(id)) {
          const end = at[at.length - 1];
          if (!end) throw new Error('no end frame');
          if (onScreen(end, node)) expect(share(end, node), `${node} at the end`).toBe(0);
          else expect(share(end, node), `${node} unsaid off screen at the end`).toBeUndefined();
        } else expect(shares[shares.length - 1], `${node} at the end`).toBe(0);
        for (let i = 1; i < shares.length; i++)
          expect(shares[i] ?? Number.NaN, `${node} never goes back`).toBeLessThanOrEqual(
            shares[i - 1] ?? Number.NaN,
          );
      }
      // The scene's own inks stay (a morph only says its share each takeover frame).
      expect(
        m
          .scene(sampleLtContext29())
          .filter((n) => [n.fill, n.stroke].some((ink) => String(ink).startsWith('from'))),
      ).toEqual([]);
      // Calm and Reduced end in the item's own look too.
      for (const more of [{ movement: 'calm' as const }, { reduced: true }]) {
        const c = sampleLtContext29({ ...more, from: sampleLtFromBox29() });
        const end = m.frame('takeover', m.takeoverMs, c);
        for (const node of nodes) expect(share(end, node) ?? 0, `${node} ${JSON.stringify(more)}`).toBe(0);
      }
      // No other phase says a share.
      for (const phase of ['in', 'out', 'still'] as const)
        if (m.owns.includes(phase))
          for (const ms of [0, 200, 400])
            for (const node of m.frame(phase, ms, sampleLtContext29()).nodes ?? [])
              expect(node.fromInk, `${phase} ${node.id}`).toBeUndefined();
    });

  it('a part that is the incoming one from its start never takes the outgoing look', () => {
    // split-cross's grounds grow from the outgoing rects but fade in as the incoming grounds.
    const start = motion('split-cross').frame('takeover', 0, fromCtx);
    expect(share(start, 'p0')).toBeUndefined();
    expect(share(start, 'p1')).toBeUndefined();
    // hairline-type's cells past the outgoing graphemes are revealed as its own (an outgoing name of three).
    const band = sampleLtFromBox29();
    const three = {
      ...band,
      lines: band.lines.map((line) => ({ ...line, graphemes: line.graphemes.slice(0, 3) })),
    };
    const cells = motion('hairline-type').frame('takeover', 0, sampleLtContext29({ from: three }));
    expect([0, 1, 2, 3, 4].map((i) => share(cells, `p1-${String(i)}`))).toEqual([1, 1, 1, 0, 0]);
    // The JSON's to.* parts of the six: drawn, faded or opened as the incoming's own, never given a share.
    for (const [id, node] of [
      ['gold-sparks', 'p2'],
      ['particles-gl', 'p2'],
      ['plate-shutter', 'p0'],
      ['plate-shutter', 'p2'],
      ['plate-shutter', 'p1-light'],
      ['ribbon-wave', 'p2'],
    ] as const) {
      const m = motion(id);
      for (const k of [0, 0.25, 0.5, 1]) {
        const paint = m.frame('takeover', m.takeoverMs * k, fromCtx).nodes?.find((n) => n.id === node);
        expect(paint, `${id} ${node} painted`).toBeDefined();
        expect(paint?.fromInk, `${id} ${node}`).toBeUndefined();
      }
    }
  });
});
