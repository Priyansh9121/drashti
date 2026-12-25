import { nativeImage, type WebContents } from 'electron';
import type { CapturedPicture } from '../../shared/pdf/pdf-copy';
import { capturedPixelOrder } from '../library/qr/pixel-order';
import {
  blankPrivateParts,
  blankPrivatePartsInBlocks,
  PRIVATE_PARTS_SCRIPT,
  takePrivately,
} from './private-parts';

/*
 * Help › Report a Problem…'s picture of the window it is opened over (the operator's, or a node's), in two steps, so
 * that the dialog need not wait for the slow one (alpha.31): taken before the dialog draws, so it is never in it, with
 * what the page marks private (the chat's words and names, alpha.23) blanked; then its small copy, once the dialog is there.
 */

/** The window's pixels, blanked, and a small copy to show beside the tick. */
interface HeldPicture {
  picture: CapturedPicture;
  thumb: string;
}

/** A window taken: its size, and the picture itself, made once, when first asked for (null: it could not be). */
export interface TakenPicture {
  width: number;
  height: number;
  made(): HeldPicture | null;
}

/** The window as it is now, or null when it cannot be taken or its page cannot say what is private. */
export async function takeWindow(contents: WebContents): Promise<TakenPicture | null> {
  try {
    const held = await takePrivately(
      () => contents.executeJavaScript(PRIVATE_PARTS_SCRIPT, true) as Promise<unknown>,
      () => contents.capturePage(),
    );
    if (!held || held.taken.isEmpty()) return null;
    // Out of `held`, which the small copy's making below would keep: the picture as taken goes as this ends.
    const { taken: image, parts } = held;
    // A Retina window's picture is at twice its size in points: its pixels at the scale they were taken.
    for (const scaleFactor of [...image.getScaleFactors(), 1]) {
      const { width, height } = image.getSize(scaleFactor);
      const pixels = image.toBitmap({ scaleFactor });
      if (width <= 0 || height <= 0 || pixels.length !== width * height * 4) continue;
      // Blanked here, at once: nothing kept from now on shows a private part. Only the small copy waits to be asked for.
      const picture = blankPrivateParts(
        {
          width,
          height,
          pixels: new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.length),
          order: capturedPixelOrder(),
        },
        parts,
      );
      let ready: HeldPicture | null | undefined;
      return {
        width,
        height,
        made: () => {
          if (ready === undefined)
            try {
              ready = { picture, thumb: smallCopy(picture, scaleFactor, parts) };
            } catch {
              ready = null;
            }
          return ready;
        },
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * The small copy, from the blanked pixels, never from the picture as taken. Its private boxes are blanked again in its
 * own pixels, out to whole JPEG blocks, so each comes back exactly grey (private-parts.ts JPEG_BLOCK; rc1 run
 * 48043492249, wifi-qr.spec.ts:361). Encoded from those pixels alone.
 */
function smallCopy(
  picture: CapturedPicture,
  scaleFactor: number,
  parts: Parameters<typeof blankPrivatePartsInBlocks>[1],
): string {
  const { width, height, order } = picture;
  const blanked = nativeImage.createFromBitmap(Buffer.from(picture.pixels), { width, height, scaleFactor });
  const resized = blanked.resize({ width: 320, quality: 'good' });
  let small = resized;
  for (const smallScale of [...resized.getScaleFactors(), 1]) {
    const size = resized.getSize(smallScale);
    const bitmap = resized.toBitmap({ scaleFactor: smallScale });
    if (size.width > 0 && size.height > 0 && bitmap.length === size.width * size.height * 4) {
      const pixels = new Uint8Array(bitmap.buffer, bitmap.byteOffset, bitmap.length);
      const again = blankPrivatePartsInBlocks({ ...size, pixels, order }, parts);
      small = nativeImage.createFromBitmap(Buffer.from(again.pixels), { ...size, scaleFactor: smallScale });
      break;
    }
  }
  return `data:image/jpeg;base64,${small.toJPEG(70).toString('base64')}`;
}
