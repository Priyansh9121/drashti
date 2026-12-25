import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { wallpaperMissing } from '../../../shared/wallpapers/wallpaper-missing';
import type { Wallpaper, WallpapersView } from '../../../shared/wallpapers/wallpapers';
import { WALLPAPER_ROW_MISSING_NOTE, WallpaperRowView } from './WallpaperRow';

/*
 * alpha.29 (RC14; design-zones/BUILD-SPEC.md 1b: "Nothing the alpha.28 panel does is lost"; QA24-WALLBLACK-1, bughunt
 * S1-1): alpha.28's Wallpapers panel, always in sight, marked a chosen wallpaper whose pictures are missing or still to
 * convert, and said so with Find…. In the arrangements that panel is drawn only in the Wallpaper row's open picker, so
 * the shut row said nothing: its thumbnail went black, or quietly showed the next picture. The row now carries the
 * tile's mark and the panel's words (shared/wallpaper-missing, never a copy), its name unchanged. English and Gujarati
 * names; placeholder pictures.
 */

const GU_NAME = 'ઠાકોરજી દર્શન';
const GU_FILE = 'ઠાકોરજી દર્શન.png';

const wallpaperOf = (name: string, pictures: Wallpaper['pictures']): Wallpaper => ({
  id: 'placeholder-wallpaper',
  name,
  pictures,
  secondsEach: 10,
  fadeMs: 1000,
});

const viewOf = (wallpaper: Wallpaper, chosen = true): WallpapersView => ({
  wallpapers: [wallpaper],
  chosenId: chosen ? wallpaper.id : null,
  quotesToDraw: null,
});

const draw = (view: WallpapersView | null, on = false) =>
  renderToStaticMarkup(
    createElement(WallpaperRowView, {
      on,
      view,
      keyText: 'F12',
      run: () => undefined,
      onChoose: () => undefined,
    }),
  );

