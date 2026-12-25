import type { IpcMainInvokeEvent, WebContents } from 'electron';
import { z } from 'zod';
import { IPC } from '../../../shared/bridge/ipc';
import {
  BACKGROUND_KINDS,
  COLOUR_KINDS,
  madeBackgroundName,
} from '../../../shared/wallpapers/made-backgrounds';
import type { SlidePictureResult } from '../../../shared/slides/slide-picture';
import { handle } from '../../ipc/handle';
import type { KeptPicture } from './library-pictures';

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
 * imported picture is. The window hands over its bytes and says which one it is; it names no file and no path. Null
 * for the picture: the page's own, still on its way there, is not wanted any more (Cancel).
 *
 * `allowed`: the operator window, for a wallpaper (no presentation), or the slide editor's, for the slides it may edit.
 */
export function registerMadeBackgrounds(deps: {
  allowed: (event: IpcMainInvokeEvent, presentationId: string | null) => boolean;
  /** Imports it from a temporary file, as a QR code's picture; `signal` lets go of it. */
  keep: (jpeg: Uint8Array, fileName: string, signal: AbortSignal) => Promise<KeptPicture>;
}): void {
  /** What each page is having kept. */
  const keeping = new Map<WebContents, AbortController>();
  handle(IPC.library.keepBackground, async (e, raw, forSlides): Promise<SlidePictureResult> => {
    const place = forSlides === null || typeof forSlides === 'string' ? forSlides : undefined;
    const allowed = () => place !== undefined && deps.allowed(e, place);
    const refused = { ok: false as const, message: 'This window cannot keep a background now.' };
    if (raw === null) {
      keeping.get(e.sender)?.abort();
      return { ok: true, mediaId: null };
    }
    if (!allowed()) return refused;
    const made = madeSchema.safeParse(raw);
    if (!made.success) return { ok: false, message: 'That background could not be kept: make it again.' };
    const { kind, colours, jpeg } = made.data;
    const page = e.sender;
    const wish = new AbortController();
    // Its window closed is a Cancel too: the page has no time to say so.
    const gone = () => {
      wish.abort();
    };
    keeping.set(page, wish);
    page.once('destroyed', gone);
    const kept = await deps.keep(jpeg, `${madeBackgroundName(kind, colours)}.jpg`, wish.signal);
    page.off('destroyed', gone);
    if (keeping.get(page) === wish) keeping.delete(page);
    return allowed() ? kept : refused;
  });
}
