import * as React from 'react';
import * as structure from './structure-warm-up';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawBeforeFrames, framesOnTime, STEADY_FRAMES } from '../render/frames-on-time';
import type { FrameSource } from '../render/frames-on-time';
import {
  followPlace,
  makeStructurePicture,
  nativeWindowBox,
  paintStructuralCurves,
  paintStructuralWarmUp,
  STRUCTURAL_WARM_TURNS,
  StructuralWarmUp,
  structuralWarmSlot,
  structuralWarmTurns,
} from './structure-warm-up';

vi.mock('react', async (original) => {
  const actual = await original<typeof React>();
  return { ...actual, useRef: vi.fn(actual.useRef), useLayoutEffect: vi.fn(actual.useLayoutEffect) };
});

describe('the structural warm-up is the graphics chip’s own, as the Stream panel’s is', () => {
  // Marked data-chip-warm-up, which tests/e2e/appearance-drawing.spec.ts (chipWarmUps) requires to be none at all where
  // Chromium draws without a graphics chip, it was drawn whenever the LIVE warm-up was, chip or none (review M1 of
  // s60-motion): the Stream panel's own warm-up is left out without one (LivePreview: warming && !chipless).
  it('draws nothing where Chromium draws without a graphics chip, and all of it with one', () => {
    expect(renderToStaticMarkup(createElement(StructuralWarmUp, { chipless: true }))).toBe('');
    const html = renderToStaticMarkup(createElement(StructuralWarmUp, { chipless: false }));
    expect(html).toMatch(
      /^<div[^>]*aria-hidden="true"[^>]*inert=""[^>]*data-chip-warm-up=""[^>]*data-warm-structure=""/u,
    );
    // Until a page is told, with a chip, as the warm-up assumes.
    expect(renderToStaticMarkup(createElement(StructuralWarmUp))).toBe(html);
  });

  it('can be reached by nothing: every field in it is out of the tab order, under the inert root', () => {
    const html = renderToStaticMarkup(createElement(StructuralWarmUp));
    const takers = [
      ...html.matchAll(
        /<(?:button|a|input|select|textarea)\b[^>]*>|<[a-z]+\b[^>]*\btabindex="[^"]*"[^>]*>/gu,
      ),
    ].map((m) => m[0]);
    // The Library's search field, twice (the sheet at rest and its opacity surface), and nothing else.
    expect(takers.map((tag) => /^<[a-z]+/u.exec(tag)?.[0])).toEqual(['<input', '<input']);
    for (const tag of takers) expect(tag).toContain('tabindex="-1"');
    expect(html).not.toContain('<button');
    expect(html).not.toContain('href=');
  });
});

function drawing() {
  const colors: string[] = [];
  const pen = {
    fillStyle: '',
    fillRect: vi.fn(() => colors.push(pen.fillStyle)),
  };
  const canvas = { getContext: () => pen };
  const vector = { style: { strokeOpacity: '' } };
  const copies = Array.from({ length: 4 }, (_, index) => ({
    style: { visibility: '' },
    querySelectorAll: (selector: string) =>
      selector === 'canvas' ? (index === 3 ? [canvas] : []) : selector === 'svg' ? [vector] : [],
  }));
  const root = { querySelectorAll: () => copies } as unknown as Parameters<typeof paintStructuralWarmUp>[0];
  return { root, pen, colors, vector };
}

describe('structural warm-up exercises a repaint as well as its first raster', () => {
  it('changes real canvas pixels and native vector paint on both frames of the rounded-image turn', () => {
    const { root, pen, colors, vector } = drawing();
    paintStructuralWarmUp(root, 18);
    const firstStroke = vector.style.strokeOpacity;
    paintStructuralWarmUp(root, 19);
    expect(pen.fillRect).toHaveBeenCalledTimes(2);
    expect(new Set(colors).size).toBe(2);
    expect(vector.style.strokeOpacity).not.toBe(firstStroke);
  });

  it('does not mutate hidden canvas content during the separate native Cover turns', () => {
    const { root, pen } = drawing();
    for (let frame = 0; frame < 12; frame++) paintStructuralWarmUp(root, frame);
    expect(pen.fillRect).not.toHaveBeenCalled();
  });
});

