import { shapeRatio, type PixelSize } from '../slides/picture-look';
import type { VideoEditFrame, VideoEditRecipe } from './video-edit';

/*
 * Edit Video…'s picture, reckoned in one place (alpha.31). FFmpeg makes the file the hall plays from these numbers
 * (src/main/convert/edit/edit-plan.ts), and the window draws the picture beside its controls with the same ones
 * (src/renderer/src/library/videos/EditedPicture.tsx), so what a hand moves there is what the hall shows. The turn, the
 * flips and the crop are a picture's (shared/slides/picture-look.ts).
 */

/** The blurred fill: how far it is blurred, in pixels of the file made, and how light it is left. */
export const VIDEO_FILL = { blur: 20, light: 0.55 } as const;

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** The size of the file made in a fixed frame, its long side the video's own; null in the video's own shape. */
export function videoFrameSize(frame: VideoEditFrame | undefined, video: PixelSize): PixelSize | null {
  const ratio = shapeRatio(frame);
  if (ratio === null) return null;
  const long = Math.min(4096, Math.max(video.width, video.height));
  return {
    width: even(ratio >= 1 ? long : long * ratio),
    height: even(ratio >= 1 ? long / ratio : long),
  };
}

/** Brightness multiplies a colour; contrast then moves it from (or to) the middle grey; what leaves 0 to 1 is cut. */
export const videoTone = (picture: Pick<VideoEditRecipe['picture'], 'brightness' | 'contrast'>) => ({
  light: 1 + picture.brightness,
  contrast: 1 + picture.contrast,
});

/** Colour, after the tone: what of the red, green and blue makes each of the three (a row each). */
export function videoColour(colour: number): [number, number, number][] {
  const s = 1 + colour;
  const mix = (of: number) =>
    [0.2126, 0.7152, 0.0722].map((share, at) => share * (1 - s) + (at === of ? s : 0)) as [
      number,
      number,
      number,
    ];
  return [mix(0), mix(1), mix(2)];
}
