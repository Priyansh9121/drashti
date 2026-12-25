import { describe, expect, it } from 'vitest';
import '../../../../../shared/lower-thirds/motion/kit';
import {
  sampleLtContext29,
  sampleLtFromBox29,
} from '../../../../../shared/lower-thirds/motion/kit/conformance';
import {
  ltMotion29,
  ltMotionIds29,
  ltOutContext29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNode29,
} from '../../../../../shared/lower-thirds/motion/kit/contract';
import {
  LT_MOTION_INKS_29,
  forgetLtPaint29,
  ltClipOnFillBox29,
  ltDrawnAs29,
  paintLtFrame29,
  type LtMotionTargets29,
  type LtPaintable29,
  type LtPaintStyle29,
} from './lt-motion-overlay-29';

/*
 * A188 (SC-RVSEAM finding 4): a frame gives only the fields it changes, and a node or field it does not give kept its
 * last paint, across a change of phase too: a field the in painted that the still does not give stayed as the in left
 * it, on the same retained node, and so on for every change of item, phase, movement or reduced flag. No item shows it
 * today (every such field is on a node the next phase hides, or equal to rest). The view now paints the nodes back to
 * rest at each such change (paintLtFrame29's `drawn`), so no item can; an out still starts from what is on screen.
 */

type Node = LtPaintable29 & {
  readonly attributes: Map<string, string>;
  readonly style: Required<LtPaintStyle29>;
};

const ink = (value: LtNode29['fill']) => (!value || value === 'none' ? 'none' : LT_MOTION_INKS_29[value]);

/** A node as React draws it at rest (lt-motion-overlay-29.tsx NodeElement, restStyle). */
function mounted(node: LtNode29): Node {
  const attributes = new Map<string, string>();
  for (const key of [
    'x',
    'y',
    'width',
    'height',
    'rx',
    'x1',
    'y1',
    'x2',
    'y2',
    'cx',
    'cy',
    'r',
    'ry',
    'd',
    'points',
  ] as const) {
    const value = node.rest[key];
    if (value !== undefined) attributes.set(key, String(value));
  }
  // Its colour inks, as NodeElement marks them for a takeover's fromInk (any ink but none).
  if (node.fill && node.fill !== 'none') attributes.set('data-lt29-fill', node.fill);
  if (node.stroke && node.stroke !== 'none') attributes.set('data-lt29-stroke', node.stroke);
  const { rest } = node;
  return {
    attributes,
    style: {
      opacity: rest.opacity === undefined ? '' : String(rest.opacity),
      transform: rest.transform ?? '',
      transformOrigin: rest.origin ?? 'center',
      strokeDasharray: rest.dashArray ?? '',
      strokeDashoffset: rest.dashOffset === undefined ? '' : String(rest.dashOffset),
      // restStyle takes a clip on the node's fill box (A216).
      clipPath: rest.clipPath === undefined ? '' : ltClipOnFillBox29(rest.clipPath),
      fill: ink(node.fill),
      stroke: ink(node.stroke),
    },
    getAttribute: (name) => attributes.get(name) ?? null,
    setAttribute: (name, value) => {
      attributes.set(name, value);
    },
    removeAttribute: (name) => {
      attributes.delete(name);
    },
  };
}

interface Overlay {
  readonly svg: LtMotionTargets29['svg'];
  readonly nodes: Map<string, Node>;
}

/** A fresh overlay's targets for these scene nodes (a new svg each time, as React mounts one). */
function overlayOf(nodes: readonly LtNode29[]): Overlay {
  return {
    svg: { style: { opacity: '', transform: '' } } as never,
    nodes: new Map(nodes.map((node) => [node.id, mounted(node)])),
  };
}

/** What a node shows: every attribute and style field. */
const shown = (node: Node) => ({
  attributes: Object.fromEntries([...node.attributes].sort(([a], [b]) => a.localeCompare(b))),
  style: { ...node.style },
});

const SCENE: readonly LtNode29[] = [
  {
    id: 'n',
    part: 'p0',
    kind: 'rect',
    fill: 'accent',
    rest: { x: 0, y: 0, width: 10, height: 10, opacity: 1 },
  },
  { id: 'm', part: 'p1', kind: 'line', stroke: 'text', rest: { x1: 0, y1: 0, x2: 20, y2: 0 } },
];

const AS = ltDrawnAs29('placeholder', sampleLtContext29({ movement: 'bold', reduced: false }));
const drawn = (phase: LtMotionPhase29, as = AS) => ({ as, phase, nodes: SCENE });
const nodeOf = (overlay: Overlay, id: string): Node => {
  const node = overlay.nodes.get(id);
  if (!node) throw new Error(`no node ${id}`);
  return node;
};

