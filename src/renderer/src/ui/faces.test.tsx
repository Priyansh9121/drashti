import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Faces, fanOf, letterOf } from './Faces';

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

  it('fans out in the room there is: five names at most, and what is left over is the last', () => {
    expect(fanOf(5, 400)).toEqual({ seen: 5, wide: 74 });
    expect(fanOf(9, 460)).toEqual({ seen: 5, wide: 74 });
    // Chat's panel in the smallest window: six places, narrower ones.
    expect(fanOf(9, 340)).toEqual({ seen: 5, wide: 54 });
    expect(fanOf(5, 230)).toEqual({ seen: 3, wide: 54 });
    for (let room = 130; room < 600; room += 7)
      for (let names = 1; names < 12; names += 1) {
        const { seen, wide } = fanOf(names, room);
        expect((names > seen ? seen + 1 : seen) * wide + 14).toBeLessThanOrEqual(room);
        expect(wide).toBeGreaterThanOrEqual(54);
      }
  });
});
