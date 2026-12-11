import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Art, ART_SLOTS, DARK_ONLY } from './Art';

/*
 * Drashti's own art (alpha.28, ui29 P13): its slots (src/main/art-files.test.ts checks their files), and a place with
 * art first drawn as it always was, with no picture: the operator window's first drawing holds none.
 */
describe('Drashti’s art', () => {
  it('has the slots the art was made for', () => {
    expect([...ART_SLOTS]).toEqual([
      'emblem-topbar',
      'emblem-welcome',
      'emblem-opening',
      'empty',
      'empty-compact',
      'empty-start',
      'about',
    ]);
    expect([...DARK_ONLY]).toEqual(['emblem-opening']);
  });

  it('first draws the drawing it always had, and no picture', () => {
    const html = renderToStaticMarkup(
      createElement(Art, {
        slot: 'emblem-topbar',
        width: 24,
        height: 24,
        children: createElement('svg', { 'data-mark': '' }),
      }),
    );
    expect(html).toBe('<svg data-mark=""></svg>');
    expect(html).not.toContain('<img');
  });
});