// alpha.27 warmread: the picture is read from a canvas of its own, which WarmUp makes before the warm-up is marked
// (src/main/warm-up-readback.test.ts pins where), drawn as the shown canvas is drawn and at its size.
describe('the generated picture is made apart from the shown canvas (alpha.27 warmread)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads it from a canvas of its own, the shown canvas’s size, with the same drawing', () => {
    const pen = { fillStyle: '', beginPath: vi.fn(), ellipse: vi.fn(), fill: vi.fn() };
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => pen),
      toDataURL: vi.fn(() => 'data:image/png;stand-in'),
    };
    const make = vi.fn(() => canvas);
    vi.stubGlobal('document', { createElement: make });
    expect(makeStructurePicture()).toBe('data:image/png;stand-in');
    expect(make).toHaveBeenCalledWith('canvas');
    expect([canvas.width, canvas.height]).toEqual([320, 180]);
    expect(renderToStaticMarkup(createElement(StructuralWarmUp))).toContain(
      `<canvas width="${String(canvas.width)}" height="${String(canvas.height)}"`,
    );
    expect(canvas.getContext).toHaveBeenCalledWith('2d', { alpha: true, willReadFrequently: false });
    expect(pen.fillStyle).toBe('rgba(60,74,90,0.72)');
    expect(pen.ellipse).toHaveBeenCalledWith(160, 90, 152, 82, 0, 0, Math.PI * 2);
    expect(pen.fill).toHaveBeenCalledTimes(1);
    expect(canvas.toDataURL).toHaveBeenCalledWith('image/png');
  });

  it('is none where the page gives no 2D drawing, so its tiles are left out', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
    expect(makeStructurePicture()).toBe('');
  });
});

