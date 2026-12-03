import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/database';
import { ImportRepo } from '../db/imports';
import { PresentationRepo } from '../db/presentations';
import { MediaStore } from './media-store';
import { runImport } from './pipeline';
import { makeTestPptx, type TestPptxShow } from './testing/make-pptx';

/*
 * A PowerPoint deck's slide show as it was set up (alpha.27, the owner's "loop continuously until Esc"): imported, a
 * deck set to Loop continuously comes in looping, and a deck that uses its slides' timings ("Using timings, if
 * present", PowerPoint's default when the file says nothing) comes in with each slide's own "after N s" as its Moves
 * on by itself; a deck set not to use timings, or one with none, waits for Next. Drawn by Drashti itself (no picture
 * converter, no movie), as on a computer without PowerPoint and on CI.
 */

async function imported(show: TestPptxShow | undefined, advanceMs: number | undefined) {
  const root = mkdtempSync(join(tmpdir(), 'drashti-pptx-show-'));
  const mediaDir = join(root, 'Media');
  mkdirSync(mediaDir);
  const db = openDatabase(join(root, 'drashti.sqlite'));
  try {
    const deck = join(root, 'Placeholder lobby deck.pptx');
    const slide = (text: string, color: string) => ({
      text,
      color,
      ...(advanceMs === undefined ? {} : { advanceMs }),
    });
    writeFileSync(
      deck,
      makeTestPptx(
        [
          slide('Placeholder one', '1E3A8A'),
          slide('Placeholder two', '7F1D1D'),
          slide('Placeholder three', '14532D'),
        ],
        '16:9',
        show,
      ),
    );
    const written: string[] = [];
    const run = await runImport({
      db,
      media: new MediaStore(db, { dir: mediaDir, freeBytes: () => 1024 ** 4 }),
      runId: randomUUID(),
      paths: [deck],
      options: {},
      converters: false,
      baker: false,
      tempDir: root,
      onWrote: ({ presentationId }) => written.push(presentationId),
      drawPdf: () => Promise.reject(new Error('A deck Drashti draws itself is never drawn from a PDF.')),
    });
    const item = new ImportRepo(db).report(run.id)?.items[0];
    const doc = new PresentationRepo(db).get(written.at(-1) ?? '');
    return {
      outcome: item?.outcome,
      loop: doc?.loop,
      times: doc?.groups.flatMap((g) => g.slides).map((s) => s.autoAdvanceMs ?? null),
      said: (code: string) => item?.issues.filter((i) => i.code === code).map((i) => i.message) ?? [],
    };
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
}

describe('a PowerPoint deck’s slide show as it was set up (alpha.27 loop)', () => {
  it('set to loop continuously, comes in looping, and says so', async () => {
    const got = await imported({ loop: true }, undefined);
    expect(got.outcome).toBe('imported');
    expect(got.loop).toBe(true);
    expect(got.times).toEqual([null, null, null]);
    expect(got.said('deck-loop')).toEqual([
      'The deck loops continuously: after its last slide, the first comes again (the editor’s Loop back to the first slide).',
    ]);
  });

  it('using timings (useTimings left out, PowerPoint’s default), keeps each slide’s own time, and says so', async () => {
    const got = await imported({ loop: true }, 5000);
    expect(got.loop).toBe(true);
    expect(got.times).toEqual([5000, 5000, 5000]);
    expect(got.said('deck-advance')).toEqual([
      '3 slides move on by themselves after some seconds, as in the deck (each slide’s Moves on by itself, in the editor).',
    ]);
  });

  it('with no show part at all, uses its timings too, and does not loop', async () => {
    const got = await imported(undefined, 4000);
    expect(got.loop).toBe(false);
    expect(got.times).toEqual([4000, 4000, 4000]);
    expect(got.said('deck-loop')).toEqual([]);
  });

  it('set not to use timings, waits for Next on every slide, and says so', async () => {
    const got = await imported({ loop: true, useTimings: false }, 5000);
    expect(got.loop).toBe(true);
    expect(got.times).toEqual([null, null, null]);
    expect(got.said('deck-advance')).toEqual([
      '3 slides moved on by themselves after some seconds in the deck: in Drashti each waits for Next (a Repeat Slides playlist moves on by itself).',
    ]);
  });

  it('with neither a loop nor timings, comes in as before', async () => {
    const got = await imported({}, undefined);
    expect(got.loop).toBe(false);
    expect(got.times).toEqual([null, null, null]);
    expect(got.said('deck-loop')).toEqual([]);
    expect(got.said('deck-advance')).toEqual([]);
  });
});
