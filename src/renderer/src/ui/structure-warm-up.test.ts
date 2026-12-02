import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  nativeWindowBox,
  paintStructuralCurves,
  paintStructuralWarmUp,
  StructuralWarmUp,
  structuralWarmSlot,
} from './structure-warm-up';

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
