import { describe, expect, it } from 'vitest';
import { TEMPLATE_DESIGNS_29 } from './lower-third-template-data-29';
import { templateReadingLayout29 } from './lower-third-template-reading-29';
import type { TemplateScene29 } from './lower-third-template-types-29';

const scene: TemplateScene29 = {
  width: 1280,
  height: 720,
  nodes: [
    {
      id: 'g0',
      kind: 'rect',
      role: 'opaque-reading-ground',
      x: 40,
      y: 450,
      width: 500,
      height: 60,
      fill: '#101828',
      opacity: 1,
    },
    {
      id: 'g1',
      kind: 'rect',
      role: 'opaque-reading-ground',
      x: 40,
      y: 530,
      width: 500,
      height: 50,
      fill: '#101828',
      opacity: 1,
    },
    {
      id: 'w0',
      kind: 'text',
      role: 'placeholder-words',
      slot: 0,
      ground: 'g0',
      x: 56,
      y: 464,
      width: 468,
      height: 32,
      fontSize: 24,
      lineHeight: 32,
      font: 'Noto Sans',
      weight: 700,
      align: 'left',
      casing: 'as-typed',
      clip: 'none',
      holdTransform: 'none',
      fill: '#ffffff',
      opacity: 1,
    },
    {
      id: 'w1',
      kind: 'text',
      role: 'placeholder-words',
      slot: 1,
      ground: 'g1',
      x: 56,
      y: 545,
      width: 468,
      height: 20,
      fontSize: 16,
      lineHeight: 20,
      font: 'Noto Sans',
      weight: 500,
      align: 'left',
      casing: 'as-typed',
      clip: 'none',
      holdTransform: 'none',
      fill: '#ffffff',
      opacity: 1,
    },
  ],
};

describe('native shaped-word measurements inside authored reading architecture', () => {
  it.each(TEMPLATE_DESIGNS_29)(
    '$id keeps its unchanged default word/floor geometry and actual saved words',
    (design) => {
      const lines = design.template.input.lines;
      const before = JSON.stringify(design.scene);
      const layout = templateReadingLayout29(design.scene, lines);
      expect(layout, design.id).not.toBeNull();
      expect(layout?.overset, design.id).toBe(false);
      for (const word of layout?.words ?? []) {
        expect(word.source, word.source.id).toEqual(
          design.scene.nodes.find((node) => node.id === word.source.id),
        );
        expect(word.text).toBe(lines[word.source.slot]?.trim());
      }
      for (const ground of layout?.grounds ?? [])
        expect(ground.source).toEqual(design.scene.nodes.find((node) => node.id === ground.source.id));
      expect(JSON.stringify(design.scene)).toBe(before);
    },
  );
  it('expands an opaque floor around native wrapped height, keeps its gap and holds the bottom anchor', () => {
    const layout = templateReadingLayout29(scene, ['Long name', 'Role'], new Map([['w0', 96]]));
    expect(
      layout?.grounds.map((item) => ({ id: item.source.id, y: item.source.y, height: item.source.height })),
    ).toEqual([
      { id: 'g0', y: 386, height: 124 },
      { id: 'g1', y: 530, height: 50 },
    ]);
    expect(
      layout?.words.map((item) => ({ id: item.source.id, y: item.source.y, height: item.height })),
    ).toEqual([
      { id: 'w0', y: 400, height: 96 },
      { id: 'w1', y: 545, height: 20 },
    ]);
    expect(layout?.overset).toBe(false);
  });
  it('retains the third native line in a two-slot design and binds its opacity to the existing role', () => {
    const words = ['Name', 'Role', 'ગુજરાતી શબ્દો <>&'];
    const layout = templateReadingLayout29(scene, words);
    expect(layout?.words.map((item) => item.text)).toEqual(words);
    const third = layout?.words[2],
      ground = layout?.grounds[2];
    expect(third?.source.slot).toBe(2);
    expect(third?.follows).toBe('w1');
    expect(ground?.follows).toBe('w1');
    expect(third?.source.ground).toBe(ground?.source.id);
    expect(ground?.source.fill).toBe('#101828');
    expect(layout?.overset).toBe(false);
  });
  it('reports impossible measured height for the native fit search instead of cutting words', () => {
    const layout = templateReadingLayout29(scene, ['Name', 'Role'], new Map([['w0', 1000]]));
    expect(layout?.overset).toBe(true);
    expect(layout?.words[0]?.height).toBe(1000);
  });
  it('refuses invalid native measurements and leaves source records unchanged', () => {
    const before = JSON.stringify(scene);
    expect(templateReadingLayout29(scene, ['Name'], new Map([['w0', Number.NaN]]))).toBeNull();
    expect(templateReadingLayout29(scene, ['Name'], new Map([['w0', -1]]))).toBeNull();
    expect(templateReadingLayout29(scene, ['', '', ''])).toBeNull();
    expect(JSON.stringify(scene)).toBe(before);
  });
});
