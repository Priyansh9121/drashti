import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FlipAcross, FlipDown } from './icons';

/*
 * The library's own names for these two came to mean the other picture (lucide 1.x renamed them): Flip across showed
 * the picture of up and down, in the slide editor, the Picture editor and Edit Video (alpha.31).
 */
describe('a flip shows the way it flips', () => {
  it('across: two halves left and right of an upright line', () => {
    const drawn = renderToStaticMarkup(<FlipAcross />);
    expect(drawn).toContain('M12 2v2');
    expect(drawn).toContain('M12 20v2');
  });
  it('up and down: two halves above and below a level line', () => {
    const drawn = renderToStaticMarkup(<FlipDown />);
    expect(drawn).toContain('M4 12H2');
    expect(drawn).toContain('M22 12h-2');
  });
});
