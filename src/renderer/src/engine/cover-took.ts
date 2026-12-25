import type { EngineState } from '../../../shared/engine/state';

/** The states of a show whose cover, as it was pressed on, took a video or a camera off the screens. */
const took = new WeakSet<EngineState>();

/**
 * Follow a change of the show (engine-store.ts, each one it applies). Black-out or the Wallpaper pressed over a video or
 * a camera takes it off the screens (main/engine/show/one-at-a-time.ts), so nothing at all is up, in the middle of the sabha:
 * only the change itself says so. It stays so until the cover comes off.
 */
export function noteCover31(before: EngineState | null, now: EngineState | null): void {
  if (!before || !now || !(now.blackout || now.wallpaper)) return;
  const pressed = (now.blackout && !before.blackout) || (now.wallpaper && !before.wallpaper);
  const { background } = before.layers;
  const playing =
    background?.kind === 'input' || (background?.kind === 'media' && background.media === 'video');
  if (took.has(before) || (pressed && playing && now.layers.background === null)) took.add(now);
}

/** Whether a cover stands that took a video or a camera off as it was pressed on. */
export const coverTook31 = (state: EngineState): boolean => took.has(state);