describe('the warm-up’s window tiles follow their place in the window (review S5 of s60-motion)', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A node of a stand-in DOM: its parent, and whether a node lies in it (itself too), as Node.contains says. */
  interface Fake {
    parentElement: Fake | null;
    contains: (other: unknown) => boolean;
  }
  const fake = (parentElement: Fake | null = null): Fake => {
    const self: Fake = {
      parentElement,
      contains: (other) => {
        for (let at = other as Fake | null; at; at = at.parentElement) if (at === self) return true;
        return false;
      },
    };
    return self;
  };

  /** The window, the document and MutationObserver, as far as followPlace uses them. */
  function stubDom() {
    const heard = new Map<string, unknown>();
    vi.stubGlobal('window', {
      addEventListener: (type: string, listener: unknown) => heard.set(type, listener),
      removeEventListener: (type: string, listener: unknown) => {
        if (heard.get(type) === listener) heard.delete(type);
      },
    });
    // As the DOM's document does: a listener is one per type, listener and capture flag, and is removed only by the
    // same three. An element's scroll event does not bubble: the document hears it on its way down (a capture
    // listener), and with a listener of the other phase only its own scroll.
    type Listener = (event: { target: unknown }) => void;
    let listening: { type: string; listener: Listener; capture: boolean }[] = [];
    const capture = (options: unknown) =>
      options === true ||
      (typeof options === 'object' &&
        options !== null &&
        (options as { capture?: unknown }).capture === true);
    const doc = {
      contains: () => true,
      addEventListener: (type: string, listener: Listener, options?: unknown) => {
        const one = { type, listener, capture: capture(options) };
        if (!listening.some((l) => l.type === type && l.listener === listener && l.capture === one.capture))
          listening.push(one);
      },
      removeEventListener: (type: string, listener: Listener, options?: unknown) => {
        listening = listening.filter(
          (l) => !(l.type === type && l.listener === listener && l.capture === capture(options)),
        );
      },
    };
    vi.stubGlobal('document', doc);
    /** `target` scrolls. */
    const scroll = (target: unknown) => {
      for (const l of [...listening])
        if (l.type === 'scroll' && (l.capture || target === doc)) l.listener({ target });
    };
    // As the DOM's MutationObserver does (testpins27): an observer hears a node's attribute change only if it asked
    // for attributes (or gave a filter or old value alone) and its filter, if any, names that attribute. Unlike the
    // DOM's, it never throws the TypeErrors observe() throws for options it refuses (nothing asked for, or a filter
    // or old value with attributes: false), and a node observed again by the same observer adds a second entry, where
    // the DOM replaces the first one's options: followPlace observes each ancestor once, with attributes: true.
    const observed: { fit: () => void; nodes: unknown[] }[] = [];
    let asked: { by: { fit: () => void }; node: unknown; names: string[] | undefined }[] = [];
    vi.stubGlobal(
      'MutationObserver',
      class {
        nodes: unknown[] = [];
        constructor(readonly fit: () => void) {
          observed.push(this);
        }
        observe(node: unknown, options: MutationObserverInit = {}) {
          this.nodes.push(node);
          const attributes =
            options.attributes ??
            (options.attributeFilter !== undefined || options.attributeOldValue !== undefined);
          if (attributes) asked.push({ by: this, node, names: options.attributeFilter });
        }
        disconnect() {
          this.nodes = [];
          asked = asked.filter((a) => a.by !== this);
        }
      },
    );
    /** An attribute of `node` changes: each observer that asked to hear it is told, once. */
    const change = (node: unknown, name: string) => {
      const told = asked.filter((a) => a.node === node && (a.names?.includes(name) ?? true));
      for (const by of new Set(told.map((a) => a.by))) by.fit();
    };
    return {
      heard,
      listening: () => listening,
      scroll,
      change,
      observed: () => observed.flatMap((o) => o.nodes),
    };
  }

  // Body-portaled, black and above the operator's panels: widening the window moves the fixed-width right column and its
  // LIVE box, with no size or style of theirs changed, and a tile left where it was would cover the middle column.
  it('fits again when the window is resized, and when an ancestor’s style changes, until it ends', () => {
    const dom = stubDom();
    const column = fake();
    const box = fake(column);
    const fit = vi.fn();
    const stop = followPlace(fake(box) as unknown as HTMLElement, fit);
    expect(dom.observed()).toEqual([box, column]);
    const resized = dom.heard.get('resize');
    expect(typeof resized, 'a resize listener').toBe('function');
    if (typeof resized === 'function') (resized as () => void)();
    expect(fit).toHaveBeenCalledOnce();
    // An ancestor's own style changes, the column's, then the box's: the tile fits again each time. (The host's own
    // size is heard as a style too: StructuralDrawing's ResizeObserver places the grid, every tile's ancestor, by its
    // style; structure-warm-chain.test.ts.)
    dom.change(column, 'style');
    expect(fit).toHaveBeenCalledTimes(2);
    dom.change(box, 'style');
    expect(fit).toHaveBeenCalledTimes(3);
    stop();
    expect([...dom.heard.keys()]).toEqual([]);
    expect(dom.observed()).toEqual([]);
    expect(dom.listening()).toEqual([]);
    dom.change(column, 'style');
    expect(fit).toHaveBeenCalledTimes(3);
  });

  // LiveColumn's scroller (live-scroll) holds the LIVE box. It moves the box with no style, size or window changed:
  // review S5's class of defect, T18 (A). Each way it moves, a scroll event of live-scroll's.
  it.each([
    ['as the column comes to stand, its own scroll given back to 0 (LiveColumn.tsx, scrolling → standing)'],
    [
      'as what is open stops fitting whole, the sections’ scroll carried into it (LiveColumn.tsx, wholeFits → false)',
    ],
    ['by the wheel'],
  ])('fits again when the live column’s scroller scrolls %s, until it ends', () => {
    const dom = stubDom();
    const column = fake();
    const liveScroll = fake(column);
    const still = fake(liveScroll);
    const box = fake(still);
    const source = fake(box);
    // A list beside it, in the same column: its scroll moves nothing that holds the tile's source.
    const beside = fake(column);
    const fit = vi.fn();
    const stop = followPlace(source as unknown as HTMLElement, fit);
    dom.scroll(liveScroll);
    expect(fit).toHaveBeenCalledOnce();
    dom.scroll(beside);
    expect(fit, 'a list beside it scrolls').toHaveBeenCalledOnce();
    stop();
    expect(dom.listening()).toEqual([]);
    dom.scroll(liveScroll);
    expect(fit).toHaveBeenCalledOnce();
  });
});
describe('every native Cover and drawing has its turns once the pictures are decoded (review S1 of s60-motion)', () => {
  // The LIVE warm-up's during step, as render/WarmUp.tsx draws it: two bounded frames, a steady pass, the pictures'
  // decode, the bounded frames the turns ask for, then two more steady passes. Its frames come every 16 ms, but for the
  // first `late`, 120 ms each, as a GPU still making pipelines draws them: the first pass then takes more of them.
  const turnsAfterDecode = async (late: number) => {
    const turns = structuralWarmTurns();
    const after: number[] = [];
    let decoded = false;
    let t = 0;
    let made = 0;
    const frame: FrameSource = (tick) => {
      made += 1;
      t += made <= late ? 120 : 16;
      const at = t;
      queueMicrotask(() => {
        tick(at);
      });
      return made;
    };
    const each = () => {
      const turn = turns.next();
      if (decoded) after.push(structuralWarmSlot(turn));
    };
    const live = () => true;
    const keep = () => undefined;
    const bounded = (count: number) =>
      new Promise<void>((ready) => {
        drawBeforeFrames({ count, each, live, keep, ready, frame });
      });
    const steady = () => framesOnTime({ maxMs: 5000, each, live, keep, frame });
    await bounded(2);
    await steady();
    decoded = true;
    const more = turns.decoded(2 * (STEADY_FRAMES + 1));
    if (more > 0) await bounded(more);
    await steady();
    await steady();
    return after;
  };
  const cycle = Array.from({ length: STRUCTURAL_WARM_TURNS }, (_, turn) => structuralWarmSlot(turn));

  it.each([0, 9, 15])(
    'gives each its whole cycle of turns after the decode (the first %i frames late)',
    async (late) => {
      const after = await turnsAfterDecode(late);
      // Copies 0 and 1 are the wide and four-three Covers, 2 the painted wide Cover at its four places, 3 to 6 the
      // structural drawings: in C every Cover had two frames in every pass, the passes after the decode too.
      for (let slot = 0; slot <= 6; slot++)
        expect(
          after.filter((seen) => seen === slot).length,
          `copy ${String(slot)}'s frames after the decode`,
        ).toBeGreaterThanOrEqual(cycle.filter((seen) => seen === slot).length);
    },
  );
});

