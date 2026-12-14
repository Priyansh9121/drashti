import { describe, expect, it, vi } from 'vitest';
import type { KeyboardEvent } from 'react';
import { filmstripProps, filmstripScrollLeft } from './filmstrip';

describe('native inner filmstrip scrolling, without show commands or window movement', () => {
  it.each([
    ['Home', 250, 0],
    ['End', 250, 720],
    ['ArrowRight', 250, 514],
    ['ArrowLeft', 250, 0],
    ['ArrowRight', 700, 720],
    ['ArrowLeft', 10, 0],
  ] as const)('%s at %s stays inside the actual strip range', (key, left, expected) => {
    expect(filmstripScrollLeft(left, 280, 1000, key)).toBe(expected);
  });
  it('keeps a short strip at zero and rejects unrelated keys', () => {
    expect(filmstripScrollLeft(0, 280, 160, 'End')).toBe(0);
    expect(filmstripScrollLeft(80, 280, 1000, 'Enter')).toBeNull();
  });
  it('adds no focus stop or handler outside the existing G/N Thumbnail-grid presentation', () => {
    expect(filmstripProps(null)).toEqual({});
    expect(filmstripProps('labelled').tabIndex).toBe(0);
    expect(filmstripProps('compact').tabIndex).toBe(0);
  });
  it('scrolls instantly only when the named strip itself owns the unmodified key', () => {
    const strip = { scrollLeft: 0, clientWidth: 280, scrollWidth: 1000, scrollTo: vi.fn() };
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    const input = {
      key: 'End',
      target: strip,
      currentTarget: strip,
      preventDefault,
      stopPropagation,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      shiftKey: false,
    };
    const handle = filmstripProps('labelled').onKeyDown;
    handle?.(input as unknown as KeyboardEvent<HTMLUListElement>);
    expect(strip.scrollTo).toHaveBeenCalledExactlyOnceWith({ left: 720, behavior: 'instant' });
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(stopPropagation).toHaveBeenCalledOnce();
    strip.scrollTo.mockClear();
    handle?.({ ...input, target: {} } as unknown as KeyboardEvent<HTMLUListElement>);
    handle?.({ ...input, ctrlKey: true } as unknown as KeyboardEvent<HTMLUListElement>);
    expect(strip.scrollTo).not.toHaveBeenCalled();
  });
});
