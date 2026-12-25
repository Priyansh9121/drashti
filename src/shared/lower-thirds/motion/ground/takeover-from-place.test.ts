import { describe, expect, it } from 'vitest';
import { reviewedLowerThird, type ReviewedPose } from '../../lower-third';
import type { LtBox29, LtMotion29, LtMotionFrame29, LtNodeFrame29 } from '../kit/contract';
import { sampleLtBox29 } from '../kit/conformance';
import { fromLtBox29 } from './edge-boxes';
import { ltMotion29, ltMotionIds29 } from '../kit/index';

/*
 * sc-ltv2 (sweep A106/B109, D3): a takeover starts from where the outgoing band is drawn. ctx.from carries that
 * place (from.x/from.y: its top-left in the incoming band's pixels, a lift glide included; its line, word and grapheme
 * rects already moved by it). So at the takeover's first frame, everything an item draws stands where the outgoing
 * band is: move the outgoing band, and every part drawn moves with it, by the same amount, and nothing else changes.
 * The native panel, accent and flare are held to the same rule (their x/y are in authored pixels: band px / px).
 */

/** A smaller outgoing band (0.8 of the sample), laid out at (x, y) in the incoming band's pixels. */
const fromAt = (x: number, y: number): LtBox29 => fromLtBox29(0.8, x, y);
/** Two outgoing places: right and up (a lift glide on its way), and left and down. */
const MOVES: readonly (readonly [number, number])[] = [
  [70, -36],
  [-50, 24],
];
const TOLERANCE = 0.02;

const NUMBERS = /[A-Za-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/giu;
/** Each absolute path command's numbers, as x (1), y (2) or neither (0). */
const PATH_AXES: Readonly<Record<string, readonly number[]>> = {
  M: [1, 2],
  L: [1, 2],
  T: [1, 2],
  H: [1],
  V: [2],
  C: [1, 2, 1, 2, 1, 2],
  S: [1, 2, 1, 2],
  Q: [1, 2, 1, 2],
  A: [0, 0, 0, 0, 0, 1, 2],
  Z: [],
};

/** A path's numbers with its absolute coordinates moved by (dx, dy) (relative ones are as they are). */
function movedPath(d: string, dx: number, dy: number): number[] {
  const out: number[] = [];
  let axes: readonly number[] = [];
  let at = 0;
  for (const token of d.match(NUMBERS) ?? []) {
    if (/^[A-Za-z]$/u.test(token)) {
      const upper = token.toUpperCase();
      axes = token === upper ? (PATH_AXES[upper] ?? []) : (PATH_AXES[upper] ?? []).map(() => 0);
      at = 0;
      continue;
    }
    const axis = axes.length > 0 ? (axes[at % axes.length] ?? 0) : 0;
    at++;
    out.push(Number(token) + (axis === 1 ? dx : axis === 2 ? dy : 0));
  }
  return out;
}

/** A node's place, moved by (dx, dy): every position it gives; its sizes, paint and transform as they are. */
function placeOf(node: LtNodeFrame29, dx: number, dy: number): Record<string, unknown> {
  const place: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === 'id' || value === undefined) continue;
    if (key === 'x' || key === 'x1' || key === 'x2' || key === 'cx') place[key] = (value as number) + dx;
    else if (key === 'y' || key === 'y1' || key === 'y2' || key === 'cy') place[key] = (value as number) + dy;
    else if (key === 'points')
      place[key] = (value as string)
        .trim()
        .split(/\s+/u)
        .flatMap((pair) => pair.split(',').map(Number))
        .map((n, i) => n + (i % 2 === 0 ? dx : dy));
    else if (key === 'd') place[key] = movedPath(value as string, dx, dy);
    else place[key] = value;
  }
  return place;
}

/** A native face's place, moved by (dx, dy) authored px. */
function poseOf(pose: ReviewedPose, dx: number, dy: number): Record<string, unknown> {
  return { ...pose, x: (pose.x ?? 0) + dx, y: (pose.y ?? 0) + dy };
}

/** Whether two places match, numbers to TOLERANCE. */
function same(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= TOLERANCE;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
  }
  return a === b;
}

const NATIVE_FACES = ['panel', 'accent', 'flare'] as const;