it('gives the decoded rounded image four visible turns before the existing top-up can be cut', async () => {
  const turns = structuralWarmTurns();
  // The slow first cycle can end before the late image turn. Decode attempts then settle, as in WarmUp.
  for (let frame = 0; frame < 18; frame++) turns.next();
  await Promise.resolve();
  const count = turns.decoded(2 * (STEADY_FRAMES + 1));
  expect(count, 'the existing top-up budget').toBe(8);
  const copies = Array.from({ length: 4 }, () => ({
    style: { visibility: '' },
    querySelectorAll: () => [],
  }));
  const root = {
    querySelectorAll: (selector: string) => (selector === '[data-warm-structure-copy]' ? copies : []),
  } as unknown as HTMLElement;
  const queued: (() => void)[] = [];
  const visible: boolean[] = [];
  let live = true;
  const each = () => {
    paintStructuralWarmUp(root, turns.next());
    visible.push(copies[3]?.style.visibility === 'visible');
  };
  const ready = vi.fn();
  const frame: FrameSource = (tick) => {
    queued.push(() => tick(0));
    return queued.length;
  };
  drawBeforeFrames({ count, each, live: () => live, keep: () => undefined, ready, frame });
  while (queued.length > 0) queued.shift()?.();
  live = false; // The independent overall cap can fire here, before either remaining steady pass.
  expect(ready).toHaveBeenCalledOnce();
  expect(visible).toHaveLength(8);
  expect(visible.slice(0, 4), 'upload and resumed rounded-image opportunities precede the cap').toEqual([
    true,
    true,
    true,
    true,
  ]);
  const beforeCut = visible.length;
  drawBeforeFrames({ count: 2, each, live: () => live, keep: () => undefined, ready, frame });
  expect(visible).toHaveLength(beforeCut);
  expect(queued).toHaveLength(0);
});

