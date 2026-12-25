import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { TemplateScene29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-types';
import { TemplateVectorPlane29 } from './template-vector';

const scene: TemplateScene29 = {
  width: 1280,
  height: 720,
  nodes: [
    {
      id: 'band',
      role: 'integrated-structural-paint',
      kind: 'rect',
      x: 10,
      y: 12,
      width: 80,
      height: 10,
      radius: 2,
      fill: '#c2a26c',
      opacity: 0.6,
    },
    {
      id: 'dot',
      role: 'integrated-structural-paint',
      kind: 'ellipse',
      cx: 100,
      cy: 20,
      rx: 4,
      ry: 3,
      fill: '#ffffff',
      opacity: 1,
    },
    {
      id: 'edge',
      role: 'integrated-structural-paint',
      kind: 'polyline',
      points: [
        [10, 50],
        [50, 80],
      ],
      fill: 'none',
      stroke: '#abcdef',
      strokeWidth: 2,
      opacity: 1,
    },
    {
      id: 'fold',
      role: 'integrated-structural-paint',
      kind: 'polygon',
      points: [
        [60, 50],
        [90, 50],
        [80, 80],
      ],
      fill: '#123456',
      opacity: 1,
    },
    {
      id: 'floor',
      role: 'opaque-reading-ground',
      kind: 'rect',
      x: 0,
      y: 500,
      width: 1100,
      height: 80,
      fill: '#101828',
      opacity: 1,
    },
    {
      id: 'words',
      role: 'placeholder-words',
      kind: 'text',
      slot: 0,
      ground: 'floor',
      x: 12,
      y: 510,
      width: 1080,
      height: 40,
      fontSize: 32,
      lineHeight: 40,
      font: 'Noto Sans Gujarati',
      weight: 700,
      align: 'left',
      casing: 'as-typed',
      clip: 'none',
      holdTransform: 'none',
      fill: '#ffffff',
      opacity: 1,
    },
  ],
};
const draw = (value = scene) => renderToStaticMarkup(createElement(TemplateVectorPlane29, { scene: value }));

describe('generic abstract vector projection without registering a template', () => {
  it('draws all four geometry kinds with separate cached paint and light targets', () => {
    const html = draw();
    expect(html).toContain('viewBox="0 0 1280 720"');
    expect(html.match(/data-lt29-target=/gu)).toHaveLength(4);
    expect(html.match(/data-lt29-shape=/gu)).toHaveLength(4);
    expect(html.match(/data-lt29-light=/gu)).toHaveLength(4);
    for (const tag of ['rect', 'ellipse', 'polyline', 'polygon']) expect(html).toContain('<' + tag);
    expect(html).toContain('points="10,50 50,80"');
    expect(html).toContain('fill="#c2a26c"');
    expect(html).toContain('opacity="0.6"');
  });
  it('leaves words, opaque floors and own-logo/media rendering outside the ornament plane', () => {
    const html = draw();
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('focusable="false"');
    expect(html).not.toContain('data-lt29-target="floor"');
    expect(html).not.toContain('data-lt29-target="words"');
    expect(html).not.toMatch(/<(text|image|foreignObject|video|canvas)\b/u);
    expect(html).toContain('pointer-events:none');
  });
  it('is deterministic and leaves the authored input unchanged', () => {
    const before = JSON.stringify(scene),
      first = draw();
    expect(first).not.toBe('');
    expect(draw()).toBe(first);
    expect(JSON.stringify(scene)).toBe(before);
  });
  it('refuses asset URLs, malformed geometry and duplicate source IDs', () => {
    const first = scene.nodes[0];
    if (first?.kind !== 'rect') throw new Error('Fixture');
    for (const change of [{ fill: 'url(https://example.test/mark.svg)' }, { width: Number.NaN }])
      expect(draw({ ...scene, nodes: [{ ...first, ...change }] })).toBe('');
    expect(draw({ ...scene, nodes: [first, first] })).toBe('');
  });
});
