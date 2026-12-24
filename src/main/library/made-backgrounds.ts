import type { IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { IPC } from '../../shared/ipc';
import { BACKGROUND_KINDS, COLOUR_KINDS, madeBackgroundName } from '../../shared/made-backgrounds';
import type { SlidePictureResult } from '../../shared/slide-picture';
import { handle } from '../ipc/handle';

/** One of the list, in colours of the list, and a JPEG by its first bytes, at most 40 MB: the import then reads it. */
const madeSchema = z
  .object({
    kind: z.enum(BACKGROUND_KINDS),
    colours: z.enum(COLOUR_KINDS),
    jpeg: z
      .instanceof(Uint8Array)
      .refine((b) => b.byteLength <= 40e6 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff),
  })
  .strict();

/**
 * Make a background (alpha.31): the picture a window painted (renderer/src/backgrounds/), kept in the library as any
 * imported picture is. The window hands over its bytes and says which one it is; it names no file and no path.
 *
 * `allowed`: the operator window, for a wallpaper (no presentation), or the slide editor's, for the slides it may edit.
 */
export function registerMadeBackgrounds(deps: {
  allowed: (event: IpcMainInvokeEvent, presentationId: string | null) => boolean;
  /** Imports it from a temporary file, as a QR code's picture: its media id, or null. */
  keep: (jpeg: Uint8Array, fileName: string) => Promise<string | null>;
}): void {
  handle(IPC.library.keepBackground, async (e, raw, forSlides): Promise<SlidePictureResult> => {
    const place = forSlides === null || typeof forSlides === 'string' ? forSlides : undefined;
    const allowed = () => place !== undefined && deps.allowed(e, place);
    const refused = { ok: false as const, message: 'This window cannot keep a background now.' };
    if (!allowed()) return refused;
    const made = madeSchema.safeParse(raw);
    if (!made.success) return { ok: false, message: 'That background could not be kept: make it again.' };
    const { kind, colours, jpeg } = made.data;
    const mediaId = await deps.keep(jpeg, `${madeBackgroundName(kind, colours)}.jpg`);
    if (!allowed()) return refused;
    return mediaId === null
      ? { ok: false, message: 'The background could not be kept in the library: try again.' }
      : { ok: true, mediaId };
  });
}
