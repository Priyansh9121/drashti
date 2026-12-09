import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Wallpaper } from '../../../shared/wallpapers';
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

describe('a wallpaper tile in a narrow column', () => {
  it('is a row there, its picture beside its name (whole words, ~130 px at 1024 × 645), and a tile again from 15rem', () => {
    const shown: Wallpaper = {
      ...wallpaper,
      pictures: [{ mediaId: 'picture', name: 'Placeholder.png', missing: false }],
    };
    const html = renderToStaticMarkup(createElement(WallpaperTile, { wallpaper: shown, chosen: false }));
    const button = /<button[^>]*data-testid="wallpaper-tile"[^>]*>/u.exec(html)?.[0] ?? '';
    expect(button).toContain('flex w-full min-w-0 items-center gap-1.5');
    expect(button).toContain('@[15rem]/wallpaper-list:flex-col @[15rem]/wallpaper-list:items-stretch');
    expect(button).not.toContain(' flex-col ');
    expect(html).toContain('aspect-video w-12 bg-black');
    expect(html).toContain('@[15rem]/wallpaper-list:w-full');
    const name = /<span title="Placeholder wallpaper"[^>]*>/u.exec(html)?.[0] ?? '';
    expect(name).toContain('flex-1');
    expect(name).toContain('@[15rem]/wallpaper-list:flex-none');
  });
});
