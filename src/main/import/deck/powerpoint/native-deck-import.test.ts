import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../../../db/base/database';
import { PresentationRepo } from '../../../db/library/presentations';
import { MediaStore } from '../../media/media-store';
import { runImport } from '../../work/pipeline';
import { nativeDeckFixture } from './native-deck-fixture';

async function importPlaceholder(unsupported: boolean, morph?: { name?: string; words?: string }) {
  const root = await mkdtemp(join(tmpdir(), 'drashti-native-deck-'));
  const db = openDatabase(join(root, 'drashti.sqlite'));
  try {
    const path = join(root, 'Placeholder clicks.pptx');
    await writeFile(path, nativeDeckFixture(unsupported, morph));
    const summary = await runImport({
      db,
      media: new MediaStore(db, { dir: join(root, 'Media'), freeBytes: () => 1024 ** 4 }),
      runId: randomUUID(),
      paths: [path],
      options: {},
      tempDir: root,
      baker: false,
      converters: false,
      drawPdf: () => {
        throw new Error('A native deck should not need a PDF.');
      },
    });
    const repo = new PresentationRepo(db);
    const item = repo.list().find((entry) => entry.name === 'Placeholder clicks');
    const slides = item ? (repo.get(item.id)?.groups.flatMap((group) => group.slides) ?? []) : [];
    return { summary, slides };
  } finally {
    db.close();
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

describe('native PowerPoint import without Office', () => {
  it('keeps source words, exact click lengths and the incoming slide’s transition', async () => {
    const { summary, slides } = await importPlaceholder(false);
    expect(summary.totals).toMatchObject({ imported: 1, failed: 0, slides: 2 });
    expect(slides[0]?.slide).toMatchObject({
      elements: [
        { text: 'Placeholder appear' },
        { text: 'Placeholder fly' },
        { text: 'Placeholder wipe' },
        { text: 'Placeholder zoom' },
        { text: 'Placeholder fade' },
      ],
      deck: {
        steps: [],
        motion: { approximate: false, stepsMs: [260, 480, 620, 300] },
      },
    });
    // Its Wipe is PowerPoint's soft band, drawn as PowerPoint draws it (Session 58): exact.
    expect(slides[1]?.slide.deck).toMatchObject({
      transition: { name: 'p:wipe', durationMs: 650 },
      steps: [],
      motion: { approximate: false, stepsMs: [0] },
    });
  });

  it('uses the closest playable transition when a PowerPoint video cannot be made', async () => {
    const { summary, slides } = await importPlaceholder(true);
    expect(summary.totals).toMatchObject({ imported: 1, failed: 0, slides: 2 });
    expect(slides[1]?.slide.deck).toMatchObject({
      transition: { name: 'p:checkerboard', nativeTransition: { kind: 'dissolve', durationMs: 650 } },
      steps: [],
      motion: { approximate: true, stepsMs: [0] },
    });
  });

  it('a Morph is PowerPoint’s own where nothing on the two slides pairs (deck13’s own movie, alpha.28); with a pair, the closest so far', async () => {
    // Words of the same name as the first slide's, other words: nothing pairs (deck13's own movie, 11 Dec 2026).
    const alone = await importPlaceholder(false, {});
    expect(alone.summary.totals).toMatchObject({ imported: 1, failed: 0, slides: 2 });
    expect(alone.slides[1]?.slide.deck).toMatchObject({
      transition: {
        name: 'p159:morph',
        durationMs: 750,
        nativeTransition: { kind: 'dissolve', deckEffect: 'morph', durationMs: 750, morph: 'object' },
      },
      motion: { approximate: false, stepsMs: [0] },
    });
    // The same words on both slides pair (a shape moving from one place to the other), not yet measured against
    // PowerPoint's own movie: the slide keeps PowerPoint's own video wherever one can be made.
    const paired = await importPlaceholder(false, { name: 'Placeholder morph', words: 'Placeholder appear' });
    expect(paired.slides[1]?.slide.deck).toMatchObject({
      transition: { name: 'p159:morph', nativeTransition: { deckEffect: 'morph' } },
      motion: { approximate: true },
    });
  });
});
