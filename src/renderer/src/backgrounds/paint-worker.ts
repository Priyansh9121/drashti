import { paint } from './paint';
import type { PaintAnswer, PaintOrder } from './painter';
import { sourceOf } from './pictures';

/* Paints a background off the window's own thread (painter.ts asks, one at a time): to be shown, or as a JPEG to keep. */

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
