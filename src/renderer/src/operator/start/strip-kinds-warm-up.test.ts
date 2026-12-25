import { describe, expect, it } from 'vitest';
import {
  STRIP_KIND_CANVAS,
  STRIP_KIND_IDLE_MS,
  STRIP_KIND_PASSES,
  STRIP_KIND_PIECE,
  STRIP_KIND_STOPS,
  SEE_THROUGH_ALPHA,
  drawKeyLights,
  drawSeeThroughPicture,
  drawStripKinds,
  paintStripPiece,
  warmStripKinds,
  type StripCanvas,
  type StripPen,
} from './strip-kinds-warm-up';

/*
 * The panels' title strip's kinds of drawing, made in the warm-up (sc-panim round 3, WARMUP-GRADIENT). Whether the
 * graphics chip makes them is proved by its trace (motionpanels-warm-pipelines.spec.ts :129, motionpanels.spec.ts :453);
 * this pins the drawing that does it, with a pen that writes down what it is asked. The pen can also be read from, as a
 * canvas's can, and would write that down too: no pass ever reads a pixel back (round 4: the start waited on it).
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
    createRadialGradient: (...args: number[]) => gradient(args),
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
    lineTo: (...args: number[]) => calls.push(['lineTo', ...args]),
    moveTo: (...args: number[]) => calls.push(['moveTo', ...args]),
  };
  // A real pen's read, written down should anything ask for it.
  Object.assign(made, {
    getImageData: (sx: number, sy: number, sw: number, sh: number) => {
      calls.push(['getImageData', sx, sy, sw, sh]);
      return {} as ImageData;
    },
  });
  return { pen: made, calls };
}

const names = (calls: Call[]) => calls.map(([name]) => name);

describe('a strip pass drawn in a canvas no one sees', () => {
  it('draws a multisampled path, the strip tiled a pixel down (also between pixels), then the opaque two-stop strip on whole pixels', () => {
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
      'fillRect',
      'gradient',
      'fillRect',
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
    const [tiled, soft, strip] = rects;
    for (const [, , ...box] of [tiled ?? [], strip ?? []])
      for (const n of box) expect(Number.isInteger(n)).toBe(true);
    // The tiled strip once more between them, inside the canvas and clear of the other two: a row's picture, softly edged.
    expect(soft?.[1]).toBe(tiled?.[1]);
    expect([Number(soft?.[2]) % 1, Number(soft?.[3]) % 1]).toEqual([0.5, 0.5]);
    expect(Number(soft?.[3])).toBeGreaterThan(Number(tiled?.[3]) + Number(tiled?.[5]));
    expect(Number(soft?.[3]) + Number(soft?.[5])).toBeLessThan(STRIP_KIND_CANVAS.height);
    // Tiled, moved one pixel down within its box, as a strip at background-position 0 1px.
    const [, pattern] = calls.find(([name]) => name === 'pattern') ?? [];
    expect(pattern).toMatchObject({ repeat: 'repeat', moved: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 1 } });
    // Before the first gradient: a canvas pen dithers from its first gradient on, and the page's picture is undithered.
    expect(rects[0]?.[1]).toBe(pattern);
    expect(names(calls).indexOf('pattern')).toBeLessThan(names(calls).indexOf('gradient'));
    // Nothing read back: the canvas is handed on by its host (warmStripKinds).
    expect(names(calls)).not.toContain('getImageData');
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
  it('fills the tiled piece at part opacity on whole pixels, alone in its pass, undithered, reading nothing back', () => {
    const { pen: p, calls } = pen();
    const alphas: number[] = [];
    const fillRect = p.fillRect;
    p.fillRect = (...args: [number, number, number, number]) => {
      alphas.push(p.globalAlpha);
      fillRect(...args);
    };
    drawSeeThroughPicture(p, {} as CanvasImageSource);
    // No path (not multisampled) and no gradient before it (a canvas pen dithers from its first gradient on).
    expect(names(calls)).toEqual(['pattern', 'fillRect']);
    expect(alphas).toEqual([SEE_THROUGH_ALPHA]);
    expect(SEE_THROUGH_ALPHA).toBeGreaterThan(0);
    expect(SEE_THROUGH_ALPHA).toBeLessThan(1);
    expect(p.globalAlpha).toBe(1);
    const [, style, ...box] = calls[1] ?? [];
    expect(style).toBe(calls[0]?.[1]);
    for (const n of box) expect(Number.isInteger(n)).toBe(true);
  });
});

describe('a key’s light and its band, drawn in a canvas no one sees', () => {
  it('draws a multisampled path, then a round light of four stops at most and a band of five to eight, between pixels', () => {
    const { pen: p, calls } = pen();
    drawKeyLights(p);
    const path = names(resumedCalls()).slice(0, 6);
    expect(names(calls)).toEqual([...path, 'gradient', 'gradient', 'fillRect', 'fillRect']);
    const [light, band] = calls.filter(([name]) => name === 'gradient');
    // Six numbers are a round gradient's (two middles, each with how far), four a straight one's.
    expect(light).toHaveLength(1 + 6 + 1);
    expect(band).toHaveLength(1 + 4 + 1);
    expect((light?.at(-1) as unknown[]).length).toBeLessThanOrEqual(4);
    expect((band?.at(-1) as unknown[]).length).toBeGreaterThan(4);
    expect((band?.at(-1) as unknown[]).length).toBeLessThanOrEqual(8);
    // Edges between pixels are softened, as a round corner's are: on whole pixels it is another kind.
    for (const [, , x, y] of calls.filter(([name]) => name === 'fillRect'))
      expect([Number(x) % 1, Number(y) % 1]).toEqual([0.5, 0.5]);
    expect(names(calls)).not.toContain('getImageData');
    expect(names(calls)).not.toContain('clearRect');
  });
});

function resumedCalls(): Call[] {
  const { pen: p, calls } = pen();
  drawStripKinds(p, {} as CanvasImageSource, false);
  return calls;
}

describe('warmStripKinds', () => {
  const host = (give = true) => {
    const frames = new Map<number, () => void>();
    const idles = new Map<number, () => void>();
    const asked: [number, number, PredefinedColorSpace][] = [];
    const drawn: Call[][] = [];
    // What happened, in order: a canvas drawn (its calls' index in `drawn`), a canvas sent, a frame or idle moment run.
    const log: string[] = [];
    let next = 0;
    const queue = (into: Map<number, () => void>) => (step: () => void) => {
      const id = ++next;
      into.set(id, step);
      return () => {
        into.delete(id);
      };
    };
    const run = (from: Map<number, () => void>, what: string) => () => {
      const now = [...from.values()];
      from.clear();
      log.push(what);
      for (const step of now) step();
    };
    return {
      frames,
      idles,
      asked,
      drawn,
      log,
      host: {
        canvas: (width: number, height: number, space: PredefinedColorSpace): StripCanvas | null => {
          asked.push([width, height, space]);
          if (!give) return null;
          const made = pen();
          const at = drawn.push(made.calls) - 1;
          return { pen: made.pen, source: { at } as unknown as CanvasImageSource };
        },
        send: ({ source }: StripCanvas) => {
          log.push(`send ${String((source as unknown as { at: number }).at)}`);
        },
        frame: queue(frames),
        idle: queue(idles),
      },
      frame: run(frames, 'frame'),
      idle: run(idles, 'idle'),
    };
  };

  it('begins two frames on, then draws one pass at each idle moment, never in a frame', () => {
    const h = host();
    warmStripKinds(h.host);
    // Nothing with the warm-up's own first frames: two frames, and only then an idle moment.
    h.idle();
    expect(h.asked).toEqual([]);
    h.frame();
    expect(h.idles.size).toBe(0);
    h.frame();
    expect(h.asked).toEqual([]);
    expect(h.frames.size).toBe(0);
    expect(h.idles.size).toBe(1);
    for (let pass = 1; pass <= STRIP_KIND_PASSES.length; pass++) {
      h.frame();
      expect(h.asked).toHaveLength(2 * (pass - 1));
      h.idle();
      expect(h.asked).toHaveLength(2 * pass);
      expect(h.frames.size).toBe(0);
    }
    expect(h.idles.size).toBe(0);
    expect(h.frames.size).toBe(0);
  });

  it('hands each pass’s canvas to the graphics chip once, as it is drawn, and reads no pixel back', () => {
    const h = host();
    warmStripKinds(h.host);
    h.frame();
    h.frame();
    for (let pass = 0; pass < STRIP_KIND_PASSES.length + 2; pass++) h.idle();
    const big = h.asked.filter(([w]) => w === STRIP_KIND_CANVAS.width);
    expect(big.map(([, , space]) => space)).toEqual(STRIP_KIND_PASSES.map(({ space }) => space));
    expect(
      h.asked.filter(
        ([w, hgt, space]) =>
          w === STRIP_KIND_PIECE.width && hgt === STRIP_KIND_PIECE.height && space === 'srgb',
      ),
    ).toHaveLength(STRIP_KIND_PASSES.length);
    // Each idle moment: the piece and the pass's canvas made, then that canvas (never the piece) sent.
    const passes = h.drawn.filter((_, at) => at % 2 === 1);
    expect(h.log.filter((line) => line !== 'frame')).toEqual([
      ...STRIP_KIND_PASSES.flatMap((_, pass) => ['idle', `send ${String(2 * pass + 1)}`]),
      'idle',
      'idle',
    ]);
    expect(passes.filter((calls) => calls.some(([name]) => name === 'beginPath'))).toHaveLength(
      STRIP_KIND_PASSES.filter((pass) => !pass.seeThrough).length,
    );
    expect(passes.map((calls) => calls[0]?.[0] === 'clearRect')).toEqual(
      STRIP_KIND_PASSES.map((p) => p.cleared),
    );
    for (const calls of h.drawn) expect(names(calls)).not.toContain('getImageData');
  });

  it('waits a quarter of a second at most for each idle moment', () => {
    expect(STRIP_KIND_IDLE_MS).toBeGreaterThan(0);
    expect(STRIP_KIND_IDLE_MS * STRIP_KIND_PASSES.length).toBeLessThanOrEqual(1500);
  });

  it('covers sRGB and the display’s colours, each resumed and cleared, in canvases the graphics chip draws', () => {
    const seen = STRIP_KIND_PASSES.map(
      ({ space, cleared, seeThrough, lights }) =>
        `${space} ${cleared ? 'cleared' : 'resumed'}${seeThrough ? ' see-through' : ''}${lights ? ' lights' : ''}`,
    );
    expect(new Set(seen)).toEqual(
      new Set([
        'srgb resumed',
        'srgb cleared',
        'display-p3 resumed',
        'display-p3 cleared',
        'display-p3 resumed see-through',
        'display-p3 resumed lights',
      ]),
    );
    expect(seen).toHaveLength(new Set(seen).size);
    expect(STRIP_KIND_CANVAS.width * STRIP_KIND_CANVAS.height).toBeGreaterThanOrEqual(128 * 129);
    expect(STRIP_KIND_PIECE.width * STRIP_KIND_PIECE.height).toBeLessThan(128 * 129);
  });

  it('stops when the warm-up goes, at any step, and goes on where the page gives no canvas', () => {
    for (const at of [0, 1, 2, 3]) {
      const h = host();
      const end = warmStripKinds(h.host);
      if (at > 0) h.frame();
      if (at > 1) h.frame();
      if (at > 2) h.idle();
      end();
      expect(h.frames.size + h.idles.size).toBe(0);
      expect(h.asked).toHaveLength(at > 2 ? 2 : 0);
    }
    const none = host(false);
    warmStripKinds(none.host);
    none.frame();
    none.frame();
    for (let pass = 0; pass < STRIP_KIND_PASSES.length + 1; pass++) none.idle();
    expect(none.frames.size + none.idles.size).toBe(0);
    expect(none.asked).toHaveLength(2 * STRIP_KIND_PASSES.length);
    expect(none.log.filter((line) => line.startsWith('send'))).toEqual([]);
  });
});
