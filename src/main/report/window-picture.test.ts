import type { WebContents } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import { takeWindow } from './window-picture';

/*
 * Report a Problem's picture of the window (alpha.31): taken once, before the dialog draws, and made ready (blanked, and
 * its small copy) once, only when asked for, so that the dialog need not wait for it.
 */

/** As much of Electron's NativeImage as is used here. */
interface PlaceholderImage {
  isEmpty(): boolean;
  getScaleFactors(): number[];
  getSize(): { width: number; height: number };
  toBitmap(): Buffer;
  resize(): PlaceholderImage;
  toJPEG(): Buffer;
}
const { image, made } = vi.hoisted(() => {
  /** Every small copy made, in order. */
  const made: string[] = [];
  const image = (width: number, height: number, pixels: Buffer): PlaceholderImage => ({
    isEmpty: () => width === 0,
    getScaleFactors: () => [1],
    getSize: () => ({ width, height }),
    toBitmap: () => pixels,
    resize: () => {
      made.push('resized');
      return image(2, 2, Buffer.alloc(16, 7));
    },
    toJPEG: () => {
      made.push(`jpeg of ${String(pixels[0])}`);
      return Buffer.from('small');
    },
  });
  return { image, made };
});
vi.mock('electron', () => ({
  nativeImage: {
    createFromBitmap: (pixels: Buffer, size: { width: number; height: number }) =>
      image(size.width, size.height, pixels),
    createFromDataURL: () => image(1, 1, Buffer.from([0, 0, 255, 255])),
  },
}));

const contents = (steps: string[], page: unknown, width = 4) =>
  ({
    executeJavaScript: () => {
      steps.push('read');
      return Promise.resolve(page);
    },
    capturePage: () => {
      steps.push('take');
      return Promise.resolve(image(width, 4, Buffer.alloc(width * 16, 9)));
    },
  }) as unknown as WebContents;
const PAGE = { width: 4, height: 4, rects: [[0, 0, 4, 4]] };

describe('Report a Problem’s picture of the window', () => {
  it('is taken once, and made ready once, when it is first asked for, from blanked pixels alone', async () => {
    const steps: string[] = [];
    const taken = await takeWindow(contents(steps, PAGE));
    expect(steps).toEqual(['read', 'take', 'read']);
    expect(taken).toMatchObject({ width: 4, height: 4 });
    expect(made, 'nothing made before the dialog is there').toEqual([]);
    const ready = taken?.made();
    expect(ready?.thumb).toBe(`data:image/jpeg;base64,${Buffer.from('small').toString('base64')}`);
    expect([...(ready?.picture.pixels.slice(0, 4) ?? [])]).toEqual([128, 128, 128, 255]);
    expect(made).toEqual(['resized', 'jpeg of 128']);
    expect(taken?.made()).toBe(ready);
    expect(made).toHaveLength(2);
  });

  it('is none at all when the page cannot say what is private, or the window has no picture', async () => {
    expect(await takeWindow(contents([], null))).toBeNull();
    expect(await takeWindow(contents([], PAGE, 0))).toBeNull();
  });
});
