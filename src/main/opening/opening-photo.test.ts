import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  OPENING_FILM_MAX_BYTES,
  OPENING_PHOTO_FILE,
  openingFilmPlace,
  openingFilmsIn,
  openingPhotoPlace,
  openingPhotoThere,
} from './opening-photo';
import { openingsFolder, OPENINGS_DIR } from './opening-folder';
import { OPENING_FILM_PARTS, type OpeningFilm } from '../../shared/wallpapers/opening';

/*
 * The owner's openings (alpha.33): their folder in the data folder, the photo and the films in it by their own names; and
 * nothing of them in Drashti's package, the default photo in the repository neither. Generated files only.
 */

const app = process.cwd();
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-opening-photo-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe('the folder of the owner’s openings', () => {
  it('is the data folder’s own, where it is there; not a file of its name, and nothing is made', async () => {
    expect(await openingsFolder(dir)).toBeNull();
    expect(await openingsFolder(join(dir, 'no-such-data'))).toBeNull();
    expect(readdirSync(dir)).toEqual([]);
    writeFileSync(join(dir, OPENINGS_DIR), 'x');
    expect(await openingsFolder(dir)).toBeNull();
    rmSync(join(dir, OPENINGS_DIR));
    mkdirSync(join(dir, OPENINGS_DIR));
    expect(await openingsFolder(dir)).toBe(join(dir, OPENINGS_DIR));
  });
});

describe('the photo in it', () => {
  it('is default.jpg', () => {
    expect(openingPhotoPlace(dir)).toEqual({ dir, file: join(dir, OPENING_PHOTO_FILE) });
    expect(OPENING_PHOTO_FILE).toBe('default.jpg');
  });

  it('is there only when its file is', () => {
    const file = join(dir, 'placeholder.png');
    expect(openingPhotoThere({ dir, file })).toBe(false);
    writeFileSync(file, Uint8Array.from([0x89, 0x50, 0x4e, 0x47]));
    expect(openingPhotoThere({ dir, file })).toBe(true);
    const folder = join(dir, 'a-folder.png');
    mkdirSync(folder);
    expect(openingPhotoThere({ dir, file: folder })).toBe(false);
  });
});

describe('the owner’s films, in the data folder of the computer they were put on', () => {
  const put = (film: OpeningFilm, skip?: string, bytes = 8) => {
    for (const part of OPENING_FILM_PARTS)
      if (part !== skip) writeFileSync(openingFilmPlace(dir, film, part).file, new Uint8Array(bytes));
  };

  it('are none in an empty folder', () => {
    expect(openingFilmsIn(dir)).toEqual([]);
  });

  it('are those with all three files there, by their own names alone', () => {
    put('space');
    put('doors');
    put('hole', 'lit');
    for (const name of ['another.webm', 'another-dark.webp', 'another-lit.webp', 'default-motion.webm'])
      writeFileSync(join(dir, name), new Uint8Array(8));
    expect(openingFilmsIn(dir)).toEqual(['doors', 'space']);
    expect(openingFilmPlace(dir, 'doors', 'dark')).toEqual({ dir, file: join(dir, 'doors-dark.webp') });
  });

  it('are none with an empty or a too large file, or a folder in a file’s place', () => {
    put('doors', undefined, 0);
    put('hole', 'film');
    writeFileSync(join(dir, 'hole.webm'), new Uint8Array(OPENING_FILM_MAX_BYTES + 1));
    put('two', 'lit');
    mkdirSync(join(dir, 'two-lit.webp'));
    expect(openingFilmsIn(dir)).toEqual([]);
    writeFileSync(join(dir, 'hole.webm'), new Uint8Array(OPENING_FILM_MAX_BYTES));
    expect(openingFilmsIn(dir)).toEqual(['hole']);
  });
});

describe('the default opening photo in the repository', () => {
  it('is there still, alone, and nothing of an opening is packed (electron-builder.yml)', () => {
    expect(readdirSync(join(app, 'resources', 'opening'))).toEqual([OPENING_PHOTO_FILE]);
    expect(readFileSync(join(app, 'electron-builder.yml'), 'utf8')).not.toMatch(/opening/iu);
  });

  it('is credited to BAPS in LICENSES/opening, under no open licence, by the owner’s decision', () => {
    const credit = readFileSync(join(app, 'LICENSES', 'opening', 'README.md'), 'utf8');
    expect(credit).toContain('BAPS');
    expect(credit).toContain('Swamishri');
    expect(credit).toContain('5 November 2026');
    expect(credit).toMatch(/no open licence/u);
  });
});