it('preserves every native slot count across the complete post-decode cycle', () => {
  const turns = structuralWarmTurns();
  turns.decoded(14);
  const after = Array.from({ length: STRUCTURAL_WARM_TURNS }, () => structuralWarmSlot(turns.next()));
  const before = Array.from({ length: STRUCTURAL_WARM_TURNS }, (_, turn) => structuralWarmSlot(turn));
  for (let slot = 0; slot <= 6; slot++)
    expect(after.filter((seen) => seen === slot)).toHaveLength(before.filter((seen) => seen === slot).length);
});

it('keeps the native rounded image drawn through its upload and a resumed compositor pass', () => {
  const turns = Array.from({ length: 22 }, (_, frame) => structuralWarmSlot(frame));
  expect(turns.filter((slot) => slot === 6).length).toBeGreaterThanOrEqual(4);
});

it('draws the clipped native stroke on both sides of a real canvas read dependency', () => {
  const calls: { name: string; args: unknown[]; depth: number }[] = [];
  let depth = 0;
  let clipped = false;
  const savedClips: boolean[] = [];
  const textClips: boolean[] = [];
  const pen = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    save: () => {
      savedClips.push(clipped);
      depth++;
    },
    restore: () => {
      clipped = savedClips.pop() ?? false;
      depth--;
    },
    ...Object.fromEntries(
      [
        'fill',
        'beginPath',
        'roundRect',
        'rect',
        'clip',
        'moveTo',
        'bezierCurveTo',
        'stroke',
        'fillText',
        'drawImage',
      ].map((name) => [
        name,
        (...args: unknown[]) => {
          if (name === 'clip') clipped = true;
          if (name === 'fillText') textClips.push(clipped);
          calls.push({ name, args, depth });
        },
      ]),
    ),
  };
  const target = { width: 512, height: 512 } as HTMLCanvasElement;
  const ring = {} as Path2D;
  paintStructuralCurves(pen as unknown as CanvasRenderingContext2D, target, ring, 18);
  expect(calls[0]).toEqual({ name: 'fill', args: [ring, 'evenodd'], depth: 0 });
  const rectangles = calls.filter((call) => call.name === 'rect').map((call) => call.args);
  expect(rectangles).toHaveLength(2);
  expect(rectangles[0]).toEqual([0, 0, target.width, target.height]);
  const [ix = 0, iy = 0, iw = 0, ih = 0] = (rectangles[1] ?? []).map(Number);
  const insets = [ix, iy, target.width - ix - iw, target.height - iy - ih];
  expect(insets.every((inset) => inset > 0)).toBe(true);
  expect(new Set(insets).size).toBeGreaterThan(1);
  expect(iw).toBeGreaterThan(0);
  expect(ih).toBeGreaterThan(0);
  const inverseFill = calls.findIndex(
    (call) => call.name === 'fill' && call.args.length === 1 && call.args[0] === 'evenodd',
  );
  const firstStroke = calls.findIndex((call) => call.name === 'stroke');
  expect(inverseFill).toBeGreaterThan(calls.findLastIndex((call) => call.name === 'rect'));
  expect(inverseFill).toBeLessThan(firstStroke);
  const read = calls.findIndex((call) => call.name === 'drawImage');
  const strokes = calls.flatMap((call, index) => (call.name === 'stroke' ? [index] : []));
  expect(strokes).toHaveLength(2);
  expect(strokes[0]).toBeLessThan(read);
  expect(strokes[1]).toBeGreaterThan(read);
  expect(calls.filter((call) => call.name === 'stroke').map((call) => call.depth)).toEqual([1, 1]);
  expect(calls.filter((call) => call.name === 'clip')).toHaveLength(2);
  const text = calls.flatMap((call, index) => (call.name === 'fillText' ? [index] : []));
  expect(text).toHaveLength(2);
  expect(text[0]).toBeLessThan(read);
  expect(text[1]).toBeGreaterThan(read);
  expect(calls.filter((call) => call.name === 'fillText').map((call) => call.depth)).toEqual([1, 1]);
  expect(textClips).toEqual([true, true]);
  expect(calls.filter((call) => call.name === 'fillText').map((call) => call.args)).toEqual([
    ['Aa', -4, 14],
    ['Aa', -4, 14],
  ]);
  expect(clipped).toBe(false);
  expect(savedClips).toEqual([]);
  expect(depth).toBe(0);
  const [source, sx, sy, sw, sh, dx, dy, dw, dh] = calls[read]?.args ?? [];
  expect(source).toBe(target);
  // The copied patch overlaps the curve's midpoint: a pixel dependency across the self-read.
  const curve = calls.find((call) => call.name === 'bezierCurveTo')?.args.map(Number);
  expect(curve).toHaveLength(6);
  const [cx1 = 0, cy1 = 0, cx2 = 0, cy2 = 0, ex = 0, ey = 0] = curve ?? [];
  const midpoint = [0.375 * cx1 + 0.375 * cx2 + 0.125 * ex, 0.375 * cy1 + 0.375 * cy2 + 0.125 * ey];
  expect(Number(dx)).toBeLessThan(midpoint[0] ?? 0);
  expect(Number(dx) + Number(dw)).toBeGreaterThan(midpoint[0] ?? 0);
  expect(Number(dy)).toBeLessThan(midpoint[1] ?? 0);
  expect(Number(dy) + Number(dh)).toBeGreaterThan(midpoint[1] ?? 0);

  for (const [x, y, w, h] of [
    [sx, sy, sw, sh],
    [dx, dy, dw, dh],
  ]) {
    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(Number(x) + Number(w)).toBeLessThanOrEqual(target.width);
    expect(Number(y) + Number(h)).toBeLessThanOrEqual(target.height);
  }
  expect(
    Number(dx) + Number(dw) <= Number(sx) ||
      Number(sx) + Number(sw) <= Number(dx) ||
      Number(dy) + Number(dh) <= Number(sy) ||
      Number(sy) + Number(sh) <= Number(dy),
  ).toBe(true);
});

