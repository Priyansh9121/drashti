import { describe, expect, it, vi } from 'vitest';
import type { FocusEvent, KeyboardEvent } from 'react';
import {
  compactFilmstripDimensions,
  filmstripProps,
  filmstripScrollLeft,
  observeCompactFilmstrip,
} from './filmstrip';

describe('N compact cards fit the measured strip below its classic scrollbar', () => {
  it.each([
    [69, 112, 63, 116, 67],
    [57, 80, 45, 84, 49],
    [88, 144, 81, 148, 85],
    [40, 64, 36, 68, 40],
  ])('fits %spx content with an exact whole-pixel16:9 thumbnail', (room, tw, th, cw, ch) => {
    expect(compactFilmstripDimensions(room)).toEqual({
      thumbnailWidth: tw,
      thumbnailHeight: th,
      cardWidth: cw,
      cardHeight: ch,
    });
  });

  it('never crosses the actual content box, including fractional resize measurements', () => {
    for (let room = 40; room <= 200; room += 0.25) {
      const box = compactFilmstripDimensions(room);
      expect(box, `${room}px must fit`).not.toBeNull();
      if (!box) throw new Error('Missing compact geometry');
      expect(Object.values(box).every(Number.isInteger)).toBe(true);
      expect(box.thumbnailWidth * 9).toBe(box.thumbnailHeight * 16);
      expect(box.cardWidth - box.thumbnailWidth).toBe(4);
      expect(box.cardHeight - box.thumbnailHeight).toBe(4);
      expect(box.cardHeight).toBeLessThanOrEqual(room);
      expect(room - box.cardHeight).toBeLessThan(9);
      expect(box.cardWidth).toBeGreaterThanOrEqual(24);
      expect(box.cardHeight).toBeGreaterThanOrEqual(24);
    }
  });

  it('reports insufficient room instead of silently shrinking state marks below their minimum', () => {
    for (const room of [39.99, 0, -1, NaN, Infinity]) expect(compactFilmstripDimensions(room)).toBeNull();
  });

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

  it('uses the actual client box after the scrollbar, updates on resize, and releases only its own styles', () => {
    const values = new Map<string, string>([['--compact-card-height', 'old-height']]);
    let height = 77;
    let gutter = 11;
    let resize = () => undefined;
    const observe = vi.fn();
    const disconnect = vi.fn();
    const strip = {
      get clientHeight() {
        return height;
      },
      get offsetHeight() {
        return height + gutter;
      },
      style: {
        getPropertyValue: (name: string) => values.get(name) ?? '',
        setProperty: (name: string, value: string) => values.set(name, value),
      },
      ownerDocument: {
        defaultView: {
          getComputedStyle: () => ({
            paddingTop: '4px',
            paddingBottom: gutter > 0 ? '4px' : '16px',
            borderTopWidth: '0px',
            borderBottomWidth: '0px',
          }),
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
    expect(values.get('--compact-thumbnail-height')).toBe('63px');
    expect(values.get('--compact-card-height')).toBe('67px');
    expect(values.get('--compact-overlay-gutter')).toBe('0px');
    height = 65;
    resize();
    expect(values.get('--compact-thumbnail-height')).toBe('45px');
    expect(values.get('--compact-card-height')).toBe('49px');
    gutter = 0;
    resize();
    expect(values.get('--compact-overlay-gutter')).toBe('12px');
    expect(values.get('--compact-card-height')).toBe('40px');
    values.set('--compact-card-width', 'newer-owner');
    release?.();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(values.get('--compact-card-height')).toBe('old-height');
    expect(values.get('--compact-thumbnail-height')).toBe('');
    expect(values.get('--compact-card-width')).toBe('newer-owner');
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
