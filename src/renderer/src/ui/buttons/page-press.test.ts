import { afterEach, describe, expect, it, vi } from 'vitest';
import { onPagePress } from './page-press';

/** What is pressed: a part of the page, `off` when it is in a disabled button. */
class Part {
  constructor(readonly off = false) {}
  closest(selector: string) {
    return this.off && selector === ':disabled' ? this : null;
  }
}

/** The page's own hearing of it, and what a press, a finger's scroll and its tap send, as Chromium does. */
function page() {
  const hearing = new Map<string, (event: unknown) => void>();
  vi.stubGlobal('Element', Part);
  vi.stubGlobal('document', {
    addEventListener: (type: string, hear: never, capture: boolean) => {
      expect(capture, 'before anything on the page').toBe(true);
      hearing.set(type, hear);
    },
    removeEventListener: (type: string, hear: never, capture: boolean) => {
      if (capture && hearing.get(type) === hear) hearing.delete(type);
    },
  });
  const send = (type: string, target: Part) => hearing.get(type)?.({ type, target });
  return {
    hearing,
    press: (target: Part) => {
      send('pointerdown', target);
      if (!target.off) send('mousedown', target);
    },
    fingerScrolls: (target: Part) => {
      send('pointerdown', target);
      send('pointercancel', target);
    },
    send,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a press on the page, which shuts an open menu', () => {
  it('is heard on a disabled button too, which gives no mouse press', () => {
    const { press } = page();
    const heard = vi.fn();
    onPagePress(heard);
    const button = new Part(true);
    press(button);
    expect(heard.mock.calls).toEqual([[button]]);
  });

  it('is heard once anywhere else, at the mouse’s press, so that the click after it is still to come', () => {
    const { press, send } = page();
    const heard = vi.fn();
    onPagePress(heard);
    const part = new Part();
    send('pointerdown', part);
    expect(heard).not.toHaveBeenCalled();
    press(part);
    expect(heard.mock.calls).toEqual([[part]]);
    // The words of a disabled button may give both.
    const words = new Part(true);
    send('pointerdown', words);
    send('mousedown', words);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('is not a finger that scrolls the page', () => {
    const { fingerScrolls } = page();
    const heard = vi.fn();
    onPagePress(heard);
    fingerScrolls(new Part());
    expect(heard).not.toHaveBeenCalled();
  });

  it('is heard no more once it is let go of', () => {
    const { hearing } = page();
    const stop = onPagePress(vi.fn());
    expect([...hearing.keys()].sort()).toEqual(['mousedown', 'pointerdown']);
    stop();
    expect(hearing.size).toBe(0);
  });

  const SHUT = import.meta.glob<string>(['../dialogs/Menu.tsx', '../../wallpapers/WallpaperPicker.tsx'], {
    query: '?raw',
    import: 'default',
    eager: true,
  });
  it.each(['../dialogs/Menu.tsx', '../../wallpapers/WallpaperPicker.tsx'])('is what %s shuts at', (file) => {
    expect(SHUT[file]).toContain('onPagePress(');
    expect(SHUT[file]).not.toContain("addEventListener('mousedown'");
  });
});