it('keeps the early native image rasters free of the later canvas read dependency', () => {
  const fill = vi.fn();
  const drawImage = vi.fn();
  const stroke = vi.fn();
  const fillText = vi.fn();
  const pen = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    fill,
    drawImage,
    stroke,
    fillText,
    ...Object.fromEntries(
      ['save', 'restore', 'beginPath', 'roundRect', 'clip', 'moveTo', 'bezierCurveTo'].map((name) => [
        name,
        vi.fn(),
      ]),
    ),
  };
  const target = { width: 512, height: 512 } as HTMLCanvasElement;
  const ring = {} as Path2D;
  for (let frame = 0; frame < 18; frame++)
    paintStructuralCurves(pen as unknown as CanvasRenderingContext2D, target, ring, frame);
  expect(fill).toHaveBeenCalledTimes(18);
  expect(drawImage).not.toHaveBeenCalled();
  expect(stroke).not.toHaveBeenCalled();
  expect(fillText).not.toHaveBeenCalled();
});

// In a short window the LIVE paper is 199 × 112 (rows2's 112 px box), which once squeezed the native window to 151 × 72.
// Its 224 × 128 drawing (preserveAspectRatio none) then stretched unevenly, its rounded clip lost its circular corners,
// and the Mac GPU clipped the window's text through depth, never the analytic clip the Library's rounded clips use.
it('keeps the native window the drawing’s own 224 × 128 shape when the LIVE paper is short or narrow', () => {
  const picture = { left: 32, top: 24 };
  expect(nativeWindowBox({ left: 0, top: 0, right: 199, bottom: 112 }, picture)).toEqual({
    left: 32,
    top: 24,
    width: 126,
    height: 72,
  });
  const narrow = nativeWindowBox({ left: 0, top: 0, right: 200, bottom: 300 }, picture);
  expect(narrow.width).toBe(152);
  expect(narrow.width / narrow.height).toBeCloseTo(224 / 128, 9);
  expect(nativeWindowBox({ left: 0, top: 0, right: 400, bottom: 225 }, picture)).toEqual({
    left: 32,
    top: 24,
    width: 224,
    height: 128,
  });
  expect(nativeWindowBox({ left: 0, top: 0, right: 80, bottom: 30 }, picture)).toMatchObject({
    width: 0,
    height: 0,
  });
});

