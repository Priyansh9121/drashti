import { describe, expect, it } from 'vitest';
import { reworkFrame29 } from './lt-rework-frame-29';
import { LT_REWORK_GLINT_EDGE_ITEM_29 as item } from './lt-rework-glint-edge-scene-29';

const round = (v: unknown): unknown =>
  JSON.parse(
    JSON.stringify(v, (_k, x: unknown) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x)),
  );

describe('glint-edge scene and painted frame', () => {
  it('has the JSON part ids at the JSON geometry, plus the two word and ground regions', () => {
    const ids = item.scene.nodes.map((n) => n.id);
    for (const part of item.design.parts) {
      const nodes = item.scene.nodes.filter((n) => item.refs.get(n.id)?.part === part.id);
      expect(nodes.length, part.id).toBeGreaterThan(0);
    }
    expect(ids).toEqual(expect.arrayContaining(['ground-0', 'ground-1', 'words-0', 'words-1']));
    expect(item.scene.nodes.flatMap((n) => (n.kind === 'text' ? [n.slot] : []))).toEqual([0, 1]);
    expect(item.scene.nodes.filter((n) => n.id.startsWith('p0-'))).toHaveLength(12);
    expect(item.scene.nodes.filter((n) => n.id.startsWith('p1-'))).toHaveLength(12);
    const col = item.scene.nodes.find((n) => n.id === 'p1-11');
    expect(col).toMatchObject({ kind: 'rect', x: 1760, y: 10.8, width: 160, height: 194.4 });
  });
  it('paints the full frame at mid-in (350 ms)', () => {
    const frame = reworkFrame29(item, 'in', 350);
    expect(round(frame.nodes)).toMatchInlineSnapshot(`
      [
        {
          "id": "p1-0",
          "opacity": 1,
          "rect": {
            "height": 194.4,
            "width": 160,
            "x": 0,
            "y": 10.8,
          },
          "scaleX": 1,
          "scaleY": 0.711,
        },
        {
          "id": "p1-1",
          "opacity": 1,
          "rect": {
            "height": 194.4,
            "width": 160,
            "x": 160,
            "y": 10.8,
          },
          "scaleX": 1,
          "scaleY": 0.711,
        },
        {
          "id": "p1-2",
          "opacity": 1,
          "rect": {
            "height": 194.4,
            "width": 160,
            "x": 320,
            "y": 10.8,
          },
          "scaleX": 1,
          "scaleY": 0.711,
        },
        {
          "id": "p1-3",
          "opacity": 1,
          "rect": {
            "height": 194.4,
            "width": 160,
            "x": 480,
            "y": 10.8,
          },
          "scaleX": 1,
          "scaleY": 0.711,
        },
        {
          "id": "p1-4",
          "opacity": 1,
          "rect": {
            "height": 194.4,
            "width": 160,
            "x": 640,
            "y": 10.8,
          },
          "scaleX": 1,
          "scaleY": 0.711,
        },
        {
          "id": "p1-5",
          "opacity": 1,
          "rect": {
            "height": 194.4,
            "width": 160,
            "x": 800,
            "y": 10.8,
          },
          "scaleX": 1,
          "scaleY": 0.711,
        },
        {
          "id": "p1-6",
          "opacity": 1,
          "rect": {
            "height": 194.4,
            "width": 160,
            "x": 960,
            "y": 10.8,
          },
          "scaleX": 1,
          "scaleY": 0.711,
        },
        {
          "id": "p1-7",
          "opacity": 1,
          "rect": {
            "height": 194.4,
            "width": 160,
            "x": 1120,
            "y": 10.8,
          },
          "scaleX": 1,
          "scaleY": 0.711,
        },
        {
          "id": "p1-8",
          "opacity": 1,
          "rect": {
            "height": 194.4,
            "width": 160,
            "x": 1280,
            "y": 10.8,
          },
          "scaleX": 1,
          "scaleY": 0.711,
        },
        {
          "id": "p1-9",
          "opacity": 1,
          "rect": {
            "height": 194.4,
            "width": 160,
            "x": 1440,
            "y": 10.8,
          },
          "scaleX": 1,
          "scaleY": 0.711,
        },
        {
          "id": "p1-10",
          "opacity": 1,
          "rect": {
            "height": 194.4,
            "width": 160,
            "x": 1600,
            "y": 10.8,
          },
          "scaleX": 1,
          "scaleY": 0.711,
        },
        {
          "id": "p1-11",
          "opacity": 1,
          "rect": {
            "height": 194.4,
            "width": 160,
            "x": 1760,
            "y": 10.8,
          },
          "scaleX": 1,
          "scaleY": 0.711,
        },
        {
          "ellipse": {
            "cx": 80,
            "cy": 3.24,
            "rx": 3.24,
            "ry": 3.24,
          },
          "id": "p0-0",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "ellipse": {
            "cx": 240,
            "cy": 3.24,
            "rx": 3.24,
            "ry": 3.24,
          },
          "id": "p0-1",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "ellipse": {
            "cx": 400,
            "cy": 3.24,
            "rx": 3.24,
            "ry": 3.24,
          },
          "id": "p0-2",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "ellipse": {
            "cx": 560,
            "cy": 3.24,
            "rx": 3.24,
            "ry": 3.24,
          },
          "id": "p0-3",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "ellipse": {
            "cx": 720,
            "cy": 3.24,
            "rx": 3.24,
            "ry": 3.24,
          },
          "id": "p0-4",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "ellipse": {
            "cx": 880,
            "cy": 3.24,
            "rx": 3.24,
            "ry": 3.24,
          },
          "id": "p0-5",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "ellipse": {
            "cx": 1040,
            "cy": 3.24,
            "rx": 3.24,
            "ry": 3.24,
          },
          "id": "p0-6",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "ellipse": {
            "cx": 1200,
            "cy": 3.24,
            "rx": 3.24,
            "ry": 3.24,
          },
          "id": "p0-7",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "ellipse": {
            "cx": 1360,
            "cy": 3.24,
            "rx": 3.24,
            "ry": 3.24,
          },
          "id": "p0-8",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "ellipse": {
            "cx": 1520,
            "cy": 3.24,
            "rx": 3.24,
            "ry": 3.24,
          },
          "id": "p0-9",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "ellipse": {
            "cx": 1680,
            "cy": 3.24,
            "rx": 3.24,
            "ry": 3.24,
          },
          "id": "p0-10",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "ellipse": {
            "cx": 1840,
            "cy": 3.24,
            "rx": 3.24,
            "ry": 3.24,
          },
          "id": "p0-11",
          "opacity": 1,
          "scaleX": 1,
          "scaleY": 1,
        },
        {
          "id": "p2",
          "opacity": 1,
          "scaleX": 0.25,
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
