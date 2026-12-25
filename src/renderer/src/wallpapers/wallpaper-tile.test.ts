import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Wallpaper } from '../../../shared/wallpapers/wallpapers';
import { WallpaperTile } from './WallpapersPanel';

const wallpaper: Wallpaper = {
  id: 'wallpaper',
  name: 'Placeholder wallpaper',
  secondsEach: 10,
  fadeMs: 1500,
  pictures: [{ mediaId: 'picture', name: 'Placeholder.png', missing: true }],
};

describe('a wallpaper tile warning', () => {
  it('keeps its full warning in a tooltip when the narrow tile wraps its words', () => {
    const html = renderToStaticMarkup(createElement(WallpaperTile, { wallpaper, chosen: true }));
    const warning = /<span[^>]*data-testid="wallpaper-missing"[^>]*>/u.exec(html)?.[0];
    expect(warning).toContain('title="Picture missing"');
    expect(html).toContain('aria-label="Placeholder wallpaper, its picture is missing"');
  });
});

describe('a wallpaper in a narrow column (alpha.27 A, ui-flows12: its name whole at 1024 × 645)', () => {
  const twoPictures: Wallpaper = {
    ...wallpaper,
    pictures: [
      { mediaId: 'picture', name: 'Placeholder.png', missing: false },
      { mediaId: 'second', name: 'Placeholder 2.png', missing: false },
    ],
  };
  const html = renderToStaticMarkup(createElement(WallpaperTile, { wallpaper: twoPictures, chosen: true }));
  const button = /<button[^>]*data-testid="wallpaper-tile"[^>]*>/u.exec(html)?.[0] ?? '';
  const classes = (tag: string) => /class="([^"]*)"/u.exec(tag)?.[1]?.split(' ') ?? [];
  const tagOf = (testId: string) =>
    new RegExp(`<span[^>]*data-testid="${testId}"[^>]*>`, 'u').exec(html)?.[0] ?? '';
  const name = /<span title="Placeholder wallpaper"[^>]*>/u.exec(html)?.[0] ?? '';

  it('is a short row there: a 32 × 18 picture, its whole name beside it, its tick and count smaller on the picture', () => {
    expect(classes(button)).toEqual(expect.arrayContaining(['flex', 'items-center', 'gap-1', 'p-0.5']));
    expect(classes(button)).not.toContain('flex-col');
    expect(html).toContain('aspect-video w-8 bg-black');
    expect(classes(name)).toContain('flex-1');
    expect(classes(tagOf('wallpaper-chosen'))).toEqual(
      expect.arrayContaining(['absolute', 'top-px', 'left-px', 'size-3']),
    );
    expect(classes(tagOf('wallpaper-count'))).toEqual(
      expect.arrayContaining(['absolute', 'right-px', 'bottom-px', 'leading-3', 'flex']),
    );
    // Both on the picture: before the name in the row.
    expect(html.indexOf('data-testid="wallpaper-count"')).toBeLessThan(
      html.indexOf('title="Placeholder wallpaper"'),
    );
  });

  it('is a tile again from 15rem, as before: its picture over its name, the tick and the count on its corners', () => {
    expect(classes(button)).toEqual(
      expect.arrayContaining([
        '@[15rem]/wallpaper-list:flex-col',
        '@[15rem]/wallpaper-list:items-stretch',
        '@[15rem]/wallpaper-list:p-1',
      ]),
    );
    expect(html).toContain('@[15rem]/wallpaper-list:w-full');
    expect(classes(tagOf('wallpaper-chosen'))).toEqual(
      expect.arrayContaining([
        '@[15rem]/wallpaper-list:top-0.5',
        '@[15rem]/wallpaper-list:left-0.5',
        '@[15rem]/wallpaper-list:size-4',
      ]),
    );
    expect(classes(tagOf('wallpaper-count'))).toEqual(
      expect.arrayContaining([
        '@[15rem]/wallpaper-list:right-0.5',
        '@[15rem]/wallpaper-list:bottom-0.5',
        '@[15rem]/wallpaper-list:leading-4',
      ]),
    );
    expect(classes(name)).toEqual(
      expect.arrayContaining(['@[15rem]/wallpaper-list:mt-0.5', '@[15rem]/wallpaper-list:w-full']),
    );
  });

  it('with some of its pictures missing, a row shows that mark alone in the count’s corner; a tile shows both, as before', () => {
    const someMissing: Wallpaper = {
      ...wallpaper,
      pictures: [
        { mediaId: 'picture', name: 'Placeholder.png', missing: false },
        { mediaId: 'second', name: 'Placeholder 2.png', missing: false },
        { mediaId: 'third', name: 'Placeholder 3.png', missing: true },
      ],
    };
    const its = renderToStaticMarkup(createElement(WallpaperTile, { wallpaper: someMissing, chosen: false }));
    const tag = (testId: string) =>
      new RegExp(`<span[^>]*data-testid="${testId}"[^>]*>`, 'u').exec(its)?.[0] ?? '';
    // Every word of it still in the row's name for a screen reader.
    expect(its).toContain('aria-label="Placeholder wallpaper, 3 pictures in turn, 1 of them missing"');
    expect(classes(tag('wallpaper-some-missing'))).toEqual(
      expect.arrayContaining([
        'absolute',
        'right-px',
        'bottom-px',
        '@[15rem]/wallpaper-list:top-0.5',
        '@[15rem]/wallpaper-list:right-0.5',
        '@[15rem]/wallpaper-list:bottom-auto',
      ]),
    );
    expect(its).toContain('<span class="hidden @[15rem]/wallpaper-list:inline">1</span>');
    const count = classes(tag('wallpaper-count'));
    expect(count).toEqual(expect.arrayContaining(['hidden', '@[15rem]/wallpaper-list:flex']));
    expect(count).not.toContain('flex');
  });
});
