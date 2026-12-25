import { handsOff } from '../render/warm-up/hands-off';

/**
 * The code of dialogs and panels nobody has opened yet (LazyDialogs.tsx), read in this order, one at a time: before
 * each but the first it gives way to somebody at work in the window (render/warm-up/hands-off.ts), so reading it never holds
 * up a press. What cannot be read is asked for again when it is opened. `gone`: the window has let go of it.
 */
export async function readAhead31(
  chunks: readonly { load: () => Promise<unknown> }[],
  gone: () => boolean,
): Promise<void> {
  for (const [i, chunk] of chunks.entries()) {
    if (i > 0) await handsOff();
    if (gone()) return;
    await chunk.load().catch(() => undefined);
  }
}