describe('the first structural frames warm the clipped native stroke before the image turns', () => {
  it('paints at mount and the first two during turns, with a real read between clipped strokes and glyphs', async () => {
    const actual = await vi.importActual<typeof React>('react');
    const early = Reflect.get(structure, 'EarlyStructuralCanvas') as (() => unknown) | undefined;
    expect(typeof early, 'the production early canvas is wired').toBe('function');
    if (!early) return;
    const calls: { name: string; args: unknown[]; clipped: boolean }[] = [];
    const clips: boolean[] = [];
    let clipped = false;
    const pen = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      font: '',
      ...Object.fromEntries(
        [
          'fill',
          'beginPath',
          'roundRect',
          'rect',
          'clip',
          'moveTo',
          'bezierCurveTo',
          'stroke',
          'fillText',
          'drawImage',
          'clearRect',
        ].map((name) => [
          name,
          (...args: unknown[]) => {
            if (name === 'clip') clipped = true;
            calls.push({ name, args, clipped });
          },
        ]),
      ),
      save: () => clips.push(clipped),
      restore: () => {
        clipped = clips.pop() ?? false;
      },
    };
    const target = { width: 512, height: 512, getContext: () => pen };
    vi.stubGlobal(
      'Path2D',
      class {
        moveTo = vi.fn();
        quadraticCurveTo = vi.fn();
        closePath = vi.fn();
      },
    );
    const cleanups: (() => void)[] = [];
    vi.mocked(React.useRef).mockReturnValue({ current: target });
    vi.mocked(React.useLayoutEffect).mockImplementation((effect) => {
      const cleanup = effect();
      if (cleanup) cleanups.push(cleanup);
    });
    const root = {
      querySelectorAll: (selector: string) => (selector === 'canvas' ? [target] : []),
    } as unknown as HTMLElement;
    const check = () => {
      const strokes = calls.flatMap((call, index) => (call.name === 'stroke' ? [index] : []));
      const glyphs = calls.flatMap((call, index) => (call.name === 'fillText' ? [index] : []));
      const read = calls.findIndex((call) => call.name === 'drawImage');
      expect(strokes).toHaveLength(2);
      expect(glyphs).toHaveLength(2);
      for (const indices of [strokes, glyphs]) {
        expect(indices[0]).toBeLessThan(read);
        expect(indices[1]).toBeGreaterThan(read);
        expect(indices.map((index) => calls[index]?.clipped)).toEqual([true, true]);
      }
      expect(calls.filter((call) => call.name === 'roundRect').map((call) => call.args)).toEqual([
        [0.5, 0.5, 223, 127, 6],
        [0.5, 0.5, 223, 127, 6],
      ]);
      const [source, sx, sy, sw, sh, dx, dy, dw, dh] = calls[read]?.args ?? [];
      expect(source).toBe(target);
      for (const [x, y, w, h] of [
        [sx, sy, sw, sh],
        [dx, dy, dw, dh],
      ]) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(Number(x) + Number(w)).toBeLessThanOrEqual(target.width);
        expect(Number(y) + Number(h)).toBeLessThanOrEqual(target.height);
      }
      expect(
        Number(dx) + Number(dw) <= Number(sx) ||
          Number(sx) + Number(sw) <= Number(dx) ||
          Number(dy) + Number(dh) <= Number(sy) ||
          Number(sy) + Number(sh) <= Number(dy),
      ).toBe(true);
      expect(clips).toEqual([]);
      expect(clipped).toBe(false);
      calls.length = 0;
    };
    try {
      early();
      check();
      paintStructuralWarmUp(root, 0);
      check();
      paintStructuralWarmUp(root, 1);
      check();
    } finally {
      cleanups.forEach((cleanup) => cleanup());
      vi.unstubAllGlobals();
      vi.mocked(React.useRef).mockImplementation(actual.useRef);
      vi.mocked(React.useLayoutEffect).mockImplementation(actual.useLayoutEffect);
    }
  });
});

