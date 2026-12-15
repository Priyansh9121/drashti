import { describe, expect, it } from 'vitest';
import { reworkFrame29 } from './lt-rework-frame-29';
import { LT_REWORK_GLINT_TWICE_ITEM_29 as item } from './lt-rework-glint-twice-scene-29';

const round = (v: unknown): unknown =>
  JSON.parse(
    JSON.stringify(v, (_k, x: unknown) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x)),
  );

describe('glint-twice scene and painted frame', () => {
  it('has the JSON part ids at the JSON geometry, plus the two word and ground regions', () => {
    const ids = item.scene.nodes.map((n) => n.id);
    for (const part of item.design.parts) {
      const nodes = item.scene.nodes.filter((n) => item.refs.get(n.id)?.part === part.id);
      expect(nodes.length, part.id).toBeGreaterThan(0);
    }
    expect(ids).toEqual(expect.arrayContaining(['ground-0', 'ground-1', 'words-0', 'words-1']));
    expect(item.scene.nodes.flatMap((n) => (n.kind === 'text' ? [n.slot] : []))).toEqual([0, 1]);
    const n = (id: string) => item.scene.nodes.find((x) => x.id === id);
    expect(round(n('p0'))).toMatchObject({ kind: 'ellipse', cx: 1920, cy: 216, rx: 691.2, ry: 125.28 });
    expect(round(n('p1'))).toMatchObject({ kind: 'rect', x: 0, y: 8.64, width: 1920, height: 198.72 });
  });
  it('paints the full frame at mid-in (350 ms)', () => {
    const frame = reworkFrame29(item, 'in', 350);
    expect(round(frame.nodes)).toMatchInlineSnapshot(`
      [
        {
          "id": "p1",
          "opacity": 1,
          "rect": {
            "height": 198.72,
            "width": 1920,
            "x": 0,
            "y": 8.64,
          },
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "d": "M1228.8 216 A691.2 125.28 0 0 1 1666.43 99.455",
          "ellipse": {
            "cx": 1920,
            "cy": 216,
            "rx": 691.2,
            "ry": 125.28,
          },
          "id": "p0",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "id": "p2",
          "opacity": 1,
          "scaleX": 0.679,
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
