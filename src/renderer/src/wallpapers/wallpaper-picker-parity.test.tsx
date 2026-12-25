import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Wallpaper, WallpapersView } from '../../../shared/wallpapers/wallpapers';
import type * as HelpStore from '../help/help-store';
import type * as WallpaperStore from './wallpaper-store';
import { WallpaperPickerView } from './WallpaperPicker';
import { pickerKeeps } from './wallpaper-picker';

/*
 * alpha.29 (RC14; design-zones/BUILD-SPEC.md 1b: "Nothing the alpha.28 panel does is lost", "A wallpaper whose
 * pictures are missing keeps alpha.28's mark and Find…"): the Wallpaper row's picker draws alpha.28's panel itself, so
 * its missing and convert marks, the chosen one's notice with Find… and the wallpapers' ? are the panel's own, never
 * copies; here they are checked in the picker, in English and Gujarati, with the picker's look for them. And its ?
 * holds its room with Help off (middle-help:152): Help coming never wraps the hint line nor moves the heading.
 */

const data = vi.hoisted(() => {
  const state: { view: WallpapersView; editing: null; asking: null } = {
    view: { wallpapers: [], chosenId: null, quotesToDraw: null },
    editing: null,
    asking: null,
  };
  return { state };
});
// Help on or off as each case says: server drawing reads a store's first state, never one set after it.
const help = vi.hoisted(() => ({ state: { on: false, alt: false, round: 0 } }));
vi.mock('../help/help-store', async (load) => {
  const actual = await load<typeof HelpStore>();
  const useHelp = Object.assign((select: (state: typeof help.state) => unknown) => select(help.state), {
    getState: () => help.state,
    setState: (next: Partial<typeof help.state>) => Object.assign(help.state, next),
    subscribe: () => () => undefined,
  });
  return { ...actual, useHelp };
});
vi.mock('./wallpaper-store', async (load) => {
  const actual = await load<typeof WallpaperStore>();
  return { ...actual, useWallpapers: (select: (state: typeof data.state) => unknown) => select(data.state) };
});

const GU_NAME = 'ઠાકોરજી દર્શન';
const GU_FILE = 'ઠાકોરજી દર્શન.png';

const wallpaperOf = (id: string, name: string, pictures: Wallpaper['pictures']): Wallpaper => ({
  id,
  name,
  pictures,
  secondsEach: 10,
  fadeMs: 1000,
});

const drawPicker = (wallpapers: Wallpaper[], chosenId: string | null) => {
  data.state.view = { wallpapers, chosenId, quotesToDraw: null };
  vi.stubGlobal('document', { readyState: 'loading' });
  return renderToStaticMarkup(
    createElement(WallpaperPickerView, {
      onClose: () => undefined,
      box: { left: 6, bottom: 78, width: 212, maxHeight: 505 },
    }),
  );
};

const tile = (html: string, id: string) =>
  new RegExp(`<button[^>]*data-wallpaper-id="${id}"[^>]*>.*?</button>`, 'u').exec(html)?.[0] ?? '';
const textOf = (html: string, testId: string) =>
  new RegExp(`data-testid="${testId}"[^>]*>(.*?)</(?:span|p|div)>`, 'u')
    .exec(html)?.[1]
    ?.replace(/<[^>]+>/gu, '') ?? null;
const hint = (html: string) => /<div class="wallpaper-picker-hint">(.*?)<\/div>/u.exec(html)?.[1] ?? '';

afterEach(() => {
  vi.unstubAllGlobals();
  help.state.on = false;
  data.state.view = { wallpapers: [], chosenId: null, quotesToDraw: null };
});

describe('the picker keeps alpha.28’s marks and Find… for a wallpaper whose pictures are missing', () => {
  it.each([
    ['English', 'Placeholder wallpaper', 'Placeholder wallpaper.png'],
    ['Gujarati', GU_NAME, GU_FILE],
  ])(
    'the chosen one’s picture gone (%s): its tile’s words, the notice under the head with Find…',
    (_, name, file) => {
      const gone = wallpaperOf('gone', name, [{ mediaId: 'placeholder-picture', name: file, missing: true }]);
      const html = drawPicker([gone], gone.id);
      const goneTile = tile(html, 'gone');
      expect(goneTile).toContain('data-missing="all"');
      expect(goneTile).toContain(`aria-label="${name}, its picture is missing"`);
      expect(textOf(goneTile, 'wallpaper-missing')).toBe('Picture missing');
      expect(goneTile).toContain('In use');
      expect(textOf(html, 'wallpaper-missing-notice')).toBe(
        `The wallpaper’s picture is missing: “${file}”. With nothing up, the screens show black.`,
      );
      expect(html).toContain('data-testid="wallpaper-find-missing"');
      // The notice comes after the head and before the tiles.
      expect(html.indexOf('data-testid="wallpaper-picker-close"')).toBeLessThan(
        html.indexOf('data-testid="wallpaper-missing-notice"'),
      );
      expect(html.indexOf('data-testid="wallpaper-missing-notice"')).toBeLessThan(
        html.indexOf('data-wallpaper-grid'),
      );
    },
  );

  it('one of two pictures gone, on an unchosen one: its mark with its number and its count, no notice', () => {
    const some = wallpaperOf('some', GU_NAME, [
      { mediaId: 'placeholder-gone', name: GU_FILE, missing: true },
      { mediaId: 'placeholder-here', name: 'Placeholder here.png', missing: false },
    ]);
    const fine = wallpaperOf('fine', 'Placeholder fine', [
      { mediaId: 'placeholder-fine', name: 'Placeholder fine.png', missing: false },
    ]);
    const html = drawPicker([some, fine], fine.id);
    const someTile = tile(html, 'some');
    expect(someTile).toContain('data-missing="some"');
    expect(someTile).toContain(`aria-label="${GU_NAME}, 2 pictures in turn, 1 of them missing"`);
    expect(textOf(someTile, 'wallpaper-some-missing')).toBe('1');
    expect(textOf(someTile, 'wallpaper-count')).toBe('2 pictures');
    expect(tile(html, 'fine')).not.toContain('data-missing');
    expect(html).not.toContain('wallpaper-missing-notice');
  });

  it('a photo still to convert: Convert picture on its tile, the notice with no Find…', () => {
    const photo = wallpaperOf('photo', GU_NAME, [
      { mediaId: 'placeholder-photo', name: 'ઠાકોરજી.heic', missing: false, unplayable: 'Needs conversion' },
    ]);
    const html = drawPicker([photo], photo.id);
    expect(textOf(tile(html, 'photo'), 'wallpaper-missing')).toBe('Convert picture');
    expect(textOf(html, 'wallpaper-missing-notice')).toBe(
      'The wallpaper’s picture needs conversion: “ઠાકોરજી.heic”. Convert it in Media. With nothing up, the screens show black.',
    );
    expect(html).not.toContain('wallpaper-find-missing');
  });
});

