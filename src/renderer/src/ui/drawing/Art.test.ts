import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Art, ART_SLOTS, DARK_ONLY } from './Art';

/*
 * Drashti's own art (alpha.28, ui29 P13): its slots (tests/rules/code/art-files.test.ts checks their files), and a place with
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

  it('first draws the drawing it always had in the place’s box, and no picture', () => {
    const html = renderToStaticMarkup(
      createElement(Art, {
        slot: 'emblem-topbar',
        width: 24,
        height: 24,
        children: createElement('svg', { 'data-mark': '' }),
      }),
    );
    // Its box from the start (alpha.28 P13: the places' margins and sizes are the box's, so nothing moves at the swap).
    expect(html).toBe(
      '<span data-art="emblem-topbar" aria-hidden="true" class="inline-grid shrink-0 place-items-center"><span data-art-drawing="" class="col-start-1 row-start-1 grid place-items-center"><svg data-mark=""></svg></span></span>',
    );
    expect(html).not.toContain('<img');
  });

  it('keeps the drawing’s box where it is larger than the picture (the lit lamp: 1.7 × 1.25 its size)', () => {
    const html = renderToStaticMarkup(
      createElement(Art, {
        slot: 'emblem-welcome',
        width: 72,
        height: 72,
        box: { width: 122.4, height: 90 },
        className: '-mt-7',
        children: createElement('svg', { 'data-testid': 'lit-lamp' }),
      }),
    );
    expect(html).toBe(
      '<span data-art="emblem-welcome" aria-hidden="true" class="inline-grid shrink-0 place-items-center -mt-7" style="width:122.4px;height:90px"><span data-art-drawing="" class="col-start-1 row-start-1 grid place-items-center"><svg data-testid="lit-lamp"></svg></span></span>',
    );
  });
});
