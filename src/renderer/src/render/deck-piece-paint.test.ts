import { expect, it } from 'vitest';
import { paintDeckPiece } from './deck-target-paint';

/*
 * alpha.28, exact motion: a Fly by paragraph (lect82, 4 times: each paragraph in from the slide's bottom edge, 500 ms),
 * drawn on each piece of the paragraph (a run of its words, its list mark) as the engine's frame of that paragraph says.
 * PowerPoint's own movie of lect82 (11 Dec 2026): each paragraph's top starts at the slide's bottom edge and moves
 * evenly to its place.
 */

function piece(position = '') {
  const writes: string[] = [];
  const style = new Proxy(
    { opacity: '', position, left: '', top: '' },
    {
      set(target, key, value: string) {
        writes.push(String(key));
        return Reflect.set(target, key, value);
      },
    },
  );
  return { style, writes };
}

it('moves a built paragraph’s piece by its own offset where it is laid out, and takes the offset off once in place', () => {
  const { style, writes } = piece();
  paintDeckPiece(style, 1, 0, 352.5);
  expect(style).toEqual({ opacity: '', position: 'relative', left: '0px', top: '352.5px' });
  writes.length = 0;
  paintDeckPiece(style, 1, 0, 352.5);
  expect(writes).toEqual([]);
  paintDeckPiece(style, 0.5, 0, 0);
  expect(style).toEqual({ opacity: '0.5', position: '', left: '', top: '' });
});

it('leaves a piece’s own position alone when its paragraph never moves', () => {
  const { style, writes } = piece('relative');
  paintDeckPiece(style, 0, 0, 0);
  paintDeckPiece(style, 1, 0, 0);
  expect(style.position).toBe('relative');
  expect(writes).toEqual(['opacity', 'opacity']);
});