const tag = (html: string, testId: string) =>
  new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>`, 'u').exec(html)?.[0] ?? '';
const note = (html: string) =>
  new RegExp(`<span id="${WALLPAPER_ROW_MISSING_NOTE}" hidden="">([^<]*)</span>`, 'u').exec(html)?.[1] ??
  null;
const unescape = (text: string | null) =>
  text?.replaceAll('&quot;', '"').replaceAll('&#x27;', "'").replaceAll('&amp;', '&') ?? null;

describe('the shut Wallpaper row says what alpha.28’s panel said of the chosen wallpaper', () => {
  it.each([
    ['English', 'Placeholder wallpaper', 'Placeholder wallpaper.png'],
    ['Gujarati', GU_NAME, GU_FILE],
  ])(
    'its one picture missing (%s): the mark over the whole thumbnail, its words, Find… pointed at',
    (_, name, file) => {
      const wallpaper = wallpaperOf(name, [{ mediaId: 'placeholder-picture', name: file, missing: true }]);
      const html = draw(viewOf(wallpaper));
      const main = tag(html, 'wallpaper-button');
      expect(main).toContain('data-missing="all"');
      expect(main).toContain(`aria-describedby="${WALLPAPER_ROW_MISSING_NOTE}"`);
      expect(main).toContain(`title="Wallpaper: ${name}, its picture is missing"`);
      expect(html).toContain('data-testid="wallpaper-row-missing"');
      expect(html).toMatch(
        /class="arrangement-wallpaper-thumbnail" data-wallpaper-thumbnail="" data-missing="all"/u,
      );
      expect(unescape(note(html))).toBe(
        `The wallpaper’s picture is missing: “${file}”. With nothing up, the screens show black. Find… is in Choose the wallpaper.`,
      );
      // The words are the shared ones (the panel's notice), never a copy of them.
      expect(unescape(note(html))).toContain(wallpaperMissing(wallpaper)?.notice ?? 'none');
    },
  );

  it.each([
    ['English', 'Placeholder wallpaper', 'Placeholder gone.png'],
    ['Gujarati', GU_NAME, GU_FILE],
  ])(
    'one of its pictures missing (%s): the next one shows, the mark in its corner, the words say the others go round',
    (_, name, file) => {
      const wallpaper = wallpaperOf(name, [
        { mediaId: 'placeholder-gone', name: file, missing: true },
        { mediaId: 'placeholder-here', name: 'Placeholder here.png', missing: false },
      ]);
      const html = draw(viewOf(wallpaper));
      expect(tag(html, 'wallpaper-button')).toContain('data-missing="some"');
      expect(html).toMatch(
        /class="arrangement-wallpaper-thumbnail" data-wallpaper-thumbnail="placeholder-here" data-missing="some"/u,
      );
      expect(tag(html, 'wallpaper-button')).toContain(`title="Wallpaper: ${name}, 1 of them missing"`);
      expect(unescape(note(html))).toBe(
        `One of the wallpaper’s pictures is missing: “${file}”. The others go round on the screens. Find… is in Choose the wallpaper.`,
      );
    },
  );

  it('its photo still to convert: marked and said, with no Find… (nothing to look for)', () => {
    const wallpaper = wallpaperOf(GU_NAME, [
      { mediaId: 'placeholder-photo', name: 'ઠાકોરજી.heic', missing: false, unplayable: 'Needs conversion' },
    ]);
    const html = draw(viewOf(wallpaper));
    expect(tag(html, 'wallpaper-button')).toContain('data-missing="all"');
    expect(tag(html, 'wallpaper-button')).toContain(
      `title="Wallpaper: ${GU_NAME}, its picture needs conversion"`,
    );
    expect(unescape(note(html))).toBe(
      'The wallpaper’s picture needs conversion: “ઠાકોરજી.heic”. Convert it in Media. With nothing up, the screens show black.',
    );
  });

  it('a wallpaper with no picture at all: marked and said', () => {
    const html = draw(viewOf(wallpaperOf('Placeholder wallpaper', [])));
    expect(tag(html, 'wallpaper-button')).toContain('data-missing="none"');
    expect(unescape(note(html))).toBe(
      'The wallpaper has no picture. With nothing up, the screens show black. Drop a picture on it, or choose another.',
    );
  });

  it('keeps its name, "Wallpaper" or "Wallpaper is on" and its key, whatever is missing', () => {
    const wallpaper = wallpaperOf(GU_NAME, [
      { mediaId: 'placeholder-picture', name: GU_FILE, missing: true },
    ]);
    for (const on of [false, true]) {
      const html = draw(viewOf(wallpaper), on);
      const words = /<span class="arrangement-wallpaper-words">([^<]*)<\/span>/u.exec(html)?.[1];
      expect(words).toBe(on ? 'Wallpaper is on' : 'Wallpaper');
      expect(html).toContain('F12');
      // The mark is drawn in the thumbnail, which is hidden from a screen reader: the description says it once.
      expect(html).toMatch(/<span class="arrangement-wallpaper-thumbnail"[^>]*aria-hidden="true"/u);
    }
  });

  it('says nothing when the chosen wallpaper’s pictures are all there, or none is chosen', () => {
    const fine = wallpaperOf(GU_NAME, [{ mediaId: 'placeholder-picture', name: GU_FILE, missing: false }]);
    for (const view of [viewOf(fine), viewOf(fine, false), null]) {
      const html = draw(view);
      expect(html).not.toContain('data-missing');
      expect(html).not.toContain('aria-describedby');
      expect(html).not.toContain('wallpaper-row-missing');
    }
    // A missing wallpaper that is not the chosen one is the picker's to mark, on its tile.
    const gone = wallpaperOf(GU_NAME, [{ mediaId: 'placeholder-picture', name: GU_FILE, missing: true }]);
    expect(draw(viewOf(gone, false))).not.toContain('wallpaper-row-missing');
  });
});
