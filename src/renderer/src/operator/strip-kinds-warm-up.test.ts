import { describe, expect, it } from 'vitest';
import {
  STRIP_KIND_CANVAS,
  STRIP_KIND_PASSES,
  STRIP_KIND_PIECE,
  STRIP_KIND_STOPS,
  SEE_THROUGH_ALPHA,
  drawSeeThroughPicture,
  drawStripKinds,
  paintStripPiece,
  warmStripKinds,
  type StripPen,
} from './strip-kinds-warm-up';

/*
 * The panels' title strip's kinds of drawing, made in the warm-up (sc-panim round 3, WARMUP-GRADIENT). Whether the
 * graphics chip makes them is proved by its trace (motionpanels-warm-pipelines.spec.ts :129, motionpanels.spec.ts :453);
 * this pins the drawing that does it, with a pen that writes down what it is asked.
 */
type Call = [string, ...unknown[]];

function pen(): { pen: StripPen; calls: Call[] } {
  const calls: Call[] = [];
  const gradient = (args: unknown[]) => {
    const stops: [number, string][] = [];
    calls.push(['gradient', ...args, stops]);
    return {
      addColorStop: (at: number, colour: string) => {
        stops.push([at, colour]);
      },
    };
  };
  const made: StripPen = {
    fillStyle: '',
    globalAlpha: 1,
    beginPath: () => calls.push(['beginPath']),
    clearRect: (...args: number[]) => calls.push(['clearRect', ...args]),
    closePath: () => calls.push(['closePath']),
    createLinearGradient: (...args: number[]) => gradient(args),
    createPattern: (_source: unknown, repeat: string | null) => {
      const pattern = {
        repeat,
        moved: undefined as unknown,
        setTransform: (to: unknown) => {
          pattern.moved = to;
        },
      };
      calls.push(['pattern', pattern]);
      return pattern;
    },
    fill: () => calls.push(['fill', made.fillStyle]),
    fillRect: (...args: number[]) => calls.push(['fillRect', made.fillStyle, ...args]),
    getImageData: (sx: number, sy: number, sw: number, sh: number) => {
      calls.push(['getImageData', sx, sy, sw, sh]);
      return {} as ImageData;
    },
    lineTo: (...args: number[]) => calls.push(['lineTo', ...args]),
    moveTo: (...args: number[]) => calls.push(['moveTo', ...args]),
  };
  return { pen: made, calls };
}

const names = (calls: Call[]) => calls.map(([name]) => name);

