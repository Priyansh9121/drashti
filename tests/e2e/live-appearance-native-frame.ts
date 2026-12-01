import { expect, type ElectronApplication, type Page } from '@playwright/test';
import type { BrowserWindow } from 'electron';

/** A test-only native frame stamp, outside interactive and output elements. */
function prepareFrameMarker() {
  let marker = document.querySelector<HTMLElement>('[data-live-appearance-frame-marker]');
  if (!marker) {
    marker = document.createElement('div');
    marker.setAttribute('data-live-appearance-frame-marker', '');
    marker.setAttribute('aria-hidden', 'true');
    marker.inert = true;
    Object.assign(marker.style, {
      position: 'fixed',
      left: '32px',
      top: '32px',
      width: '12px',
      height: '12px',
      zIndex: '2147483647',
      pointerEvents: 'none',
      contain: 'strict',
      willChange: 'transform',
    });
    for (let index = 0; index < 16; index++) {
      const pixel = document.createElement('span');
      Object.assign(pixel.style, {
        position: 'absolute',
        left: `${String((index % 4) * 3)}px`,
        top: `${String(Math.floor(index / 4) * 3)}px`,
        width: '3px',
        height: '3px',
      });
      marker.append(pixel);
    }
    document.body.append(marker);
  }
  const stamp = Number(marker.dataset['stamp'] ?? '0') + 1;
  if (!Number.isInteger(stamp) || stamp > 255) throw new Error('Native frame stamp exhausted or invalid');
  marker.dataset['stamp'] = String(stamp);
  Array.from(marker.children).forEach((pixel, index) => {
    const bit = ((stamp >> (index % 8)) & 1) === 1;
    const white = index < 8 ? bit : !bit;
    (pixel as HTMLElement).style.backgroundColor = white ? '#fff' : '#000';
  });
  return {
    stamp,
    width: innerWidth,
    height: innerHeight,
    points: Array.from(
      { length: 16 },
      (_, index) => [33.5 + (index % 4) * 3, 33.5 + Math.floor(index / 4) * 3] as const,
    ),
  };
}

export function liveFrameMatches(pixels: readonly (readonly number[])[], stamp: number): boolean {
  return (
    Number.isInteger(stamp) &&
    stamp >= 0 &&
    stamp <= 255 &&
    pixels.length === 16 &&
    pixels.every((pixel, index) => {
      const bit = ((stamp >> (index % 8)) & 1) === 1;
      const white = index < 8 ? bit : !bit;
      return (
        pixel.length === 4 &&
        pixel.every(Number.isFinite) &&
        (pixel[3] ?? 0) >= 240 &&
        pixel.slice(0, 3).every((channel) => (white ? channel >= 240 : channel <= 15))
      );
    })
  );
}

/** Completed readback is insufficient: require pixels from the marker toggled after this caller's commit. */
export async function currentLiveFrame(app: ElectronApplication, page: Page) {
  const marker = await page.evaluate(prepareFrameMarker);
  const window = await app.browserWindow(page);
  let pixels: number[][] = [];
  let captures = 0;
  try {
    await expect
      .poll(
        async () => {
          pixels = await window.evaluate(async (win: BrowserWindow, sample) => {
            const frame = await win.webContents.capturePage(undefined, { stayHidden: true });
            if (frame.isEmpty()) throw new Error('The native compositor returned no operator frame');
            const size = frame.getSize();
            const bitmap = frame.toBitmap();
            return sample.points.map(([x, y]) => {
              const px = Math.min(size.width - 1, Math.floor((x / sample.width) * size.width));
              const py = Math.min(size.height - 1, Math.floor((y / sample.height) * size.height));
              const start = (py * size.width + px) * 4;
              return Array.from({ length: 4 }, (_, channel) => bitmap[start + channel] ?? -1);
            });
          }, marker);
          captures += 1;
          return liveFrameMatches(pixels, marker.stamp);
        },
        { message: 'a current native operator frame, not an earlier completed readback' },
      )
      .toBe(true);
    return { stamp: marker.stamp, pixels, captures };
  } catch (error) {
    console.log('DEPTH_NATIVE frame-not-current', { marker, pixels, captures });
    throw error;
  } finally {
    await window.dispose();
  }
}
