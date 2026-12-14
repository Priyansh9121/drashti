import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  chooseWallpaperFromPicker,
  wallpaperGridIndex,
  wallpaperHover,
  wallpaperPickerBox,
} from './wallpaper-picker';

afterEach(() => {
  vi.useRealTimers();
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
});

describe('pictures held over the closed Wallpaper button', () => {
  it('opens after half a second, never on the first drag-over', () => {
    vi.useFakeTimers();
    const open = vi.fn();
    const hover = wallpaperHover(open);
    hover.enter();
    vi.advanceTimersByTime(499);
    expect(open).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(open).toHaveBeenCalledOnce();
  });
  it('cancels when the pictures leave, including cleanup on unmount', () => {
    vi.useFakeTimers();
    const open = vi.fn();
    const hover = wallpaperHover(open);
    hover.enter();
    vi.advanceTimersByTime(300);
    hover.leave();
    vi.advanceTimersByTime(200);
    expect(open).not.toHaveBeenCalled();
  });
  it('does not restart its half second on every drag-over event', () => {
    vi.useFakeTimers();
    const open = vi.fn();
    const hover = wallpaperHover(open);
    hover.enter();
    vi.advanceTimersByTime(300);
    hover.enter();
    vi.advanceTimersByTime(200);
    expect(open).toHaveBeenCalledOnce();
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
