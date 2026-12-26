import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  chooseWallpaperFromPicker,
  focusWallpaperPicker,
  wallpaperGridIndex,
  wallpaperPickerBox,
} from './wallpaper-picker';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the approved wallpaper picker’s same-column placement', () => {
  it('keeps 6px side insets, the split button clear and 8px above the column top', () => {
    expect(wallpaperPickerBox({ left: 0, top: 567, width: 224 }, 54, 645)).toEqual({
      left: 6,
      bottom: 78,
      width: 212,
      maxHeight: 505,
    });
  });
  it('follows Mirror’s physical first column without borrowing the list column width', () => {
    expect(wallpaperPickerBox({ left: 0, top: 642, width: 340 }, 58, 720)).toEqual({
      left: 6,
      bottom: 78,
      width: 328,
      maxHeight: 576,
    });
  });
  it('stays in a window 200 px high whose column has rolled, over its own button', () => {
    expect(wallpaperPickerBox({ left: 0, top: 102, width: 232 }, -140, 200)).toEqual({
      left: 6,
      bottom: 32,
      width: 220,
      maxHeight: 160,
    });
  });
});

describe('choosing in the picker', () => {
  it.each(['placeholder-wallpaper', null])(
    'chooses %s through the existing command and then closes, without a cover command',
    async (id) => {
      const choose = vi.fn().mockResolvedValue({ ok: true, ids: [] });
      const dispatch = vi.fn();
      const close = vi.fn();
      vi.stubGlobal('window', { drashti: { wallpapers: { choose }, engine: { dispatch } } });
      await chooseWallpaperFromPicker(id, close);
      expect(choose).toHaveBeenCalledExactlyOnceWith(id);
      expect(close).toHaveBeenCalledOnce();
      expect(dispatch).not.toHaveBeenCalled();
    },
  );
});

describe('arrows in the wallpaper grid', () => {
  it('uses the actual two or three columns while keeping Enter for the tile’s own button', () => {
    expect(wallpaperGridIndex(0, 'ArrowDown', 9, 2)).toBe(2);
    expect(wallpaperGridIndex(0, 'ArrowDown', 9, 3)).toBe(3);
    expect(wallpaperGridIndex(4, 'ArrowUp', 9, 3)).toBe(1);
    expect(wallpaperGridIndex(2, 'ArrowRight', 9, 3)).toBe(3);
    expect(wallpaperGridIndex(2, 'ArrowLeft', 9, 3)).toBe(1);
    expect(wallpaperGridIndex(2, 'Enter', 9, 3)).toBe(2);
  });
});

describe('initial focus without an invented None tile', () => {
  it.each(['chosen', 'first', 'import'] as const)('focuses the existing %s control', (destination) => {
    const focus = vi.fn();
    const wanted = {
      chosen: '[data-wallpaper-choice][aria-pressed="true"]',
      first: '[data-wallpaper-choice]',
      import: '[data-testid="wallpapers-import"]',
    }[destination];
    const panel = {
      querySelector: (selector: string) => (selector === wanted ? { focus } : null),
    } as unknown as HTMLElement;
    focusWallpaperPicker(panel);
    expect(focus).toHaveBeenCalledOnce();
  });

  it('does nothing after its panel has unmounted', () => {
    expect(() => focusWallpaperPicker(null)).not.toThrow();
  });
});