describe('a strip pass drawn in a canvas no one sees', () => {
  it('draws a multisampled path, the strip tiled a pixel down, the opaque two-stop strip on whole pixels, then ends', () => {
    const { pen: p, calls } = pen();
    drawStripKinds(p, {} as CanvasImageSource, false);
    expect(names(calls)).toEqual([
      'beginPath',
      'moveTo',
      'lineTo',
      'lineTo',
      'closePath',
      'fill',
      'pattern',
      'fillRect',
      'gradient',
      'fillRect',
      'getImageData',
    ]);
    // The path: wider and taller than 64 px, inside the canvas.
    const points = calls.filter(([name]) => name === 'moveTo' || name === 'lineTo').map(([, x, y]) => [x, y]);
    const xs = points.map(([x]) => Number(x));
    const ys = points.map(([, y]) => Number(y));
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(64);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(64);
    expect(Math.min(...xs, ...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThanOrEqual(STRIP_KIND_CANVAS.width);
    expect(Math.max(...ys)).toBeLessThanOrEqual(STRIP_KIND_CANVAS.height);
    // The strip: left to right, its two opaque stops, a rectangle on whole pixels.
    const [, x0, y0, x1, y1, stops] = calls.find(([name]) => name === 'gradient') ?? [];
    expect([y0, y1, x0]).toEqual([0, 0, 0]);
    expect(Number(x1)).toBeGreaterThan(0);
    expect(stops).toEqual([
      [0, STRIP_KIND_STOPS[0]],
      [1, STRIP_KIND_STOPS[1]],
    ]);
    const rects = calls.filter(([name]) => name === 'fillRect');
    for (const [, , ...box] of rects) for (const n of box) expect(Number.isInteger(n)).toBe(true);
    // Tiled, moved one pixel down within its box, as a strip at background-position 0 1px.
    const [, pattern] = calls.find(([name]) => name === 'pattern') ?? [];
    expect(pattern).toMatchObject({ repeat: 'repeat', moved: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 1 } });
    // Before the first gradient: a canvas pen dithers from its first gradient on, and the page's picture is undithered.
    expect(rects[0]?.[1]).toBe(pattern);
    expect(names(calls).indexOf('pattern')).toBeLessThan(names(calls).indexOf('gradient'));
    // One pixel read back, once.
    expect(calls.at(-1)).toEqual(['getImageData', 0, 0, 1, 1]);
  });

  it('starts a cleared pass by clearing the whole canvas first, and a resumed one by drawing over it', () => {
    const cleared = pen();
    drawStripKinds(cleared.pen, {} as CanvasImageSource, true);
    expect(cleared.calls[0]).toEqual(['clearRect', 0, 0, STRIP_KIND_CANVAS.width, STRIP_KIND_CANVAS.height]);
    expect(names(cleared.calls).slice(1)).toEqual(names(resumedCalls()));
    expect(names(resumedCalls())).not.toContain('clearRect');
  });

  it('uses two opaque colours of six hex digits, as every appearance’s strip ends are', () => {
    for (const stop of STRIP_KIND_STOPS) expect(stop).toMatch(/^#[0-9a-f]{6}$/u);
  });

  it('paints the tiled strip’s piece with the strip’s gradient, whole', () => {
    const { pen: p, calls } = pen();
    paintStripPiece(p);
    expect(names(calls)).toEqual(['gradient', 'fillRect']);
    expect(calls[1]?.slice(2)).toEqual([0, 0, STRIP_KIND_PIECE.width, STRIP_KIND_PIECE.height]);
  });
});

describe('a picture drawn see-through in a canvas no one sees', () => {
  it('fills the tiled piece at part opacity on whole pixels, alone in its pass, undithered, then ends', () => {
    const { pen: p, calls } = pen();
    const alphas: number[] = [];
    const fillRect = p.fillRect;
    p.fillRect = (...args: [number, number, number, number]) => {
      alphas.push(p.globalAlpha);
      fillRect(...args);
    };
    drawSeeThroughPicture(p, {} as CanvasImageSource);
    // No path (not multisampled) and no gradient before it (a canvas pen dithers from its first gradient on).
    expect(names(calls)).toEqual(['pattern', 'fillRect', 'getImageData']);
    expect(alphas).toEqual([SEE_THROUGH_ALPHA]);
    expect(SEE_THROUGH_ALPHA).toBeGreaterThan(0);
    expect(SEE_THROUGH_ALPHA).toBeLessThan(1);
    expect(p.globalAlpha).toBe(1);
    const [, style, ...box] = calls[1] ?? [];
    expect(style).toBe(calls[0]?.[1]);
    for (const n of box) expect(Number.isInteger(n)).toBe(true);
    expect(calls.at(-1)).toEqual(['getImageData', 0, 0, 1, 1]);
  });
});

function resumedCalls(): Call[] {
  const { pen: p, calls } = pen();
  drawStripKinds(p, {} as CanvasImageSource, false);
  return calls;
}

describe('warmStripKinds', () => {
  const host = (give = true) => {
    const queued = new Map<number, () => void>();
    const asked: [number, number, PredefinedColorSpace][] = [];
    const drawn: Call[][] = [];
    let next = 0;
    return {
      queued,
      asked,
      drawn,
      host: {
        canvas: (width: number, height: number, space: PredefinedColorSpace) => {
          asked.push([width, height, space]);
          if (!give) return null;
          const made = pen();
          drawn.push(made.calls);
          return { pen: made.pen, source: {} as CanvasImageSource };
        },
        frame: (step: () => void) => {
          queued.set(++next, step);
          return next;
        },
        cancel: (id: number) => {
          queued.delete(id);
        },
      },
      run: () => {
        const now = [...queued.values()];
        queued.clear();
        for (const step of now) step();
      },
    };
  };

  it('draws each pass in a frame of its own, in a fresh canvas each, then asks no more frames', () => {
    const h = host();
    warmStripKinds(h.host);
    expect(h.asked).toEqual([]);
    for (let frame = 0; frame < STRIP_KIND_PASSES.length + 2; frame++) h.run();
    expect(h.queued.size).toBe(0);
    const big = h.asked.filter(([w]) => w === STRIP_KIND_CANVAS.width);
    expect(h.drawn.filter((calls) => calls.some(([name]) => name === 'beginPath'))).toHaveLength(
      STRIP_KIND_PASSES.filter((pass) => !pass.seeThrough).length,
    );
    expect(big.map(([, , space]) => space)).toEqual(STRIP_KIND_PASSES.map(({ space }) => space));
    expect(
      h.asked.filter(
        ([w, hgt, space]) =>
          w === STRIP_KIND_PIECE.width && hgt === STRIP_KIND_PIECE.height && space === 'srgb',
      ),
    ).toHaveLength(STRIP_KIND_PASSES.length);
    // Each canvas read back once; the cleared passes cleared first.
    const reads = h.drawn.map((calls) => calls.filter(([name]) => name === 'getImageData').length);
    expect(reads.filter((n) => n > 0)).toEqual(STRIP_KIND_PASSES.map(() => 1));
    const passes = h.drawn.filter((calls) => calls.some(([name]) => name === 'getImageData'));
    expect(passes.map((calls) => calls[0]?.[0] === 'clearRect')).toEqual(
      STRIP_KIND_PASSES.map((p) => p.cleared),
    );
  });

  it('covers sRGB and the display’s colours, each resumed and cleared, in canvases the graphics chip draws', () => {
    const seen = STRIP_KIND_PASSES.map(
      ({ space, cleared, seeThrough }) =>
        `${space} ${cleared ? 'cleared' : 'resumed'}${seeThrough ? ' see-through' : ''}`,
    );
    expect(new Set(seen)).toEqual(
      new Set([
        'srgb resumed',
        'srgb cleared',
        'display-p3 resumed',
        'display-p3 cleared',
        'display-p3 resumed see-through',
      ]),
    );
    expect(seen).toHaveLength(new Set(seen).size);
    expect(STRIP_KIND_CANVAS.width * STRIP_KIND_CANVAS.height).toBeGreaterThanOrEqual(128 * 129);
    expect(STRIP_KIND_PIECE.width * STRIP_KIND_PIECE.height).toBeLessThan(128 * 129);
  });

  it('stops when the warm-up goes, and goes on where the page gives no canvas', () => {
    const h = host();
    const end = warmStripKinds(h.host);
    h.run();
    end();
    expect(h.queued.size).toBe(0);
    expect(h.drawn.filter((calls) => calls.length > 0)).toHaveLength(2);
    const none = host(false);
    warmStripKinds(none.host);
    for (let frame = 0; frame < STRIP_KIND_PASSES.length + 1; frame++) none.run();
    expect(none.queued.size).toBe(0);
    expect(none.asked).toHaveLength(2 * STRIP_KIND_PASSES.length);
  });
});
