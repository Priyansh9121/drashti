import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Faces, fanFrom, letterOf } from './Faces';

describe('who is connected, as round letters', () => {
  it('takes a name’s first letter, whole in any script', () => {
    expect(letterOf('Placeholder phone')).toBe('P');
    expect(letterOf(' (stage) tablet 2')).toBe('S');
    // A Gujarati letter with its vowel sign is one letter.
    expect(letterOf('કિ ગુ')).toBe('કિ');
    expect(letterOf('  …  ')).toBe('');
  });

  it('shows three and how many more, and says every name', () => {
    const html = renderToStaticMarkup(<Faces what="Connected" names={['Ab', 'Bc', 'Cd', 'De', 'Ef']} />);
    expect(html.match(/data-face=""/gu)).toHaveLength(4);
    expect(html).toContain('+2');
    expect(html).toContain('aria-label="Connected: Ab, Bc, Cd, De, Ef"');
  });

  it('is not there when nobody is', () => {
    expect(renderToStaticMarkup(<Faces what="Connected" names={[]} />)).toBe('');
  });

  it('fans out from where the round letters lay: both in the middle, and all from three places at most', () => {
    // Three: 18 px apart, then 74.
    expect([0, 1, 2].map((at) => fanFrom(at, 3))).toEqual([56, 0, -56]);
    const five = [0, 1, 2, 3, 4].map((at) => fanFrom(at, 5) + at * 74);
    expect(five[3]).toBe(five[4]);
    expect((five[1] ?? 0) - (five[0] ?? 0)).toBe(18);
  });
});
