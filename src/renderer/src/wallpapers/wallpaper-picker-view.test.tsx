import { createElement, type ButtonHTMLAttributes, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Wallpaper, WallpapersView } from '../../../shared/wallpapers/wallpapers';
import type * as WallpaperStore from './wallpaper-store';
import { WallpapersPanel, WallpaperTile, WallpaperTileView, wallpaperTarget } from './WallpapersPanel';
import { WallpaperPickerView } from './WallpaperPicker';

const data = vi.hoisted(() => {
  const state: { view: WallpapersView | null; initialReadSettled?: boolean; editing: null; asking: null } = {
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
  it('keeps the original empty panel without an invented None tile', () => {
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
    expect(html).not.toContain('data-testid="wallpaper-none"');
    expect(html).toContain('No wallpapers yet');
    expect(html).toContain('Drag pictures here to add them');
  });
  it('says there are none only once they were read, or could not be', () => {
    vi.stubGlobal('document', { readyState: 'loading' });
    const drawn = () => renderToStaticMarkup(<WallpapersPanel fill picker onClose={() => undefined} />);
    data.state.view = null;
    data.state.initialReadSettled = false;
    expect(drawn()).not.toContain('No wallpapers yet');
    data.state.initialReadSettled = true;
    expect(drawn()).toContain('No wallpapers yet');
    delete data.state.initialReadSettled;
  });
  it('has only real wallpapers, the count and original missing-file Find access', () => {
    vi.stubGlobal('document', { readyState: 'loading' });
    data.state.view = { wallpapers: [wallpaper], chosenId: wallpaper.id, quotesToDraw: null };
    const html = renderToStaticMarkup(<WallpapersPanel fill picker onClose={() => undefined} />);
    expect(html).not.toContain('data-testid="wallpaper-none"');
    expect(html).toContain('data-testid="wallpaper-picker-count"');
    expect(html).toContain('data-testid="wallpaper-find-missing"');
    expect(html).toContain('Placeholder wallpaper');
  });
  it('opens with every wallpaper’s place, name and button, and asks for no picture that is not near', () => {
    vi.stubGlobal('document', { readyState: 'loading' });
    const wallpapers = Array.from({ length: 100 }, (_, n) => ({
      ...wallpaper,
      id: `w${String(n)}`,
      pictures: [{ mediaId: `p${String(n)}`, name: 'Placeholder.png', missing: false }],
    }));
    data.state.view = { wallpapers, chosenId: null, quotesToDraw: null };
    const html = renderToStaticMarkup(<WallpapersPanel fill picker onClose={() => undefined} />);
    expect(html.match(/data-testid="wallpaper-tile"/gu)).toHaveLength(100);
    expect(html).not.toContain('<img');
    // One place for the list itself while it is read, and none for each picture.
    expect(html.match(/data-operator-skeleton30/gu)).toHaveLength(1);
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
    { picker: true, chosen: true, expected: null },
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

  it('retains the alpha.28 chosen-click title in the picker', () => {
    const html = renderToStaticMarkup(<WallpaperTile wallpaper={wallpaper} chosen picker />);
    expect(html).toContain('click for none');
    expect(html).toContain('in use');
  });
});