describe("a change of phase paints an overlay's nodes back to rest first", () => {
  it('the case: a field the in painted and the still does not give is the rest’s in the still', () => {
    const overlay = overlayOf(SCENE);
    const n = nodeOf(overlay, 'n');
    const atRest = shown(n);
    const moved = {
      id: 'n',
      opacity: 0.4,
      transform: 'translate(5px, 0px)',
      x: 3,
      rx: 2,
      dashOffset: 0.5,
      origin: 'left',
    };
    paintLtFrame29(overlay, { nodes: [moved] }, drawn('in'));
    expect(n.style.transform).toBe('translate(5px, 0px)');
    expect(n.getAttribute('rx')).toBe('2');
    paintLtFrame29(overlay, { nodes: [{ id: 'n', opacity: 1 }] }, drawn('still'));
    expect(shown(n)).toEqual(atRest);
  });

  it('within one phase a field a frame does not give keeps its last paint, as the contract says', () => {
    const overlay = overlayOf(SCENE);
    paintLtFrame29(overlay, { nodes: [{ id: 'n', transform: 'translate(5px, 0px)' }] }, drawn('in'));
    paintLtFrame29(overlay, { nodes: [{ id: 'n', opacity: 0.5 }] }, drawn('in'));
    expect(nodeOf(overlay, 'n').style.transform).toBe('translate(5px, 0px)');
    expect(nodeOf(overlay, 'n').style.opacity).toBe('0.5');
  });

  it("a takeover's share of the outgoing colour goes when the takeover ends", () => {
    const overlay = overlayOf(SCENE);
    paintLtFrame29(overlay, { nodes: [{ id: 'n', fromInk: 0.5 }] }, drawn('takeover'));
    expect(nodeOf(overlay, 'n').style.fill).toContain('color-mix');
    paintLtFrame29(overlay, { nodes: [{ id: 'n', opacity: 1 }] }, drawn('still'));
    expect(nodeOf(overlay, 'n').style.fill).toBe(LT_MOTION_INKS_29.accent);
  });

  it('an out starts from what is on screen: the last frame before it, not what came before that', () => {
    const overlay = overlayOf(SCENE);
    paintLtFrame29(overlay, { nodes: [{ id: 'n', transform: 'translate(5px, 0px)' }] }, drawn('in'));
    paintLtFrame29(overlay, { nodes: [{ id: 'm', dashOffset: 0.3 }] }, drawn('still'));
    paintLtFrame29(overlay, { nodes: [{ id: 'n', opacity: 0.9 }] }, drawn('out'));
    expect(nodeOf(overlay, 'm').style.strokeDashoffset).toBe('0.3');
    expect(nodeOf(overlay, 'n').style.transform).toBe('');
    expect(nodeOf(overlay, 'n').style.opacity).toBe('0.9');
  });

  it("a stroked node's clip stays on its fill box when a change of phase paints it back to rest", () => {
    // type-both's p0/p1: the in clips them, the still gives no clip, so the reset's rest clip is what shows (A216).
    const clipped: LtNode29 = {
      id: 'c',
      part: 'p0',
      kind: 'rect',
      fill: 'ground',
      stroke: 'accent',
      rest: { x: 0, y: 0, width: 10, height: 10, opacity: 1, clipPath: 'inset(0 0 0 0%)' },
    };
    const overlay = overlayOf([clipped]);
    const as = { as: AS, nodes: [clipped] };
    expect(nodeOf(overlay, 'c').style.clipPath).toBe('inset(0 0 0 0%) fill-box');
    paintLtFrame29(overlay, { nodes: [{ id: 'c', clipPath: 'inset(0 0 0 40%)' }] }, { ...as, phase: 'in' });
    expect(nodeOf(overlay, 'c').style.clipPath).toBe('inset(0 0 0 40%) fill-box');
    paintLtFrame29(overlay, { nodes: [{ id: 'c', opacity: 1 }] }, { ...as, phase: 'still' });
    expect(nodeOf(overlay, 'c').style.clipPath).toBe('inset(0 0 0 0%) fill-box');
    // The rest's raw clip is what a frame is compared with: giving it again writes nothing new.
    paintLtFrame29(overlay, { nodes: [{ id: 'c', clipPath: 'inset(0 0 0 0%)' }] }, { ...as, phase: 'still' });
    expect(nodeOf(overlay, 'c').style.clipPath).toBe('inset(0 0 0 0%) fill-box');
  });

  it('a change of item, movement or reduced flag is a change too, and an out after one starts from the rest', () => {
    const ctx = sampleLtContext29({ movement: 'bold', reduced: false });
    const keys = [
      ltDrawnAs29('placeholder', ctx),
      ltDrawnAs29('placeholder-b', ctx),
      ltDrawnAs29('placeholder', { ...ctx, movement: 'calm' }),
      ltDrawnAs29('placeholder', { ...ctx, reduced: true }),
    ];
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys[0]).toBe(AS);
    for (const next of keys.slice(1))
      for (const phase of ['still', 'out'] as const) {
        const overlay = overlayOf(SCENE);
        paintLtFrame29(overlay, { nodes: [{ id: 'm', opacity: 0.3 }] }, drawn('still'));
        paintLtFrame29(overlay, { nodes: [{ id: 'n', opacity: 1 }] }, drawn(phase, next));
        expect(nodeOf(overlay, 'm').style.opacity, `${next} ${phase}`).toBe('');
      }
    const same = overlayOf(SCENE);
    paintLtFrame29(same, { nodes: [{ id: 'm', opacity: 0.3 }] }, drawn('still'));
    paintLtFrame29(
      same,
      { nodes: [{ id: 'n', opacity: 1 }] },
      drawn('still', ltDrawnAs29('placeholder', { ...ctx })),
    );
    expect(nodeOf(same, 'm').style.opacity).toBe('0.3');
  });

  it('a phase the item does not draw lets the next one it draws start afresh, even the same phase again', () => {
    for (const forget of [false, true]) {
      const overlay = overlayOf(SCENE);
      paintLtFrame29(overlay, { nodes: [{ id: 'm', opacity: 0.3 }] }, drawn('out'));
      if (forget) forgetLtPaint29(overlay);
      paintLtFrame29(overlay, { nodes: [{ id: 'n', opacity: 1 }] }, drawn('out'));
      expect(nodeOf(overlay, 'm').style.opacity).toBe(forget ? '' : '0.3');
    }
  });
});

