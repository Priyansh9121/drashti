import { describe, expect, it, vi } from 'vitest';
import { GPU_RELEASE_AFTER_MS, letGoWhenGone, sizeCanvas } from '../lower-third/max/gpu-release';
import { createHallMoveBackend } from '../transition/hall-moves';
import { createWhirlwindBackend31 } from '../transition/big-moments/whirlwind';
import three from '../transition/big-moments/output-effect-three.ts?raw';

/*
 * A canvas's size set after its graphics context, even the one it has, makes the page wait for the graphics chip: a hall
 * dropped frames as a slide change came (25 Dec, seen in traces).
 */

/** A canvas that says when its size is set, and what it was as its graphics context was asked for. */
function canvases() {
  const asked: [number, number][] = [],
    late: string[] = [];
  const context = new Proxy(
    {},
    {
      get: (_, name) =>
        typeof name !== 'string' || /^[A-Z0-9_]+$/u.test(name)
          ? name
          : name === 'isContextLost'
            ? () => false
            : (...args: unknown[]) =>
                name === 'getProgramParameter' ? (args[1] === 'LINK_STATUS' ? true : 0) : {},
    },
  );
  const make = (width = 0, height = 0) => {
    let chip = false;
    const set = (side: string) => {
      if (chip) late.push(side);
    };
    return {
      ownerDocument: { createElement: () => make() },
      get width() {
        return width;
      },
      set width(value: number) {
        set('width');
        width = value;
      },
      get height() {
        return height;
      },
      set height(value: number) {
        set('height');
        height = value;
      },
      getContext: (name: string) => {
        if (name !== '2d') {
          chip = true;
          asked.push([width, height]);
        }
        return context;
      },
    };
  };
  return { make, asked, late };
}

describe('a canvas has its size before its graphics context', () => {
  it('sets only the side that differs', () => {
    const { make, late } = canvases();
    const canvas = make(1920, 1000);
    canvas.getContext('webgl2');
    sizeCanvas(canvas, 1920, 1080);
    sizeCanvas(canvas, 1920, 1080);
    expect(late).toEqual(['height']);
    expect([canvas.width, canvas.height]).toEqual([1920, 1080]);
  });

  it.each([
    ['whirlwind', createWhirlwindBackend31],
    ['liquid', (canvas: HTMLCanvasElement) => createHallMoveBackend(canvas, 'door-leaf.webp')],
  ] as const)('draws %s without the page waiting for the chip', (kind, create) => {
    vi.useFakeTimers();
    try {
      for (const [width, height, drawn] of [
        [1920, 1080, [1920, 1080]],
        [3840, 2160, [1920, 1080]],
      ] as const) {
        const { make, asked, late } = canvases();
        const slide = {} as CanvasImageSource;
        const backend = create(make(width, height) as unknown as HTMLCanvasElement);
        for (const progress of [0.3, 0.6])
          expect(
            backend.draw(kind, {
              progress,
              size: { width, height },
              outgoing: slide,
              incoming: slide,
              outgoingBackground: slide,
              incomingBackground: slide,
            }),
          ).toBe(true);
        expect(asked).toEqual([drawn]);
        expect(late).toEqual([]);
        backend.dispose();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves the pixel ratio of the three.js drawing as it is: setting it sets the size again', () => {
    expect(three).not.toMatch(/setPixelRatio\(/u);
  });
});

describe('what has left the page', () => {
  const video = () => {
    const told: string[] = [];
    const el = {
      isConnected: false,
      pause: () => told.push('pause'),
      removeAttribute: (name: string) => told.push(name),
      load: () => told.push('load'),
    };
    return { told, el: el as unknown as HTMLVideoElement & { isConnected: boolean } };
  };
  const canvas = (isConnected: boolean) =>
    ({ isConnected, width: 1920, height: 1080, getContext: () => null }) as unknown as HTMLCanvasElement;

  it('lets go of a video’s file and a canvas’s picture, once frames without them are on the screen', () => {
    vi.useFakeTimers();
    try {
      const { told, el } = video();
      const drawn = canvas(false);
      letGoWhenGone(el)?.();
      letGoWhenGone(drawn)?.();
      vi.advanceTimersByTime(GPU_RELEASE_AFTER_MS - 1);
      expect(told).toEqual([]);
      expect(drawn.width).toBe(1920);
      vi.advanceTimersByTime(1);
      expect(told).toEqual(['pause', 'src', 'load']);
      expect([drawn.width, drawn.height]).toEqual([0, 0]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves alone what is on the page, or on it again', () => {
    vi.useFakeTimers();
    try {
      const { told, el } = video();
      Object.assign(el, { isConnected: true });
      const drawn = canvas(true);
      letGoWhenGone(el)?.();
      letGoWhenGone(drawn)?.();
      vi.advanceTimersByTime(GPU_RELEASE_AFTER_MS);
      expect(told).toEqual([]);
      expect(drawn.width).toBe(1920);
      expect(letGoWhenGone(null)).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
