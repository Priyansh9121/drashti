import { afterEach, describe, expect, it, vi } from 'vitest';
import { ownOperatorMotion } from './operator-owner';
import { dismissWallpaperPicker } from '../../wallpapers/wallpaper-picker';

afterEach(() => vi.unstubAllGlobals());

describe('the Wallpaper chooser keeps its existing close/focus route independent of decoration', () => {
  it('hands the paint face to the owner and closes in the same call', () => {
    const Element = EventTarget;
    vi.stubGlobal('HTMLElement', Element);
    const calls: string[] = [];
    const release = ownOperatorMotion({
      leave: (_node, kind) => {
        calls.push(kind);
      },
    });
    try {
      dismissWallpaperPicker(new Element() as HTMLElement, () => {
        calls.push('close');
      });
      expect(calls).toEqual(['pop', 'close']);
    } finally {
      release();
    }
  });

  it('still closes if a decorative factory fails, without waiting for a finish callback', () => {
    const Element = EventTarget;
    vi.stubGlobal('HTMLElement', Element);
    const close = vi.fn();
    const release = ownOperatorMotion({
      leave: () => {
        throw new Error('paint failed');
      },
    });
    try {
      expect(() => dismissWallpaperPicker(new Element() as HTMLElement, close)).toThrow('paint failed');
      expect(close).toHaveBeenCalledOnce();
    } finally {
      release();
    }
  });
});
