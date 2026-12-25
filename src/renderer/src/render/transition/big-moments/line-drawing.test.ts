import { expect, it, vi } from 'vitest';
import {
  lineDrawingSegments30,
  lineDrawingPhase30,
  LINE_DRAWING_LIMIT30,
  createLineDrawingBackend30,
} from './line-drawing';
import { PHASE2_TRANSITIONS } from '../../../../../shared/decks/phase2-transition-registry';
import { resolveTransitionKind } from '../catalogue-motion';
import { transitionPhase2Frame } from '../transitions-phase2';
it('draws real contrast boundaries, not a rectangle around a slide', () => {
  const width = 20,
    height = 12,
    data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data[i + 3] = 255;
  for (let y = 3; y < 9; y++) for (let x = 5; x < 14; x++) data[(y * width + x) * 4] = 255;
  const lines = lineDrawingSegments30({ data, width, height });
  expect(lines.length).toBeGreaterThan(40);
  expect(lines.length % 4).toBe(0);
  expect(lines).toEqual(lineDrawingSegments30({ data, width, height }));
  for (let i = 0; i < lines.length; i += 4) {
    expect(lines[i]).toBeGreaterThanOrEqual(0.2);
    expect(lines[i]).toBeLessThanOrEqual(0.75);
    expect(lines[i + 1]).toBeGreaterThanOrEqual(2 / 12);
    expect(lines[i + 1]).toBeLessThanOrEqual(10 / 12);
  }
});
it('bounds captured segments and keeps the same immutable geometry while seeking', () => {
  const width = 240,
    height = 160,
    data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      data[(y * width + x) * 4] = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? 255 : 0;
      data[(y * width + x) * 4 + 3] = 255;
    }
  const lines = lineDrawingSegments30({ data, width, height });
  expect(lines.length).toBeLessThanOrEqual(LINE_DRAWING_LIMIT30 * 4);
  expect(lines.length).toBeGreaterThan(1000);
  const before = [...lines],
    phase = new Float32Array(3);
  expect(lineDrawingPhase30(0.5, phase)).toBe(phase);
  lineDrawingPhase30(1, phase);
  lineDrawingPhase30(0, phase);
  lineDrawingPhase30(0.5, phase);
  expect([...lines]).toEqual(before);
});
it('draws the outline before native words fill, and leaves only exact incoming colours at the end', () => {
  const phase = new Float32Array(3);
  lineDrawingPhase30(0, phase);
  expect(phase[0]).toBe(0);
  lineDrawingPhase30(0.2, phase);
  expect(phase[0]).toBe(1);
  expect(phase[1]).toBeGreaterThan(0);
  lineDrawingPhase30(1, phase);
  expect([...phase]).toEqual([1, 0, 1]);
  const size = { width: 1920, height: 1080 };
  expect(transitionPhase2Frame('line-drawing', 600 / 1800, size, 1800)?.words.in).toMatchObject({
    opacity: 1,
    transform: '',
    clip: '',
  });
  expect(transitionPhase2Frame('line-drawing', 1, size, 1800)?.pictures).toEqual({ in: 1, out: 0 });
});
it('adds the1800ms owner selection and preserves all Fade comfort paths', () => {
  expect(PHASE2_TRANSITIONS[43]).toMatchObject({
    kind: 'line-drawing',
    durationMs: 1800,
    family: 'Big moments',
  });
  for (const policy of [
    { gpuAvailable: false },
    { prefersReducedMotion: true },
    { failedKinds: ['line-drawing'] as const },
  ])
    expect(resolveTransitionKind('line-drawing', { movement: 'calm', ...policy })).toBe('dissolve');
});

it('keeps adjacent edge segments connected as strokes, rather than thinning them into scattered points', () => {
  const width = 64,
    height = 40,
    data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data[i + 3] = 255;
  for (let y = 8; y < 32; y++) for (let x = 12; x < 52; x++) data[(y * width + x) * 4] = 255;
  const lines = lineDrawingSegments30({ data, width, height });
  let connected = 0;
  for (let i = 4; i < lines.length; i += 4)
    if (lines[i] === lines[i - 2] && lines[i + 1] === lines[i - 1]) connected++;
  expect(connected / (lines.length / 4)).toBeGreaterThan(0.85);
});

it('keeps a black native glyph edge when its slide background is transparent', () => {
  const width = 20,
    height = 12,
    data = new Uint8ClampedArray(width * height * 4);
  for (let y = 3; y < 9; y++) for (let x = 5; x < 14; x++) data[(y * width + x) * 4 + 3] = 255;
  expect(lineDrawingSegments30({ data, width, height }).length).toBeGreaterThan(40);
});

it('draws3px bright glowing strokes over the actual crossfading slide backgrounds', () => {
  const ctx = {
    clearRect: vi.fn(),
    drawImage: vi.fn<(image: CanvasImageSource, ...geometry: number[]) => void>(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    isContextLost: () => false,
    lineWidth: 0,
    shadowBlur: 0,
  };
  const pen = {
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    getImageData: () => ({ width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4) }),
  };
  const sampler = { width: 0, height: 0, getContext: () => pen };
  const canvas = {
    width: 1920,
    height: 1080,
    dataset: {},
    getContext: () => ctx,
    ownerDocument: { createElement: () => sampler },
  } as unknown as HTMLCanvasElement;
  const old = {} as CanvasImageSource,
    next = {} as CanvasImageSource,
    oldBg = {} as CanvasImageSource,
    nextBg = {} as CanvasImageSource;
  const backend = createLineDrawingBackend30(canvas);
  expect(
    backend.draw('line-drawing', {
      progress: 0.3,
      size: { width: 1920, height: 1080 },
      outgoing: old,
      incoming: next,
      outgoingBackground: oldBg,
      incomingBackground: nextBg,
    }),
  ).toBe(true);
  expect(ctx.drawImage.mock.calls[0]?.[0]).toBe(oldBg);
  expect(ctx.drawImage.mock.calls[1]?.[0]).toBe(nextBg);
  expect(ctx.lineWidth).toBe(3);
  expect(ctx.shadowBlur).toBeGreaterThan(0);
  backend.dispose();
});
