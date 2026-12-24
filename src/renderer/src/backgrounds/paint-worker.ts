import { paint } from './paint';
import type { PaintAnswer, PaintOrder } from './painter';
import { sourceOf } from './pictures';
import { restWith } from './rest';

/* Paints a background off the window's own thread (painter.ts asks, one at a time): to be shown, or as a JPEG to keep. */

/** At work about this long (ms, less than a frame of the hall's), then at rest. */
const WORK_MS = 10;
const REST_MS = 3;
/** Where a rest lasts longer than asked (Windows wakes 64 times a second), the work after it does too, up to this. */
const LONGEST_MS = 40;
/** What the thread sleeps on: WebAssembly's memory, as a page is given no SharedArrayBuffer by name. */
const cell = new Int32Array(new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true }).buffer);
let since = 0;
let turn = WORK_MS;
restWith(() => {
  const now = performance.now();
  if (now - since < turn) return;
  Atomics.wait(cell, 0, 0, REST_MS);
  since = performance.now();
  turn = Math.min(LONGEST_MS, Math.max(WORK_MS, (since - now) * 3));
});

const answer = (message: PaintAnswer, hand: Transferable[] = []): void => {
  self.postMessage(message, { transfer: hand });
};

async function painted({ ask, from, keep }: PaintOrder): Promise<void> {
  const { width, height } = ask;
  const pixels = paint(
    { ...ask, source: from ? sourceOf(from.data, from.width, from.height) : undefined },
    // Shown while a picture of the hall's size is painted; a tile is there before a bar would be.
    keep
      ? (part) => {
          answer({ part });
        }
      : undefined,
  );
  const picture = new ImageData(pixels, width, height);
  if (!keep) {
    const bitmap = await createImageBitmap(picture);
    answer({ bitmap }, [bitmap]);
    return;
  }
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d')?.putImageData(picture, 0, 0);
  const jpeg = await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer();
  answer({ jpeg }, [jpeg]);
}

self.onmessage = ({ data }: MessageEvent<PaintOrder>) => {
  painted(data).catch((why: unknown) => {
    answer({ why: String(why) });
  });
};
