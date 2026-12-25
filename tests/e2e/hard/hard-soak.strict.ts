import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { longEvening } from '../../soak/long-evening';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * The longest sabha (alpha.31, hard testing; tests/soak/long-evening.ts): the evening of tests/soak/evening.ts, 800
 * slides, 60 songs, 40 videos, a lower third every minute, 40 animated timers run to zero, messages, a stage screen, the
 * stream live to this computer, a phone and a tablet, measured every half minute. Red when anything would reach its
 * limit within eight hours. Started by hand only:
 *   A31_SOAK=real       four hours in real time (240 minutes and the rests: about 4 h 20)
 *   A31_SOAK=pressed    the same evening in half an hour (about 45 minutes with the rests)
 *   A31_SOAK=rehearsal  its first forty minutes in five: every part of it once
 *   A31_SOAK_MINUTES, A31_SOAK_PACE   any other length and pace
 *   A31_SOAK_PLAIN=1    only what alpha.30 has too, to run beside it
 *   A31_SOAK_WHOLE=1    all 60 songs and 40 videos in the playlist, however short the run
 *   A31_SOAK_OUT        where the samples and the report go; A31_SOAK_MEDIA, where its media is kept
 */
const KINDS: Record<string, { minutes: number; pace: number }> = {
  real: { minutes: 240, pace: 1 },
  pressed: { minutes: 30, pace: 8 },
  rehearsal: { minutes: 5, pace: 8 },
};
const kind = process.env['A31_SOAK'] ?? '';

test('the longest sabha: nothing that grows in it reaches a limit in eight hours', async () => {
  const chosen = KINDS[kind];
  test.skip(!chosen, 'started by hand: A31_SOAK=real, pressed or rehearsal');
  if (!chosen) return;
  const minutes = Number(process.env['A31_SOAK_MINUTES'] ?? chosen.minutes);
  const pace = Number(process.env['A31_SOAK_PACE'] ?? chosen.pace);
  test.setTimeout((minutes * 1.6 + 45) * 60_000);
  const ffmpeg = testFfmpeg();
  expect(ffmpeg, 'the bundled FFmpeg (node scripts/fetch-ffmpeg.mjs)').not.toBeNull();
  const out = process.env['A31_SOAK_OUT'] ?? join(process.cwd(), 'test-results', `a31-soak-${kind}`);
  const verdict = await longEvening({
    minutes,
    pace,
    out,
    media: process.env['A31_SOAK_MEDIA'] ?? join(process.cwd(), 'test-results', 'a31-soak-media'),
    ffmpeg: ffmpeg ?? '',
  });
  console.log(verdict.text);
  console.log(`The report: ${join(out, 'report.md')}`);
  if (verdict.grows.length > 0) console.log(`Grows, under its limit: ${verdict.grows.join('; ')}`);
  expect(verdict.red, 'what went wrong, or would within eight hours').toEqual([]);
});
