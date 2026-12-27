import { describe, expect, it, vi } from 'vitest';
import { sizeCanvas } from '../lower-third/max/gpu-release';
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
