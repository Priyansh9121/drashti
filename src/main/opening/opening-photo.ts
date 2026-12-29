import { statSync } from 'node:fs';
import { join } from 'node:path';
import {
  OPENING_FILM_PARTS,
  OPENING_FILMS,
  type OpeningFilm,
  type OpeningFilmPart,
} from '../../shared/wallpapers/opening';

/*
 * The files of the owner's openings (openings.ts), in the folder `openings` of the data folder, by these names alone: the
 * photo that stands when nothing else is chosen, and the films. Drashti neither ships nor makes any of them. Served to the
 * operator window alone (media/media-protocol.ts); the photo's file missing, no photo stands, and the log says so.
 */

/** The photo's file. */
export const OPENING_PHOTO_FILE = 'default.jpg';
/** Where a file is, and the folder it must be inside. */
export interface OpeningPhotoPlace {
  dir: string;
  file: string;
}
export const openingPhotoPlace = (dir: string): OpeningPhotoPlace => ({
  dir,
  file: join(dir, OPENING_PHOTO_FILE),
});

/** The most bytes of a film's part. */
export const OPENING_FILM_MAX_BYTES = 3 * 1024 * 1024;
const FILM_FILES: Record<OpeningFilmPart, string> = { film: '.webm', dark: '-dark.webp', lit: '-lit.webp' };

export const openingFilmPlace = (
  dir: string,
  film: OpeningFilm,
  part: OpeningFilmPart,
): OpeningPhotoPlace => ({ dir, file: join(dir, `${film}${FILM_FILES[part]}`) });

const sizeOf = ({ file }: OpeningPhotoPlace): number => {
  const at = statSync(file, { throwIfNoEntry: false });
  return at?.isFile() ? at.size : 0;
};

/** The films whose parts are all there. */
export const openingFilmsIn = (dir: string): OpeningFilm[] =>
  OPENING_FILMS.filter((film) =>
    OPENING_FILM_PARTS.every((part) => {
      const size = sizeOf(openingFilmPlace(dir, film, part));
      return size > 0 && size <= OPENING_FILM_MAX_BYTES;
    }),
  );

/** Whether the photo is there (a file, not a folder). */
export const openingPhotoThere = (place: OpeningPhotoPlace): boolean => sizeOf(place) > 0;
