import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readInfo } from '../convert/read-info';
import { ffmpegHere, testFfmpeg } from '../testing/ffmpeg-here';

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
  { name: 'What?.png', beside: ['WhatX.png'] },
  { name: 'Scan%03d.gif', beside: ['Scan000.gif'] },
];

describe.skipIf(!ffmpegHere(ffmpeg))('a picture whose own name is a numbered sequence’s (the lead’s N09)', () => {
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

  it('is read as itself at import, never as the files its name numbers, and is never turned down for its %', async () => {
    const read: string[] = [];
    for (const { name, file } of pictures) {
      const info = await readInfo(ffmpeg, file);
      read.push(`${name}: ${String(info.video?.width)}x${String(info.video?.height)}`);
    }
    expect(read).toEqual(pictures.map(({ name }) => `${name}: 32x32`));
  }, 60_000);
});
