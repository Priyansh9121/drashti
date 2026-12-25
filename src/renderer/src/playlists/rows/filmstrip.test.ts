import { describe, expect, it, vi } from 'vitest';
import type { FocusEvent, KeyboardEvent } from 'react';
import { filmstripProps, filmstripScrollLeft, observeCompactFilmstrip } from './filmstrip';

describe('the compact strip keeps its scrollbar’s room', () => {
  it('measures only compact N, leaving G and saved non-grid views without a resize owner', () => {
    expect(filmstripProps('compact').ref).toBe(observeCompactFilmstrip);
    expect(filmstripProps('labelled').ref).toBeUndefined();
    expect(filmstripProps(null)).toEqual({});
  });

  it('exposes the whole compact strip in a vertical playlist scroller without taking over child focus', () => {
    const strip = { scrollIntoView: vi.fn() };
    const focus = filmstripProps('compact').onFocus;
    focus?.({ target: strip, currentTarget: strip } as unknown as FocusEvent<HTMLUListElement>);
    expect(strip.scrollIntoView).toHaveBeenCalledExactlyOnceWith({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'instant',
    });
    focus?.({ target: {}, currentTarget: strip } as unknown as FocusEvent<HTMLUListElement>);
    expect(strip.scrollIntoView).toHaveBeenCalledOnce();
    expect(filmstripProps('labelled').onFocus).toBeUndefined();
  });

  it('leaves 11px in all, less what a classic scrollbar takes, follows a resize, and releases only its own style', () => {
    const values = new Map<string, string>([['--compact-overlay-gutter', 'old-gutter']]);
    let taken = 11;
    let resize = () => undefined;
    const observe = vi.fn();
    const disconnect = vi.fn();
    const strip = {
      clientHeight: 77,
      get offsetHeight() {
        return 77 + taken;
      },
      style: {
        getPropertyValue: (name: string) => values.get(name) ?? '',
        setProperty: (name: string, value: string) => values.set(name, value),
      },
      ownerDocument: {
        defaultView: {
          getComputedStyle: () => ({ borderTopWidth: '0px', borderBottomWidth: '0px' }),
          ResizeObserver: class {
            constructor(callback: () => undefined) {
              resize = callback;
            }
            observe = observe;
            disconnect = disconnect;
          },
        },
      },
    };
    const release = observeCompactFilmstrip(strip as unknown as HTMLUListElement);
    expect(observe).toHaveBeenCalledExactlyOnceWith(strip);
    expect(values.get('--compact-overlay-gutter')).toBe('0px');
    taken = 0;
    resize();
    expect(values.get('--compact-overlay-gutter')).toBe('11px');
    release?.();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(values.get('--compact-overlay-gutter')).toBe('old-gutter');

    const again = observeCompactFilmstrip(strip as unknown as HTMLUListElement);
    values.set('--compact-overlay-gutter', 'newer-owner');
    again?.();
    expect(values.get('--compact-overlay-gutter')).toBe('newer-owner');
  });
});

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
