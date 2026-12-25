import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { convertToPdf, ownReadingOnly } from './deck-converters';

/*
 * alpha.28 (the owner: "Never open them"): a Mac never asks Keynote or PowerPoint to save a deck as PDF, so their
 * real-app check here (Session 16, run by hand with DRASHTI_TEST_CONVERTERS=1 on a Mac with both apps) went with the
 * Mac's route. PowerPoint on Windows is read and tried with stand-ins in deck/windows.test.ts and
 * deck/powerpoint/windows-stills.test.ts.
 */

/*
 * Another app's reason, in a few words, goes in a sentence that names the app already: "PowerPoint could not save it
 * as PDF (it stopped answering), so Keynote did." It never names the app again, nor says to do it by hand once the
 * other app has (C17's review, L3). A Mac's reasons come from AppleScript, which only a Mac with the apps runs: they
 * are read here from the code.
 */
describe('another app’s reasons', () => {
  it('say why in a few words, after the app’s name', async () => {
    const r = await convertToPdf('powerpoint', 'Placeholder deck.pptx', tmpdir(), { platform: 'linux' });
    expect(r).toMatchObject({ ok: false, reason: 'it is not on this computer' });
  });

  it('never name the app, nor say what to do by hand', () => {
    const reasons = ['deck-converters.ts', join('..', 'deck', 'keynote', 'bake.ts')].flatMap((file) =>
      [
        ...readFileSync(join(__dirname, file), 'utf8').matchAll(
          /\b(?:reason:|fail\()\s*(['`])((?:(?!\1)[^\\]|\\.)*)\1/gu,
        ),
      ].map((m) => ({ file, reason: m[2] ?? '' })),
    );
    // Exactly these (alpha.28: a Mac's were removed with its app routes): Windows' PowerPoint's and the movie's.
    expect(reasons.map(({ file, reason }) => `${file}: ${reason}`)).toEqual([
      'deck-converters.ts: cancelled',
      'deck-converters.ts: it is not on this computer',
      'deck-converters.ts: it stopped answering',
      'deck-converters.ts: it stopped with an error',
      'deck-converters.ts: it stopped answering',
      'deck-converters.ts: it made no progress on the movie for a minute',
      `${join('..', 'deck', 'keynote', 'bake.ts')}: it did not save the slides as PDF`,
      `${join('..', 'deck', 'keynote', 'bake.ts')}: cancelled`,
      `${join('..', 'deck', 'keynote', 'bake.ts')}: an error stopped it`,
    ]);
    expect(
      reasons.filter(({ reason }) => /PowerPoint|Keynote|\$\{name\}|appName|by hand/u.test(reason)),
    ).toEqual([]);
  });
});

describe('which decks never open PowerPoint or Keynote at import (alpha.28)', () => {
  it('is a .pptx on a Mac: Drashti draws and plays it itself', () => {
    expect(ownReadingOnly('pptx', 'darwin')).toBe(true);
  });
  it('is a .ppt or a Keynote file on a Mac too (by Quick Look), and nothing on Windows', () => {
    expect(ownReadingOnly('pptx', 'win32')).toBe(false);
    // A .ppt and a .key by Quick Look (alpha.28: quicklook-pipeline.test.ts).
    expect(ownReadingOnly('ppt', 'darwin')).toBe(true);
    expect(ownReadingOnly('key', 'darwin')).toBe(true);
    expect(ownReadingOnly('ppt', 'win32')).toBe(false);
    expect(ownReadingOnly('pdf', 'darwin')).toBe(false);
  });
});
