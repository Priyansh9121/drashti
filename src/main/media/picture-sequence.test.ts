import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readInfo } from '../convert/read-info';
import { ffmpegHere, testFfmpeg } from '../testing/ffmpeg-here';
import { ownNameInput } from './ffmpeg-input';

/*
 * A picture whose own name is a numbered sequence's (n-review-s60-hardening.md N3, the lead's N09, alpha.27).
 * FFmpeg's image2 reader takes a name such as `Scan%03d.tif` by the name alone and reads Scan000.tif, Scan001.tif…
 * in the same folder in its place (or, for `100%%/Scan%03d.png`, a file in the folder `100%`). A library copy is
 * named by its hash (media-store.ts storedPath), so this is about the one FFmpeg read of a file under the name its
 * owner gave it: import's reading of the chosen picture, before it is copied (media-store.ts judgePicture, from the
 * import window, the drop folder and the import worker), which a deck's own media parts share. A name is a
 * sequence's to FFmpeg when it has exactly one %d (%3d, %03d…) and every other % in the whole path is doubled; image2
 * takes such a name by itself only for some picture extensions (.png .jpg .tif…; every extension is in
 * ffmpeg-input.test.ts). The picture itself is read, never a file numbered by its name, and every picture named with
 * % still reads (no name is refused for its %).
 */

const ffmpeg = testFfmpeg({ linux: true });

/** FFmpeg's own test picture, made here. */
function make(args: string[]): void {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
  if (r.status !== 0) throw new Error(`${args.join(' ')}: ${r.stderr.toString()}`);
}

/**
 * Names a picture may have, each with the files FFmpeg would read in its place if it took the name as a sequence's
 * (relative to the picture's own folder). The picture is 32x32; those files are 64x36.
 */
const NAMES: { name: string; beside: string[] }[] = [
  // A sequence's name to FFmpeg, by an extension image2 takes by name.
  { name: 'Scan%03d.tif', beside: ['Scan000.tif', 'Scan001.tif'] },
  { name: 'Scan%03d.png', beside: ['Scan000.png'] },
  { name: 'Scan%d.png', beside: ['Scan0.png', 'Scan1.png'] },
  { name: 'Scan%3d.png', beside: ['Scan000.png'] },
  { name: 'Scan %5d.png', beside: ['Scan 00000.png'] },
  { name: 'Photo %d.JPG', beside: ['Photo 0.JPG'] },
  { name: '100%%/Scan%03d.png', beside: ['../100%/Scan000.png'] },
  { name: 'Lone%07d.png', beside: [] },
  // Not a sequence's name to FFmpeg, or not by image2: read as they are.
  { name: '50%.png', beside: [] },
  { name: 'a%%b.png', beside: ['a%b.png'] },
  { name: 'Two %d %d.png', beside: ['Two 0 0.png'] },
  { name: 'Odd %-1d.png', beside: [] },
  { name: '50% off/Scan%03d.png', beside: ['Scan000.png'] },
  // No %d, but a { has image2 take the name by itself (review3 n09 N2): read whole, never as the name with its %% made
  // one % (the folder 100%) or cut at its lone % (the file 50).
  { name: '100%%/W{1}.png', beside: ['../100%/W{1}.png'] },
  { name: '50% off/W{1}.png', beside: ['../50'] },
  { name: 'What?.png', beside: ['WhatX.png'] },
  { name: 'Scan%03d.gif', beside: ['Scan000.gif'] },
];

describe.skipIf(!ffmpegHere(ffmpeg))('a picture named as a numbered sequence (the lead’s N09)', () => {
  let dir = '';
  const pictures: { name: string; file: string }[] = [];
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-picture-sequence-'));
    for (const ext of ['png', 'jpg', 'tif', 'gif']) {
      const picture = ['-frames:v', '1', '-update', '1'];
      make(['-f', 'lavfi', '-i', 'color=c=red:s=32x32', ...picture, join(dir, `own.${ext}`)]);
      make(['-f', 'lavfi', '-i', 'color=c=blue:s=64x36', ...picture, join(dir, `other.${ext}`)]);
    }
    NAMES.forEach(({ name, beside }, i) => {
      // Each name in a folder of its own, its picture and the files beside it copied in (FFmpeg would expand a name).
      const file = join(dir, `case${String(i)}`, name);
      const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
      mkdirSync(dirname(file), { recursive: true });
      copyFileSync(join(dir, `own.${ext}`), file);
      for (const other of beside) {
        const at = join(dirname(file), other);
        mkdirSync(dirname(at), { recursive: true });
        copyFileSync(join(dir, `other.${ext}`), at);
      }
      pictures.push({ name, file });
    });
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('is read as itself, never as the files its name numbers, and never turned down for its %', async () => {
    const read: string[] = [];
    for (const { name, file } of pictures) {
      const info = await readInfo(ffmpeg, file);
      read.push(`${name}: ${String(info.video?.width)}x${String(info.video?.height)}`);
    }
    expect(read).toEqual(pictures.map(({ name }) => `${name}: 32x32`));
  }, 60_000);

  it('is read as itself with more than 1 KB before its %d, as the bundled FFmpeg takes such a name whole', async () => {
    // FFmpeg once tested a name in a 1024-byte buffer, the %d made 1 to 19 digits (review3 n09 N1). The bundled 9.0.2
    // takes a name of any length as a sequence's, so ownNameInput keeps no byte budget: one that gave the option up past
    // byte 1023 would leave FFmpeg reading the files this name numbers. 1010 bytes before the %019d (1010 + 19 > 1023),
    // and 1019 in all, under a Mac's 1024 for a path; folders of at most 200 bytes, under every system's 255. From the
    // folder's real path: a Mac counts a path's 1024 as it reads it, with /var made /private/var.
    let at = join(realpathSync(dir), 'long');
    // What is left for the file's name before its %d, after `at` and a separator.
    let left = 1010 - Buffer.byteLength(at) - 1;
    while (left > 200) {
      const folder = Math.min(200, left - 101);
      at = join(at, 'L'.repeat(folder));
      left -= folder + 1;
    }
    const file = join(at, `${'P'.repeat(left)}%019d.png`);
    expect(Buffer.byteLength(file.slice(0, file.indexOf('%019d'))), 'the bytes before its %019d').toBe(1010);
    mkdirSync(at, { recursive: true });
    copyFileSync(join(dir, 'own.png'), file);
    const info = await readInfo(ffmpeg, file);
    expect(`${String(info.video?.width)}x${String(info.video?.height)}`).toBe('32x32');
    expect(ownNameInput(file)).toEqual(['-pattern_type', 'none']);
  });
});
