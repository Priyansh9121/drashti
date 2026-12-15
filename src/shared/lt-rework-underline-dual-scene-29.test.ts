import { describe, expect, it } from 'vitest';
import { reworkFrame29 } from './lt-rework-frame-29';
import { LT_REWORK_UNDERLINE_DUAL_ITEM_29 as item } from './lt-rework-underline-dual-scene-29';

const round = (v: unknown): unknown =>
  JSON.parse(
    JSON.stringify(v, (_k, x: unknown) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x)),
  );

describe('underline-dual scene and painted frame', () => {
  it('has the JSON part ids at the JSON geometry, plus the two word and ground regions', () => {
    const ids = item.scene.nodes.map((n) => n.id);
    for (const part of item.design.parts) {
      const nodes = item.scene.nodes.filter((n) => item.refs.get(n.id)?.part === part.id);
      expect(nodes.length, part.id).toBeGreaterThan(0);
    }
    expect(ids).toEqual(expect.arrayContaining(['ground-0', 'ground-1', 'words-0', 'words-1']));
    expect(item.scene.nodes.flatMap((n) => (n.kind === 'text' ? [n.slot] : []))).toEqual([0, 1]);
    const dot = (id: string) => item.scene.nodes.find((n) => n.id === id);
    expect(round(dot('p1'))).toMatchObject({ kind: 'ellipse', cx: 576, cy: 168.48 });
    expect(round(dot('p2'))).toMatchObject({ kind: 'ellipse', cx: 1267.2, cy: 168.48 });
    expect(round(dot('p0'))).toMatchObject({ kind: 'polyline' });
  });
  it('paints the full frame at mid-in (350 ms)', () => {
    const frame = reworkFrame29(item, 'in', 350);
    expect(round(frame.nodes)).toMatchInlineSnapshot(`
      [
        {
          "id": "p0",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
          "strokeProgress": 0.761,
        },
        {
          "ellipse": {
            "cx": 576,
            "cy": 168.48,
            "rx": 9.6,
            "ry": 9.6,
          },
          "id": "p1",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "ellipse": {
            "cx": 1267.2,
            "cy": 168.48,
            "rx": 9.6,
            "ry": 9.6,
          },
          "id": "p2",
          "opacity": 0.813,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "id": "ground-0",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "id": "ground-1",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "id": "words-0",
          "opacity": 0.423,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "id": "words-1",
          "opacity": 0.192,
          "scaleX": 1,
          "scaleY": 1,
        },
      ]
    `);
  });
  it('is pure and total over every phase', () => {
    for (const phase of ['in', 'out', 'takeover', 'loop'] as const) {
      const ms = item.design[phase].durationMs / 2;
      expect(reworkFrame29(item, phase, ms)).toEqual(reworkFrame29(item, phase, ms));
      expect(reworkFrame29(item, phase, ms).nodes.length).toBe(item.scene.nodes.length);
    }
  });
});
