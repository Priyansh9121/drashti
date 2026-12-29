import { describe, expect, it } from 'vitest';
import { openingPhotoArg, openingStartArg } from '../shared/wallpapers/opening-light';
import { markOpeningStart, type OpeningStartRoot } from './opening-start';

const root = (): OpeningStartRoot => ({
  dataset: {},
  style: {
    backgroundColor: '',
    backgroundImage: '',
    backgroundPosition: '',
    backgroundSize: '',
    backgroundRepeat: '',
    backgroundAttachment: '',
  },
});

describe('the opening’s warm first frame (alpha.28)', () => {
  it('marks <html> with the opening’s field when Main says the opening plays', () => {
    const html = root();
    expect(markOpeningStart(html, ['electron', openingStartArg('#f6ead3')])).toBe(true);
    expect(html.dataset['openingStart']).toBe('#f6ead3');
    expect(html.style.backgroundColor).toBe('#f6ead3');
    // No photo given: the field alone.
    expect(html.style.backgroundImage).toBe('');
  });

  it('paints the photo it plays from the first frame, whole and centred, when Main gives it (the owner, 11 Dec ~23:54)', () => {
    const html = root();
    const photo = 'drashti-media://opening-default/photo';
    expect(markOpeningStart(html, ['electron', openingStartArg('#4b2e17'), openingPhotoArg(photo)])).toBe(
      true,
    );
    expect(html.style).toEqual({
      backgroundColor: '#4b2e17',
      backgroundImage: `url("${photo}")`,
      backgroundPosition: 'center',
      backgroundSize: 'contain',
      backgroundRepeat: 'no-repeat',
      backgroundAttachment: 'fixed',
    });
  });

  it('never paints a photo that is not one of Drashti’s own addresses, nor one without the opening’s colour', () => {
    for (const bad of [
      'https://example.com/x.jpg',
      'file:///etc/x.jpg',
      'drashti-media://opening/x")',
      'drashti-media://opening/x y',
      'drashti-media://opening/x\\',
    ]) {
      const html = root();
      expect(markOpeningStart(html, [openingStartArg('#f6ead3'), openingPhotoArg(bad)])).toBe(true);
      expect(html.style.backgroundImage, bad).toBe('');
    }
    const html = root();
    expect(markOpeningStart(html, [openingPhotoArg('drashti-media://opening-default/photo')])).toBe(false);
    expect(html).toEqual(root());
  });

  it('a film fills the window from its first picture; a photo is shown whole', () => {
    const sizeOf = (url: string) => {
      const html = root();
      markOpeningStart(html, [openingStartArg('#020204'), openingPhotoArg(url)]);
      return html.style.backgroundSize;
    };
    expect(sizeOf('drashti-media://opening-film/doors/dark')).toBe('cover');
    expect(sizeOf('drashti-media://opening-default/photo')).toBe('contain');
  });

  it('leaves <html> alone otherwise, or for anything not a colour', () => {
    for (const argv of [['electron', '--type=renderer'], ['--drashti-opening-start=black;x']]) {
      const html = root();
      expect(markOpeningStart(html, argv)).toBe(false);
      expect(html).toEqual(root());
    }
  });
});
