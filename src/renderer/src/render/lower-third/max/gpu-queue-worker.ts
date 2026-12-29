/*
 * Reads a canvas of its own back from the graphics chip, and says when it has (render/lower-third/max/gpu-queue.ts): the read waits for
 * the GPU jobs queued before it, here, where no page is held by it.
 */
const pen = new OffscreenCanvas(320, 180).getContext('2d', { willReadFrequently: false });
const read = () => {
  if (pen) {
    pen.fillRect(0, 0, 320, 180);
    pen.getImageData(0, 0, 1, 1);
  }
  self.postMessage(null);
};
read();
// Asked again by one that keeps it (render/warm-up/chip-cost.ts).
self.onmessage = read;

export {};
