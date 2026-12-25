import { describe, expect, it } from 'vitest';
import { ornamentFrame, readMaxOrnament, type MaxOrnamentSpec, type OrnamentClock } from './max-ornament';

const spec: MaxOrnamentSpec = {
  id: 'lt29-brass-sculpture',
  seed: 2970,
  bounds: { x: 96, y: 512, width: 128, height: 128 },
  motion: 'ribbon-wave',
  material: 'metal',
  nodes: [
    {
      id: 'stair',
      kind: 'polygon',
      points: [
        [104, 628],
        [104, 572],
        [136, 572],
        [136, 540],
        [200, 520],
        [216, 628],
      ],
      fill: '#c3cfe5',
      stroke: '#1e2530',
      strokeWidth: 2,
      opacity: 1,
    },
    {
      id: 'edge',
      kind: 'polyline',
      points: [
        [104, 572],
        [120, 588],
        [152, 588],
        [152, 556],
      ],
      fill: 'none',
      stroke: '#1e2530',
      strokeWidth: 4,
      opacity: 1,
    },
    {
      id: 'bead',
      kind: 'ellipse',
      cx: 160,
      cy: 560,
      rx: 4,
      ry: 6,
      fill: '#c3cfe5',
      stroke: '#1e2530',
      strokeWidth: 2,
      opacity: 1,
    },
    {
      id: 'foot',
      kind: 'rect',
      x: 120,
      y: 616,
      width: 64,
      height: 16,
      radius: 0,
      fill: '#c3cfe5',
      stroke: '#1e2530',
      strokeWidth: 2,
      opacity: 1,
    },
  ],
};
const hold: OrnamentClock = { phase: 'hold', elapsedMs: 0, lengthMs: 900, movement: 'bold' };

describe('real 3D ornament data boundary, independent of template tier/catalogue ownership', () => {
  it('retains an explicitly authored depth for a volume, with finite bounded validation', () => {
    const raw = { ...spec, nodes: [{ ...spec.nodes[0], depth: 0.3 }] };
    expect(readMaxOrnament(raw)?.nodes[0]).toHaveProperty('depth', 0.3);
    expect(readMaxOrnament({ ...spec, nodes: [{ ...spec.nodes[0], depth: Infinity }] })).toBeNull();
    expect(readMaxOrnament({ ...spec, nodes: [{ ...spec.nodes[0], depth: 100 }] })).toBeNull();
  });

  it('accepts all four approved shape primitives and returns detached geometry', () => {
    const read = readMaxOrnament(spec);
    expect(read).toEqual(spec);
    expect(read).not.toBe(spec);
    expect(read?.nodes).not.toBe(spec.nodes);
    if (read?.nodes[0]?.kind === 'polygon' && spec.nodes[0]?.kind === 'polygon')
      expect(read.nodes[0].points).not.toBe(spec.nodes[0].points);
  });

  it.each([
    {
      ...spec,
      nodes: [
        {
          ...spec.nodes[1],
          points: [
            [104, 572],
            [104, 572],
          ],
        },
      ],
    },
    {
      ...spec,
      nodes: [
        {
          ...spec.nodes[0],
          points: [
            [104, 572],
            [116, 572],
            [128, 572],
          ],
        },
      ],
    },
    { ...spec, seed: NaN },
    { ...spec, bounds: { ...spec.bounds, width: 0 } },
    { ...spec, nodes: [] },
    { ...spec, nodes: [spec.nodes[0], spec.nodes[0]] },
    { ...spec, nodes: [{ ...spec.nodes[2], cx: 1000 }] },
    {
      ...spec,
      nodes: [
        {
          ...spec.nodes[0],
          points: [
            [NaN, 520],
            [100, 600],
            [110, 610],
          ],
        },
      ],
    },
    { ...spec, nodes: [{ ...spec.nodes[1], points: [[104, 572]] }] },
    { ...spec, nodes: [{ ...spec.nodes[2], fill: 'url(https://asset)' }] },
    { ...spec, nodes: [{ id: 'words', kind: 'text', text: 'નમૂના નામ' }] },
    { ...spec, nodes: [{ ...spec.nodes[0], role: 'opaque-reading-ground' }] },
    { ...spec, nodes: Array.from({ length: 65 }, (_, i) => ({ ...spec.nodes[0], id: `node-${String(i)}` })) },
  ])('rejects malformed, external, text or out-of-ornament geometry %#', (raw) => {
    expect(readMaxOrnament(raw)).toBeNull();
  });
});