it('offers the structural picture in the four cold callbacks before a cap can cut the first steady pass', () => {
  const turns = structuralWarmTurns();
  const copies = Array.from({ length: 4 }, () => ({ style: { visibility: '' }, querySelectorAll: () => [] }));
  const root = {
    querySelectorAll: (selector: string) => (selector === '[data-warm-structure-copy]' ? copies : []),
  } as unknown as HTMLElement;
  const queued: ((t: number) => void)[] = [];
  const visible: boolean[] = [];
  let live = true;
  let firstSteadyComplete = false;
  const frame: FrameSource = (tick) => {
    queued.push(tick);
    return queued.length;
  };
  const each = () => {
    paintStructuralWarmUp(root, turns.next());
    visible.push(copies[3]?.style.visibility === 'visible');
  };
  // The original two bounded callbacks and then the original first steady pass. Synthetic delivery gaps
  // model four opportunities before an independent cap, not measured native rAF timestamps or GPU completion.
  drawBeforeFrames({
    count: 2,
    each,
    live: () => live,
    keep: () => undefined,
    frame,
    ready: () => {
      void framesOnTime({ maxMs: 5000, each, live: () => live, keep: () => undefined, frame }).then(() => {
        firstSteadyComplete = true;
      });
    },
  });
  for (const at of [0, 16, 4208, 4707]) queued.shift()?.(at);
  live = false;
  queued.shift()?.(4723);
  expect(visible, 'all four offered cold turns expose the late structural drawing').toEqual([
    true,
    true,
    true,
    true,
  ]);
  expect(firstSteadyComplete, 'the cap did not complete the first steady barrier').toBe(false);
  expect(queued).toHaveLength(0);
});

it('preserves every native slot count in the complete initial cycle after prioritizing the structural picture', () => {
  const turns = structuralWarmTurns();
  const initial = Array.from({ length: STRUCTURAL_WARM_TURNS }, () => structuralWarmSlot(turns.next()));
  const canonical = Array.from({ length: STRUCTURAL_WARM_TURNS }, (_, turn) => structuralWarmSlot(turn));
  for (let slot = 0; slot <= 6; slot++)
    expect(initial.filter((seen) => seen === slot)).toHaveLength(
      canonical.filter((seen) => seen === slot).length,
    );
});
