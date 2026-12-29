/**
 * How long a GPU layer keeps its context after it has left the page. Let go at once, the context was lost while the
 * screen's compositor still held the layer's last frame, and the next frame on screen was white where the layer had
 * been (sc-orn12's flash sweep: Bold Depth shutters and Nested frame passage over the whole slide, on the hall and the
 * stream; two Max templates over the whole hall). By then several frames without the layer are on screen.
 */
export const GPU_RELEASE_AFTER_MS = 250;

/**
 * Every GPU layer's end (a transition's rework, a Max template's volumes, a lower-third motion's volumes): its element
 * leaves the page now (`element`, or none where React removes it), and `release`, which lets its GPU context go (the
 * backends force it lost), runs once frames without it are on screen. Anything else the layer shows or hides must be
 * put back before this, at once.
 */
export function leaveThenRelease(element: { remove(): void } | null, release: () => void): void {
  element?.remove();
  // eslint-disable-next-line no-restricted-syntax -- decides no frame: the layer has already left; only when its GPU context is let go
  setTimeout(release, GPU_RELEASE_AFTER_MS);
}

/**
 * For a video or a canvas that the page draws (a `ref`): once it has left, its file and decoder, or its picture, are let
 * go. Only taken off, it keeps them until the page is next cleared up, and a hall's page, which makes next to nothing,
 * is not for many minutes: one more was held after every Next, lower third and timer (alpha.33). One that is on the page
 * again by then keeps all of its own.
 */
export function letGoWhenGone(el: HTMLVideoElement | HTMLCanvasElement | null): (() => void) | undefined {
  if (!el) return undefined;
  return () => {
    leaveThenRelease(null, () => {
      if (el.isConnected) return;
      if ('getContext' in el) el.width = el.height = 0;
      else {
        el.pause();
        el.removeAttribute('src');
        el.load();
      }
    });
  };
}

/**
 * A canvas's size, set only where it differs. Every canvas has its size before its graphics context: a size set after
 * it, even the one it has, makes the page wait for the graphics chip (10 to 27 ms, and more on a busy one).
 */
export function sizeCanvas(canvas: { width: number; height: number }, width: number, height: number): void {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}