describe('caller-clock scene choreography', () => {
  it('is deterministic, seekable in either direction and never mutates the source', () => {
    const before = JSON.stringify(spec);
    const clock = { ...hold, phase: 'in' as const, elapsedMs: 314 };
    const first = ornamentFrame(spec, clock);
    ornamentFrame(spec, { ...hold, elapsedMs: 8000 });
    expect(ornamentFrame(spec, clock)).toEqual(first);
    expect(JSON.stringify(spec)).toBe(before);
    expect(first.nodes.some((node) => Math.abs(node.z) > 0.01)).toBe(true);
    expect(first.nodes.some((node) => Math.abs(node.rx) + Math.abs(node.ry) > 0.01)).toBe(true);
  });

  it('has a multi-stage entry and a distinct exit, with continuous subtle on-air activity', () => {
    const early = ornamentFrame(spec, { ...hold, phase: 'in', elapsedMs: 100 });
    const late = ornamentFrame(spec, { ...hold, phase: 'in', elapsedMs: 650 });
    const gone = ornamentFrame(spec, { ...hold, phase: 'out', elapsedMs: 900 });
    expect(early).not.toEqual(late);
    expect(early.nodes[0]?.opacity).toBeLessThan(early.nodes[1]?.opacity ?? 0);
    expect(gone.nodes.every((node) => node.opacity === 0)).toBe(true);
    for (const t of [0, 1000, 3000, 5000])
      expect(ornamentFrame(spec, { ...hold, elapsedMs: t + 137 })).not.toEqual(
        ornamentFrame(spec, { ...hold, elapsedMs: t }),
      );
  });

  it('keeps all hold motion bounded within the separate ornament space', () => {
    for (let elapsedMs = 0; elapsedMs < 18000; elapsedMs += 97) {
      const frame = ornamentFrame(spec, { ...hold, elapsedMs });
      for (const node of frame.nodes) {
        expect(Math.abs(node.x)).toBeLessThanOrEqual(0.035);
        expect(Math.abs(node.y)).toBeLessThanOrEqual(0.035);
        expect(Math.abs(node.rz)).toBeLessThanOrEqual(0.08);
        expect(node.scale).toBeLessThanOrEqual(1.025);
        expect(node.opacity).toBeGreaterThanOrEqual(0.8);
      }
    }
  });

  it('makes Calm gentler, and makes Reduced a still landed frame and an immediate out', () => {
    const bold = ornamentFrame(spec, { ...hold, elapsedMs: 731 });
    const calm = ornamentFrame(spec, { ...hold, elapsedMs: 731, movement: 'calm' });
    expect(Math.abs(calm.camera[0])).toBeLessThan(Math.abs(bold.camera[0]));
    const reduced = { ...hold, movement: 'reduced' as const };
    expect(ornamentFrame(spec, { ...reduced, elapsedMs: 9000 })).toEqual(ornamentFrame(spec, reduced));
    expect(ornamentFrame(spec, { ...reduced, phase: 'in', elapsedMs: 0 })).toEqual(
      ornamentFrame(spec, reduced),
    );
    expect(
      ornamentFrame(spec, { ...reduced, phase: 'out', elapsedMs: 0 }).nodes.every(
        (node) => node.opacity === 0,
      ),
    ).toBe(true);
  });
});
