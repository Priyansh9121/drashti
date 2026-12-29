import type { Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as helpers from '../helpers/helpers';
import { drawPicture, plain } from '../helpers/shows/placeholder-slides';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * Drashti as on the owner's own computer: the folder `openings` in its data folder (main/opening/opening-folder.ts), with
 * the tests' placeholder in the photo's place (opening-photo.ts). No other test's Drashti has any opening.
 */

/** That folder in this data folder (a new one if none is given); the data folder. */
export function withOpenings(userData = mkdtempSync(join(tmpdir(), 'drashti-e2e-'))): string {
  const dir = join(userData, 'openings');
  mkdirSync(dir, { recursive: true });
  copyFileSync(process.env['DRASHTI_E2E_OPENING_PHOTO'] ?? '', join(dir, 'default.jpg'));
  return userData;
}

type Launch = Parameters<typeof helpers.launchApp>;
export const launchApp = (env?: Launch[0], userData?: string, access?: Launch[2]) =>
  helpers.launchApp(env, withOpenings(userData), access);
export const relaunchApp = (userData: string, env?: Launch[0], access?: Launch[2]) =>
  helpers.relaunchApp(withOpenings(userData), env, access);

/** Made-up films as the owner's lie in the data folder: a plain moving picture and two plain stills under a film's names. */
export async function putFilm(
  win: Page,
  userData: string,
  name: string,
  { film }: { film?: Uint8Array } = {},
): Promise<void> {
  const dir = join(userData, 'openings');
  mkdirSync(dir, { recursive: true });
  const at = (ending: string) => join(dir, `${name}${ending}`);
  if (film) writeFileSync(at('.webm'), film);
  else {
    const ffmpeg = testFfmpeg();
    if (!ffmpeg) throw new Error('The test film needs the bundled FFmpeg (node scripts/fetch-ffmpeg.mjs).');
    execFileSync(ffmpeg, [
      ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=4.5'],
      ...['-c:v', 'libvpx-vp9', '-b:v', '200k', '-an', at('.webm')],
    ]);
  }
  // Read by what is in them, never by their names: a PNG does.
  await drawPicture(win, at('-dark.webp'), plain('4,4,8'));
  await drawPicture(win, at('-lit.webp'), plain('160,110,60'));
}
