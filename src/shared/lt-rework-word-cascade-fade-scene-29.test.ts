import { describe, expect, it } from 'vitest';
import { reworkFrame29 } from './lt-rework-frame-29';
import { LT_REWORK_WORD_CASCADE_FADE_ITEM_29 as item } from './lt-rework-word-cascade-fade-scene-29';

const round = (v: unknown): unknown =>
  JSON.parse(
    JSON.stringify(v, (_k, x: unknown) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x)),
  );

describe('word-cascade-fade scene and painted frame', () => {
  it('has the JSON part ids at the JSON geometry, plus the two word and ground regions', () => {
    const ids = item.scene.nodes.map((n) => n.id);
    for (const part of item.design.parts) {
      const nodes = item.scene.nodes.filter((n) => item.refs.get(n.id)?.part === part.id);
      expect(nodes.length, part.id).toBeGreaterThan(0);
    }
    expect(ids).toEqual(expect.arrayContaining(['ground-0', 'ground-1', 'words-0', 'words-1']));
    expect(item.scene.nodes.flatMap((n) => (n.kind === 'text' ? [n.slot] : []))).toEqual([0, 1]);
    const cells = item.scene.nodes.filter((n) => n.id.startsWith('p0-'));
    expect(cells).toHaveLength(2);
    expect(cells[0]).toMatchObject({ kind: 'rect', y: 10.8, height: 99.36 });
    expect(item.scene.nodes.find((n) => n.id === 'p1')).toMatchObject({ kind: 'ellipse' });
  });
  it('paints the full frame at mid-in (350 ms)', () => {
    const frame = reworkFrame29(item, 'in', 350);
    expect(round(frame.nodes)).toMatchInlineSnapshot(`
      [
        {
          "clipPath": "inset(0 30% 0 0)",
          "id": "p0-0",
          "opacity": 1,
          "rect": {
            "height": 99.36,
            "width": 576,
            "x": 76.8,
            "y": 10.8,
          },
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "clipPath": "inset(0 30% 0 0)",
          "id": "p0-1",
          "opacity": 1,
          "rect": {
            "height": 99.36,
            "width": 499.2,
            "x": 691.2,
            "y": 10.8,
          },
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "id": "p2",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
          "strokeProgress": 0.675,
        },
        {
          "ellipse": {
            "cx": 741.12,
            "cy": 117.936,
            "rx": 11.52,
            "ry": 11.52,
          },
          "id": "p1",
          "opacity": 1,
          "point": [
            741.12,
            117.936,
          ],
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
