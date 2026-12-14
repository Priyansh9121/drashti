import { createElement, type ButtonHTMLAttributes, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Wallpaper, WallpapersView } from '../../../shared/wallpapers';
import type * as WallpaperStore from './wallpaper-store';
import { WallpapersPanel, WallpaperTile, WallpaperTileView, wallpaperTarget } from './WallpapersPanel';
import { WallpaperPickerView } from './WallpaperPicker';

const data = vi.hoisted(() => {
  const state: { view: WallpapersView; editing: null; asking: null } = {
    view: { wallpapers: [], chosenId: null, quotesToDraw: null },
    editing: null,
    asking: null,
  };
  return { state };
});
vi.mock('./wallpaper-store', async (load) => {
  const actual = await load<typeof WallpaperStore>();
  return { ...actual, useWallpapers: (select: (state: typeof data.state) => unknown) => select(data.state) };
});

const wallpaper: Wallpaper = {
  id: 'placeholder-wallpaper',
  name: 'Placeholder wallpaper',
  secondsEach: 10,
  fadeMs: 1000,
  pictures: [{ mediaId: 'placeholder-picture', name: 'Placeholder picture', missing: true }],
};
afterEach(() => {
  vi.unstubAllGlobals();
  data.state.view = { wallpapers: [], chosenId: null, quotesToDraw: null };
});

describe('the approved wallpaper picker retains the real panel', () => {
  it('has its exact non-modal name, Import, Close, None and the exact drop hint', () => {
    vi.stubGlobal('document', { readyState: 'loading' });
    const html = renderToStaticMarkup(
      createElement(WallpaperPickerView, {
        onClose: () => undefined,
        box: { left: 6, bottom: 78, width: 212, maxHeight: 505 },
      }),
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-label="Choose the wallpaper"');
    expect(html).toContain('id="wallpaper-picker"');
    expect(html).toContain('data-testid="wallpapers-import"');
    expect(html).toContain('data-testid="wallpaper-picker-close"');
    expect(html).toContain('None (black)');
    expect(html).toContain('No wallpapers yet');
    expect(html).toContain('Drag pictures here to add them');
  });
  it('keeps None in a nonempty grid, includes the count and preserves missing-file Find access', () => {
    vi.stubGlobal('document', { readyState: 'loading' });
    data.state.view = { wallpapers: [wallpaper], chosenId: wallpaper.id, quotesToDraw: null };
    const html = renderToStaticMarkup(<WallpapersPanel fill picker onClose={() => undefined} />);
    expect(html).toContain('data-testid="wallpaper-none"');
    expect(html).toContain('data-testid="wallpaper-picker-count"');
    expect(html).toContain('data-testid="wallpaper-find-missing"');
    expect(html).toContain('Placeholder wallpaper');
  });
  it('marks the chosen real wallpaper in words without changing the legacy tile', () => {
    const html = renderToStaticMarkup(
      createElement(WallpaperTile, { wallpaper, chosen: true, picker: true }),
    );
    expect(html).toContain('In use');
    expect(html).toContain('data-wallpaper-choice=""');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('wallpaper-missing');
  });
  it('uses the same complete right-click actions, including the original Stop using it command', () => {
    const target = wallpaperTarget(wallpaper, false);
    expect(target.first?.[0]?.label).toBe('Use as the wallpaper');
    expect(target.edit?.label).toBe('Edit wallpaper…');
    expect(target.rename).toBeTypeOf('function');
    expect(target.remove?.label).toBe('Delete…');
    expect(wallpaperTarget(wallpaper, true).first?.[0]?.label).toBe('Stop using it');
  });

  it.each([
    { picker: true, chosen: true, expected: wallpaper.id },
    { picker: true, chosen: false, expected: wallpaper.id },
    { picker: false, chosen: true, expected: null },
    { picker: false, chosen: false, expected: wallpaper.id },
  ])('retains the original command for picker=$picker chosen=$chosen', ({ picker, chosen, expected }) => {
    const choose = vi.fn().mockResolvedValue({ ok: true, ids: [] });
    vi.stubGlobal('window', { drashti: { wallpapers: { choose } } });
    const tile = WallpaperTileView({
      wallpaper,
      chosen,
      picker,
      over: false,
      setOver: () => undefined,
    }) as ReactElement<{
      children: ReactElement<ButtonHTMLAttributes<HTMLButtonElement> & { onClick: () => void }>;
    }>;
    tile.props.children.props.onClick();
    expect(choose).toHaveBeenCalledExactlyOnceWith(expected);
  });

  it('does not advertise click-for-none on the chosen picker tile', () => {
    const html = renderToStaticMarkup(<WallpaperTile wallpaper={wallpaper} chosen picker />);
    expect(html).not.toContain('click for none');
    expect(html).toContain('in use');
  });
});
