import { expect, it, vi } from 'vitest';
import type { ShowFrame } from '../frame';
import type * as OneChip from '../one-chip';
import { universes } from './universes';

/*
 * Two sizes of it take turns on the chip's one canvas (LIVE and a screen's card), and a hall whose computer is slow draws it
 * smaller than it began: each time the timer lays down what was drawn just now, which stands in the canvas's lower left.
 */
const canvas = vi.hoisted(() => ({ width: 2, height: 2 }) as unknown as HTMLCanvasElement);
vi.mock('../one-chip', async (own) => {
  const real = await own<typeof OneChip>();
  const draw = (w: number, h: number): boolean => {
    real.roomFor(canvas, w, h);
    return true;
  };
  return { ...real, oneChip: () => ({ here: () => ({ canvas, draw }) }) };
});
vi.mock('../others/carved', () => ({ drawTime: vi.fn(), drawQuiet: vi.fn() }));
vi.mock('./drops-way', () => ({ isTall: () => false, seeWorlds: () => ({}) }));

it('Journey through universes lays down what was drawn just now, also after a larger one', () => {
  const drawImage = vi.fn();
  const ctx = { drawImage } as unknown as CanvasRenderingContext2D;
  const at = (w: number, h: number): ShowFrame =>
    ({ w, h, numbers: { x: 0, y: h * 0.27, w, h: h * 0.46 }, message: false, past: null }) as ShowFrame;
  universes(ctx, at(1920, 1080));
  expect(drawImage).toHaveBeenLastCalledWith(canvas, 0, 0, 1920, 1080, 0, 0, 1920, 1080);
  universes(ctx, at(1280, 720));
  expect(drawImage).toHaveBeenLastCalledWith(canvas, 0, 360, 1280, 720, 0, 0, 1280, 720);
});
