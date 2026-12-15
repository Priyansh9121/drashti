/**
 * How long a GPU layer keeps its context after it has left the page. Let go at once, the context was lost while the
 * screen's compositor still held the layer's last frame, and the next frame on screen was white where the layer had
 * been (sc-orn12's flash sweep: Bold Depth shutters and Nested frame passage over the whole slide, on the hall and the
 * stream; two Max templates over the whole hall). By then several frames without the layer are on screen.
 */
export const GPU_RELEASE_AFTER_MS = 250;

/** Lets a GPU layer's context go once frames without the layer are on screen. Call it once the layer has left. */
export function releaseAfterLeaving(release: () => void): void {
  // eslint-disable-next-line no-restricted-syntax -- decides no frame: the layer has already left; only when its GPU context is let go
  setTimeout(release, GPU_RELEASE_AFTER_MS);
}
