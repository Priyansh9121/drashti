import { describe, expect, it } from 'vitest';
import { mergeReviewedNative29 } from '../../lower-third-frame';
import { animationById } from '../../designs/lower-third-animations';
import { lowerThirdLiveFrame, lowerThirdLiveLength } from '../../lifecycle/lower-third-live';
import { ltMotionProblems29, sampleLtContext29 } from '../kit/conformance';
import {
  SPLIT_CROSS_CALM_IN_MS,
  SPLIT_CROSS_JOINT_IN_SHARE,
  splitCrossGrounds,
  splitCrossMotion as motion,
} from './split-cross';

// Keyframes are LT-ANIMATION-LIFECYCLES-29.json split-cross: out 0/189/420 -> 0/0.6/1, takeover 0/270/600 -> 0/0.78/1,
// loop 0/6000/12000 -> 0/1/0, shared word crossfade.
const ctx = sampleLtContext29();
const node = (f: ReturnType<typeof motion.frame>, id: string) => f.nodes?.find((n) => n.id === id);

describe('split-cross lifecycle', () => {
  it('conforms to the contract', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    // Lead-approved (A024): it owns its in, only to fade the joint in; the native 'in' is the reviewed one (below).
    expect(motion.owns).toEqual(['in', 'out', 'still', 'takeover']);
    expect([motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([420, 600, 12000]);
  });

  it('derives the joint from the overlap of the padded name and role grounds', () => {
    const g = splitCrossGrounds(ctx.box);
    expect(g.joint).toEqual({ x: 32, y: 112, width: 392, height: 20 });
  });

  it('out: four-edge release: start, 189 ms key, end', () => {
    const start = motion.frame('out', 0, ctx);
    expect(node(start, 'p2')?.opacity).toBe(1);
    expect(node(start, 'p3-0')?.opacity).toBe(0);
    const key = motion.frame('out', 189, ctx);
    expect(node(key, 'p2')?.opacity).toBeCloseTo(0, 9);
    // 0.3 of the top edge (392 px) remains, centred on the joint
    const top = node(key, 'p3-0');
    expect((top?.x2 ?? 0) - (top?.x1 ?? 0)).toBeCloseTo(392 * 0.3, 6);
    expect(top?.opacity).toBe(1);
    expect(node(key, 'p3-3')?.opacity).toBe(1);
    expect(key.native?.name?.op).toBe(0);
    const mid = motion.frame('out', 300, ctx);
    expect(node(mid, 'p3-3')?.opacity).toBeGreaterThan(0);
    const end = motion.frame('out', 420, ctx);
    for (const id of ['p3-0', 'p3-1', 'p3-2', 'p3-3']) expect(node(end, id)?.opacity).toBeCloseTo(0, 9);
  });

  it('takeover: interlock morph from the outgoing joint, grounds in by the 0.78 key', () => {
    const outgoing = {
      ...ctx.box,
      lines: ctx.box.lines.map((l) => ({ ...l, rect: { ...l.rect, x: l.rect.x + 100 } })),
    };
    const c = sampleLtContext29({ from: outgoing });
    const from = splitCrossGrounds(outgoing).joint;
    const to = splitCrossGrounds(ctx.box).joint;
    const start = motion.frame('takeover', 0, c);
    expect(node(start, 'p2')?.x).toBe(from.x);
    expect(node(start, 'p0')?.opacity).toBe(0);
    expect(start.fromWords).toBe(1);
    const key = motion.frame('takeover', 270, c);
    expect(node(key, 'p0')?.opacity).toBe(1);
    const end = motion.frame('takeover', 600, c);
    expect(node(end, 'p2')?.x).toBe(to.x);
    expect(node(end, 'p2')?.width).toBe(to.width);
    expect(end.fromWords).toBe(0);
    expect(end.native?.name?.op).toBe(1);
    expect(motion.frame('takeover', 300, c).native?.name?.op).toBe(0);
  });

  it('loop: dim corner trace along the contour, wraps, reduced is landed', () => {
    expect(node(motion.frame('still', 0, ctx), 'p4')?.opacity).toBe(0);
    const mid = motion.frame('still', 3000, ctx);
    expect(node(mid, 'p4')?.opacity).toBeGreaterThan(0);
    expect(node(mid, 'p4')?.opacity).toBeLessThanOrEqual(0.1);
    expect(JSON.stringify(motion.frame('still', 15000, ctx))).toBe(JSON.stringify(mid));
    expect(node(motion.frame('still', 3000, sampleLtContext29({ reduced: true })), 'p4')?.opacity).toBe(0);
    expect(motion.frame('takeover', 5, sampleLtContext29({ reduced: true })).native?.name?.op).toBe(1);
  });
});

describe('split-cross: the joint fades in over the in’s last part; the native in is the reviewed one (A024)', () => {
  const joint = (ms: number, c = ctx) => node(motion.frame('in', ms, c), 'p2')?.opacity;

  it('the joint is 0 at the in’s start, still 0 before its last part, and 1 at landing, as the still and out start', () => {
    for (const [c, length] of [
      [ctx, motion.inMs],
      [sampleLtContext29({ movement: 'calm' }), SPLIT_CROSS_CALM_IN_MS],
    ] as const) {
      const from = (1 - SPLIT_CROSS_JOINT_IN_SHARE) * length;
      expect(joint(0, c)).toBe(0);
      expect(joint(from - 1, c)).toBe(0);
      expect(joint(from + (length - from) / 2, c)).toBeCloseTo(0.5, 9);
      expect(joint(length, c)).toBe(1);
      expect(node(motion.frame('still', 0, c), 'p2')?.opacity).toBe(1);
      expect(node(motion.frame('out', 0, c), 'p2')?.opacity).toBe(1);
      // At landing the in's overlay is the still's.
      for (const id of ['p0', 'p1', 'p3-0', 'p4'])
        expect(node(motion.frame('in', length, c), id)?.opacity).toBe(0);
    }
    expect(joint(0, sampleLtContext29({ reduced: true }))).toBe(1);
  });

  it('gives no native slot in its in: the native in-frames are the reviewed ones, frame for frame (a dump)', () => {
    // What the view paints for the native faces in an in (LowerThirdView paint): before, the in not owned (the
    // reviewed live frame at the in's ms, over its own length); now, owned (its length the item's own in Bold, the
    // reviewed pose at the same share of its own length, the item's native slots merged over it). Every field, the
    // per-line and per-unit poses called out, every 60 fps frame of the whole in and its landing, Bold and Calm, several
    // texts. Keys, kinds and every string's text are equal exactly; numbers (in strings too) to 1e-12: the view's share
    // (ms × L) / L is the same ms, but can differ from it in the last bit (an opacity 0.9996452406467935 is …34).
    const animation = animationById(motion.id);
    const tier = animation.reviewed?.tier === 'max' ? ('max' as const) : ('pro' as const);
    const dump = (value: unknown, units: number): unknown => {
      if (typeof value === 'function')
        return Array.from({ length: units + 1 }, (_, i) =>
          dump((value as (index: number, last: number) => unknown)(i, units - 1), units),
        );
      if (Array.isArray(value)) return value.map((v) => dump(v, units));
      if (value && typeof value === 'object')
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, dump(v, units)]));
      return value;
    };
    const near = (a: number, b: number) => Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a));
    const NUMBER = /(-?\d+(?:\.\d+)?(?:e[-+]?\d+)?)/u;
    const differences = (a: unknown, b: unknown, path: string, out: string[]): string[] => {
      if (typeof a === 'number' && typeof b === 'number') {
        if (!near(a, b)) out.push(`${path}: ${String(a)} vs ${String(b)}`);
      } else if (typeof a === 'string' && typeof b === 'string') {
        const x = a.split(NUMBER);
        const y = b.split(NUMBER);
        if (
          x.length !== y.length ||
          x.some((part, i) => (i % 2 ? !near(Number(part), Number(y[i])) : part !== y[i]))
        )
          out.push(`${path}: ${a} vs ${b}`);
      } else if (a && b && typeof a === 'object' && typeof b === 'object') {
        const keys = Object.keys(a);
        if (Array.isArray(a) !== Array.isArray(b) || keys.join() !== Object.keys(b).join())
          out.push(`${path}: keys ${keys.join()} vs ${Object.keys(b).join()}`);
        else
          for (const key of keys)
            differences(
              (a as Record<string, unknown>)[key],
              (b as Record<string, unknown>)[key],
              `${path}.${key}`,
              out,
            );
      } else if (a !== b) out.push(`${path}: ${String(a)} vs ${String(b)}`);
      return out;
    };
    let frames = 0;
    for (const movement of ['bold', 'calm'] as const)
      for (const units of [1, 6, 24]) {
        const options = { movement, tier, reduced: false, drawing: 'tiered' } as const;
        const c = sampleLtContext29({ movement });
        const reviewed = lowerThirdLiveLength(animation, 'in', units, options);
        const owned = movement === 'calm' ? reviewed : motion.inMs;
        expect(owned, `${movement}: the in's length is the reviewed one`).toBe(reviewed);
        const times = [
          ...Array.from({ length: Math.floor((owned * 60) / 1000) + 1 }, (_, i) => (i * 1000) / 60),
          owned,
        ];
        for (const at of times) {
          const before = lowerThirdLiveFrame(animation, 'in', at, units, options).frame;
          const live = lowerThirdLiveFrame(animation, 'in', (at * reviewed) / owned, units, options).frame;
          const now = mergeReviewedNative29(live, motion.frame('in', at, c).native);
          expect(
            differences(dump(now, units), dump(before, units), '', []),
            `${movement} ${String(units)} units @${at.toFixed(1)}`,
          ).toEqual([]);
          frames += 1;
        }
      }
    expect(frames).toBeGreaterThan(100);
  });
});