/** The phases an item is painted in, in order, each at a few ms, as the view's frame loop would. */
type Step = readonly [LtMotionPhase29, number, 'own' | 'out' | 'takeover'];
function journeys(motion: LtMotion29): readonly (readonly Step[])[] {
  const { inMs, outMs, takeoverMs, loopMs } = motion;
  const along = (phase: LtMotionPhase29, length: number, ctx: Step[2] = 'own'): Step[] =>
    [0, length / 3, (2 * length) / 3, Math.max(0, length - 16)].map((ms) => [phase, ms, ctx] as const);
  const still: Step[] = [0, 16, Math.max(17, loopMs / 2), 500].map((ms) => ['still', ms, 'own'] as const);
  const half = (phase: LtMotionPhase29, length: number, ctx: Step[2] = 'own'): Step[] =>
    [0, length / 6, length / 3, length / 2].map((ms) => [phase, ms, ctx] as const);
  return [
    [...along('in', inMs), ...still],
    [...along('in', inMs), ...still, ...along('out', outMs, 'out')],
    [...half('in', inMs), ...along('out', outMs)],
    [...half('out', outMs), ...along('in', inMs)],
    [...along('in', inMs), ...still, ...along('takeover', takeoverMs, 'takeover'), ...still],
    [...half('takeover', takeoverMs, 'takeover'), ...along('out', outMs)],
    [...along('out', outMs), ...half('in', inMs), ...along('out', outMs)],
  ];
}

/** Each node's paint, where it can be seen (its opacity above 0 in either drawing). */
function visible(a: Map<string, Node>, b: Map<string, Node>): [string, unknown, unknown][] {
  const differ: [string, unknown, unknown][] = [];
  for (const [id, node] of a) {
    const other = b.get(id);
    if (!other) continue;
    const seen = (n: Node) => n.style.opacity === '' || Number(n.style.opacity) > 0;
    if (!seen(node) && !seen(other)) continue;
    const [x, y] = [shown(node), shown(other)];
    if (JSON.stringify(x) !== JSON.stringify(y)) differ.push([id, x, y]);
  }
  return differ;
}

describe('every alpha.29 motion looks the same with the reset: nothing left behind is seen today', () => {
  it('the 48 are registered', () => {
    expect(ltMotionIds29()).toHaveLength(48);
  });

  it.each(ltMotionIds29().map((id) => [id]))('%s', (id) => {
    const motion = ltMotion29(id);
    if (!motion) throw new Error(`no motion ${id}`);
    for (const movement of ['bold', 'calm'] as const)
      for (const reduced of [false, true]) {
        const ctx = sampleLtContext29({ movement, reduced });
        const nodes = motion.scene(ctx);
        const contexts: Record<Step[2], LtMotionContext29> = {
          own: ctx,
          out: ltOutContext29(ctx, 500),
          takeover: { ...ctx, from: sampleLtFromBox29() },
        };
        journeys(motion).forEach((journey, j) => {
          const reset = overlayOf(nodes);
          const kept = overlayOf(nodes);
          for (const [phase, ms, at] of journey) {
            // The view paints only the phases the item draws; its overlay is hidden in the others.
            if (!motion.owns.includes(phase)) {
              forgetLtPaint29(reset);
              continue;
            }
            const frame: LtMotionFrame29 = motion.frame(phase, ms, contexts[at]);
            paintLtFrame29(reset, frame, { as: ltDrawnAs29(id, ctx), phase, nodes });
            paintLtFrame29(kept, frame);
          }
          expect(
            visible(reset.nodes, kept.nodes),
            `${movement} reduced=${String(reduced)} journey ${String(j)}`,
          ).toEqual([]);
        });
      }
  });
});