/**
 * What does not stand where the outgoing band is, at the takeover's first frame, moved by (dx, dy). The first frame
 * is drawn on the item's scene at rest (the incoming band's overlay is new at the takeover), so a node is its rest
 * paint with the frame's fields over it, and a node the frame leaves out is its rest paint. A native slot the frame
 * leaves out is the reviewed item's own landed pose (an accent or flare with no kind draws nothing).
 */
function misplaced(motion: LtMotion29, dx: number, dy: number): string[] {
  const box = sampleLtBox29();
  const frame = (from: LtBox29): LtMotionFrame29 =>
    motion.frame('takeover', 0, { box, movement: 'bold', reduced: false, from });
  const here = frame(fromAt(0, 0));
  const there = frame(fromAt(dx, dy));
  const out: string[] = [];
  const drawn = (f: LtMotionFrame29) => new Map((f.nodes ?? []).map((n) => [n.id, n]));
  const [a, b] = [drawn(here), drawn(there)];
  for (const node of motion.scene({ box, movement: 'bold', reduced: false })) {
    const at: LtNodeFrame29 = { ...node.rest, ...a.get(node.id), id: node.id };
    if (!((at.opacity ?? 1) > 0)) continue;
    const moved: LtNodeFrame29 = { ...node.rest, ...b.get(node.id), id: node.id };
    if (!same(placeOf(at, dx, dy), placeOf(moved, 0, 0))) out.push(`node ${node.id}`);
  }
  const landed = reviewedLowerThird(motion.id)?.pose(1);
  for (const face of NATIVE_FACES) {
    const rest = landed?.[face];
    const pose = here.native?.[face] ?? rest;
    if (!pose || !((pose.op ?? 1) > 0)) continue;
    if (face !== 'panel' && (pose.kind ?? rest?.kind) === undefined) continue;
    const other = there.native?.[face] ?? rest ?? {};
    if (!same(poseOf(pose, dx / box.px, dy / box.px), poseOf(other, 0, 0)))
      out.push(`native ${face}${here.native?.[face] ? '' : ' (its landed pose)'}`);
  }
  return out;
}

const TAKERS = ltMotionIds29()
  .map((id) => ltMotion29(id))
  .filter((motion): motion is LtMotion29 => motion?.owns.includes('takeover') === true);

describe('a takeover starts where the outgoing band is drawn (ctx.from x/y, D3)', () => {
  it('has items that draw their own takeover', () => {
    expect(TAKERS.length).toBeGreaterThan(40);
  });

  it.each(TAKERS.map((motion) => [motion.id, motion] as const))(
    '%s: at its first frame every part drawn moves with the outgoing band',
    (_id, motion) => {
      for (const [dx, dy] of MOVES)
        expect(misplaced(motion, dx, dy), `moved by ${String(dx)}, ${String(dy)}`).toEqual([]);
    },
  );

  it('the check sees a part left at the incoming band (a negative control)', () => {
    // An item with no reviewed pose of its own (so no native slot is drawn), one node drawn at the incoming band.
    const base = TAKERS[0];
    if (!base) throw new Error('no item draws a takeover');
    const still: LtMotion29 = {
      ...base,
      id: 'negative-control',
      frame: () => ({ nodes: [{ id: 'p0', opacity: 1, x: 0, y: 0, width: 100, height: 20 }] }),
      scene: () => [
        { id: 'p0', part: 'p0', kind: 'rect', fill: 'ground', rest: { opacity: 1 } },
        // Drawn at rest and left out of the frame: it stays where the scene put it.
        {
          id: 'p1',
          part: 'p1',
          kind: 'rect',
          fill: 'accent',
          rest: { opacity: 1, x: 10, y: 10, width: 4, height: 4 },
        },
        {
          id: 'p2',
          part: 'p2',
          kind: 'rect',
          fill: 'accent',
          rest: { opacity: 0, x: 10, y: 10, width: 4, height: 4 },
        },
      ],
    };
    expect(misplaced(still, 70, -36)).toEqual(['node p0', 'node p1']);
    const following: LtMotion29 = {
      ...still,
      frame: (_phase, _ms, ctx) => ({
        nodes: [
          { id: 'p0', opacity: 1, x: ctx.from?.x ?? 0, y: ctx.from?.y ?? 0, width: 100, height: 20 },
          { id: 'p1', x: 10 + (ctx.from?.x ?? 0), y: 10 + (ctx.from?.y ?? 0) },
        ],
      }),
    };
    expect(misplaced(following, 70, -36)).toEqual([]);
  });
});
