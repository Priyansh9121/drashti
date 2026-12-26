import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { OpeningFilm, OpeningFilmPart } from '../../shared/wallpapers/opening';

/*
 * Drashti's default opening photo (the owner's decision of 5 Nov 2026, for this one photo only): a photograph of
 * Swamishri, by BAPS (LICENSES/opening/README.md), what the opening shows when nothing is chosen (shared/wallpapers/opening.ts).
 * Beside an installed Drashti in its resources' opening/ (electron-builder.yml's extraResources, the Mac's and Windows'
 * alike), and in resources/opening/ in the repository; served to the operator window alone, as
 * drashti-media://opening-default/photo (media/media-protocol.ts). Its file missing, the lamp plays instead, as before,
 * and the log says so.
 *
 * No test ever shows it: a test's Drashti shows the test's own generated picture (DRASHTI_TEST_OPENING_PHOTO, which
 * tests/global-setup.ts gives every Drashti a test starts, and a packaged Drashti never reads), and with none given,
 * none at all. Given empty, that switch is off: Drashti's own photo, found as Drashti finds it (a one-off check that it
 * is found, never a test that is kept).
 */

/** The photo's file, in its folder. */
export const OPENING_PHOTO_FILE = 'default.jpg';
/**
 * The default photo's push-in clip (alpha.28, the owner's pick of 10 Dec 2026): two seconds made from the photo in
 * Blender (a 2.5D push-in, its first frame the photo exactly), beside it in the same folder. A test's own picture has
 * none unless the test puts one beside it. Its file missing, the photo zooms as before.
 */
export const OPENING_MOTION_FILE = 'default-motion.webm';
/** The clip's most bytes, as shipped. */
export const OPENING_MOTION_MAX_BYTES = 1024 * 1024;

/** Where the photo is: its file, and the folder it must be inside. */
export interface OpeningPhotoPlace {
  dir: string;
  file: string;
}

export function openingPhotoPlace(p: {
  packaged: boolean;
  resourcesPath: string;
  appPath: string;
  /** DRASHTI_TEST_OPENING_PHOTO as this Drashti reads it (never when packaged). */
  test: string | undefined;
  /** A test runs (any DRASHTI_TEST_* switch is honoured). */
  testing: boolean;
}): OpeningPhotoPlace | null {
  if (p.test) return { dir: dirname(p.test), file: p.test };
  if (p.testing && p.test === undefined) return null;
  const dir = p.packaged ? join(p.resourcesPath, 'opening') : join(p.appPath, 'resources', 'opening');
  return { dir, file: join(dir, OPENING_PHOTO_FILE) };
}

/** Where the push-in clip is: beside the photo, or nowhere when there is no photo. */
export function openingMotionPlace(place: OpeningPhotoPlace | null): OpeningPhotoPlace | null {
  return place ? { dir: place.dir, file: join(place.dir, OPENING_MOTION_FILE) } : null;
}

/** The most bytes of a film, as shipped. */
export const OPENING_FILM_MAX_BYTES = 3 * 1024 * 1024;
const FILM_FILES: Record<OpeningFilmPart, string> = { film: '.webm', dark: '-dark.webp', lit: '-lit.webp' };

/** Where a film's part is: beside Drashti's own photo, in a test too, for there is nobody in it. */
export function openingFilmPlace(
  p: { packaged: boolean; resourcesPath: string; appPath: string },
  film: OpeningFilm,
  part: OpeningFilmPart,
): OpeningPhotoPlace {
  const dir = p.packaged ? join(p.resourcesPath, 'opening') : join(p.appPath, 'resources', 'opening');
  return { dir, file: join(dir, `${film}${FILM_FILES[part]}`) };
}

/** Whether the photo (or its clip) is there (a file, not a folder). */
export function openingPhotoThere(place: OpeningPhotoPlace | null): boolean {
  if (!place) return false;
  try {
    return statSync(place.file).isFile();
  } catch {
    return false;
  }
}