describe('the picker’s ? at the end of its hint line', () => {
  const one = wallpaperOf('one', GU_NAME, [
    { mediaId: 'placeholder-picture', name: GU_FILE, missing: false },
  ]);

  it('holds its room while Help is off, the same 24 px as the ? itself, so Help coming moves nothing', () => {
    const off = hint(drawPicker([one], one.id));
    expect(off).toContain('Drag pictures here to add them');
    expect(off).toMatch(
      /<span aria-hidden="true" data-what-is-this-room="" class="inline-block shrink-0 h-6 w-6"><\/span>$/u,
    );
    expect(off).not.toContain('data-what-is-this=""');

    help.state.on = true;
    const on = hint(drawPicker([one], one.id));
    expect(on).toContain('data-testid="what-is-this-wallpapers"');
    expect(on).not.toContain('data-what-is-this-room');
    expect(on).toMatch(/data-testid="what-is-this-wallpapers"[^>]*class="[^"]*\bh-6 w-6\b/u);
  });

  it('is the one wallpapers ? in the picker: none in its head', () => {
    help.state.on = true;
    const html = drawPicker([one], one.id);
    expect(html.match(/data-testid="what-is-this-wallpapers"/gu)).toHaveLength(1);
    expect(hint(html)).toContain('data-testid="what-is-this-wallpapers"');
  });
});

describe('a press outside the picker’s box', () => {
  /** A stand-in element: what it is inside of, by selector, and the card id it belongs to. */
  const element = (inside: Record<string, { id: string } | true> = {}) =>
    ({
      closest: (selector: string) => {
        const hit = inside[selector];
        return hit === undefined ? null : hit === true ? {} : hit;
      },
    }) as unknown as Element;
  const holder = (has: (node: Element) => boolean, controls: string | null = null) => ({
    contains: has,
    querySelector: (selector: string) =>
      controls && selector === `[aria-controls="${controls}"]` ? {} : null,
  });
  const MENUS = '[role="menu"], [role="dialog"], [role="alertdialog"]';
  const CARD = '[data-testid="what-is-this"]';

  it('leaves it open in its own ?’s card (Got it, Open the manual), and shuts it in any other card or place', () => {
    vi.stubGlobal('CSS', { escape: (text: string) => text });
    const inOwnCard = element({ [CARD]: { id: 'card-1' } });
    const inOtherCard = element({ [CARD]: { id: 'card-2' } });
    const nowhere = element();
    const picker = holder(() => false, 'card-1');
    expect(pickerKeeps(inOwnCard, picker, null)).toBe(true);
    expect(pickerKeeps(inOtherCard, picker, null)).toBe(false);
    expect(pickerKeeps(nowhere, picker, null)).toBe(false);
    // Its card shut (no aria-controls on its ?): a card left in the window is another's.
    expect(
      pickerKeeps(
        inOwnCard,
        holder(() => false),
        null,
      ),
    ).toBe(false);
  });

  it('leaves it open wherever the press lands while its question or editor stands over it, and shuts it there else', () => {
    const picker = holder(() => false);
    expect(pickerKeeps(element(), picker, null, true)).toBe(true);
    expect(pickerKeeps(element(), picker, null, false)).toBe(false);
  });

  it('leaves it open, as before, inside it, on its ▾, and in a menu or dialog over it', () => {
    const target = element();
    expect(
      pickerKeeps(
        target,
        holder((node) => node === target),
        null,
      ),
    ).toBe(true);
    expect(
      pickerKeeps(
        target,
        holder(() => false),
        holder((node) => node === target),
      ),
    ).toBe(true);
    expect(
      pickerKeeps(
        element({ [MENUS]: true }),
        holder(() => false),
        null,
      ),
    ).toBe(true);
  });
});
