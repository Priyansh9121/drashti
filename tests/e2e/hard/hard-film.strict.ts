import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { longFilm } from '../../soak/long-film';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * One film without a stop in the hall, on the stream and in one recording (tests/soak/long-film.ts): the sound stays with
 * its picture, minute after minute, and the recording is whole. Started by hand only:
 *   A31_FILM_MINUTES=100   how long
 *   A31_FILM_OUT           where its samples and its report go; A31_SOAK_MEDIA, where the film is kept
 */
const minutes = Number(process.env['A31_FILM_MINUTES'] ?? 0);

test('a film of an hour and more: its sound stays with its picture in the hall, on the stream and in the recording', async () => {
  test.skip(minutes <= 0, 'started by hand: A31_FILM_MINUTES=100');
  test.setTimeout((minutes * 1.3 + 30) * 60_000);
  const ffmpeg = testFfmpeg();
  expect(ffmpeg, 'the bundled FFmpeg (node scripts/fetch-ffmpeg.mjs)').not.toBeNull();
  const { red, text } = await longFilm({
    minutes,
    out: process.env['A31_FILM_OUT'] ?? join(process.cwd(), 'test-results', 'a31-film'),
    media: process.env['A31_SOAK_MEDIA'] ?? join(process.cwd(), 'test-results', 'a31-soak-media'),
    ffmpeg: ffmpeg ?? '',
  });
  console.log(text);
  expect(red, 'what went wrong, or would in a film of three hours').toEqual([]);
});
