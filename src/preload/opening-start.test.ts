import { describe, expect, it } from 'vitest';
import { openingStartArg } from '../shared/opening-light';
import { markOpeningStart, type OpeningStartRoot } from './opening-start';

const root = (): OpeningStartRoot => ({ dataset: {}, style: { backgroundColor: '' } });

describe('the opening’s warm first frame (alpha.28)', () => {
  it('marks <html> with the reveal’s field when Main says the opening plays', () => {
    const html = root();
    expect(markOpeningStart(html, ['electron', openingStartArg('#f6ead3')])).toBe(true);
    expect(html.dataset['openingStart']).toBe('#f6ead3');
    expect(html.style.backgroundColor).toBe('#f6ead3');
  });

  it('leaves <html> alone otherwise, or for anything not a colour', () => {
    for (const argv of [['electron', '--type=renderer'], ['--drashti-opening-start=black;x']]) {
      const html = root();
      expect(markOpeningStart(html, argv)).toBe(false);
      expect(html).toEqual(root());
    }
  });
});
