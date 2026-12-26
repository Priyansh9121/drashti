import { randomUUID, createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ImportRepo } from '../../db/media/imports';
import { PresentationRepo } from '../../db/library/presentations';
import { SettingsRepo } from '../../db/base/settings';
import { MediaRepo } from '../../db/media/media';
import { PLAIN } from '../../../shared/slides/picture-look';
import type { ImportOptions } from '../../../shared/library/import';
import type { BundleKirtan, BundleManifest } from './kirtan-bundle-schema';
import type { DeckSlide } from '../../../shared/decks/deck';
import { runImport } from '../work/pipeline';
import { exportKirtanBundle, withKirtanBundle, BUNDLE_LIMITS } from './kirtan-bundle';
import { makeZip, type ZipWriterEntry } from '../testing/zip-writer';
import { bundleLibrary, must } from '../testing/kirtan-bundle-fixture';
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
async function setup() {
  const source = await bundleLibrary();
  const target = await bundleLibrary();
  // Truly fresh receiving library: the helper's seed is removed before importing.
  target.db.prepare('DELETE FROM presentations').run();
  target.db.prepare('DELETE FROM media').run();
  await source.exportBundle();
  const run = async (path = source.output, options: ImportOptions = {}) => {
    const wrote: {
      presentationId: string;
      replaced: boolean;
    }[] = [];
    const summary = await runImport({
      db: target.db,
      media: target.media,
      runId: randomUUID(),
      paths: [path],
      options,
      tempDir: target.dir,
      onWrote: (w) => wrote.push(w),
      freeBytes: () => 1024 ** 4,
    });
    return { summary, report: must(new ImportRepo(target.db).report(summary.id)), wrote };
  };
  const content = () => {
    const id = target.db
      .prepare('SELECT id FROM presentations WHERE deleted_at IS NULL')
      .pluck()
      .get() as string;
    return must(new PresentationRepo(target.db).content(id));
  };
  return { source, target, run, content };
}
describe('kirtan bundle import and re-import', () => {
  it('shares one omitted-media reference across chosen kirtans and keeps its checksum and points through another hop', async () => {
    const t = await setup();
    const recording = must(t.source.repo.content(t.source.id)?.kirtan?.row.audio_media_id);
    const points = {
      startMs: 0,
      endMs: null,
      markers: [{ id: 'placeholder-start', name: 'Placeholder start', atMs: 0 }],
    };
    new MediaRepo(t.source.db).setMarkers(recording, points);
    const second = t.source.repo.insert({
      libraryId: t.source.repo.ensureLibrary('Placeholder library'),
      name: 'Placeholder second kirtan',
      groups: [{ name: 'Placeholder verse', slides: [{ elements: [] }] }],
      kirtan: { audioMediaId: recording },
    });
    await exportKirtanBundle({
      db: t.source.db,
      mediaDir: t.source.mediaDir,
      presentationIds: [t.source.id, second],
      output: t.source.output,
      includeMedia: false,
    });
    expect((await t.run()).summary.totals.failed).toBe(0);
    expect(t.target.db.prepare('SELECT count(DISTINCT audio_media_id) FROM kirtans').pluck().get()).toBe(1);
    const missing = t.target.db.prepare('SELECT id FROM media').pluck().get() as string;
    expect(new MediaRepo(t.target.db).markersOf(missing)).toEqual(points);
    const ids = t.target.db.prepare('SELECT id FROM presentations').pluck().all() as string[];
    const output = join(t.target.dir, 'Placeholder shared return.drashti-kirtans');
    await exportKirtanBundle({
      db: t.target.db,
      mediaDir: t.target.mediaDir,
      presentationIds: ids,
      output,
      includeMedia: false,
    });
    await withKirtanBundle(output, {}, (b) => {
      expect(b.manifest.media).toHaveLength(1);
      expect(b.manifest.media[0]?.sha256).toBe(hash(t.source.wav));
      expect(b.manifest.media[0]?.bytes).toBe(t.source.wav.length);
      expect(b.manifest.media[0]?.markers).toEqual(points);
    });
    // A third library already holding the bytes can reuse them after that hop, without another copy or missing item.
    const third = await bundleLibrary();
    third.db.prepare('DELETE FROM presentations').run();
    const result = await runImport({
      db: third.db,
      media: third.media,
      runId: randomUUID(),
      paths: [output],
      options: {},
    });
    expect(result.totals.failed).toBe(0);
    expect(third.db.prepare('SELECT count(*) FROM media WHERE missing = 1').pluck().get()).toBe(0);
    expect(third.db.prepare('SELECT count(*) FROM media').pluck().get()).toBe(1);
  });
  it('skips an unchanged kirtan on a near-full receiving disk without requiring write workspace', async () => {
    const t = await setup();
    await t.source.exportBundle(false);
    await t.run();
    const temp = join(t.target.dir, 'Placeholder second unpack disk');
    await mkdir(temp);
    const summary = await runImport({
      db: t.target.db,
      media: t.target.media,
      runId: randomUUID(),
      paths: [t.source.output],
      options: {},
      tempDir: temp,
      freeBytes: (dir) => (dir === temp ? 1024 ** 4 : BUNDLE_LIMITS.reserve + 4096),
    });
    expect(summary.totals).toMatchObject({ skipped: 1, failed: 0 });
    expect(t.target.db.prepare('SELECT count(*) FROM presentations').pluck().get()).toBe(1);
  });
  it('keeps every deck step clip, last frame and hold reference when media bytes are omitted', async () => {
    const t = await setup();
    const clip = t.source.media.addMissing('Placeholder clip.mp4', 'video', {
      kind: 'media',
      path: 'Placeholder clip.mp4',
    });
    const frame = t.source.media.addMissing('Placeholder frame.png', 'image', {
      kind: 'media',
      path: 'Placeholder frame.png',
    });
    const hold = t.source.media.addMissing('Placeholder hold.mp4', 'video', {
      kind: 'media',
      path: 'Placeholder hold.mp4',
    });
    const rows = must(t.source.repo.content(t.source.id));
    must(rows.slides[0]).deck = JSON.stringify({
      steps: [{ clipId: clip, clipMs: 1000, lastId: frame, holdId: hold, holdMs: 1000 }],
      media: [],
    });
    t.source.repo.setContent(rows);
    await t.source.exportBundle(false);
    await withKirtanBundle(t.source.output, {}, (b) => expect(b.media).toHaveLength(4));
    await t.run();
    const deck = JSON.parse(must(t.content().slides[0]?.deck)) as DeckSlide;
    const byName = (name: string) =>
      t.target.db.prepare('SELECT id FROM media WHERE name = ?').pluck().get(name);
    expect(must(deck.steps[0]).clipId).toBe(byName('Placeholder clip.mp4'));
    expect(must(deck.steps[0]).lastId).toBe(byName('Placeholder frame.png'));
    expect(must(deck.steps[0]).holdId).toBe(byName('Placeholder hold.mp4'));
    expect(must(deck.steps[0]).clipId).not.toBe(clip);
  });

  it('honors an explicit skip decision for an incoming change to an otherwise unedited kirtan', async () => {
    const t = await setup();
    await t.run();
    const rows = must(t.source.repo.content(t.source.id));
    must(rows.kirtan).row.raag = 'Placeholder incoming change';
    t.source.repo.setContent(rows);
    await t.source.exportBundle();
    expect((await t.run(t.source.output, { onConflict: 'skip' })).report.items[0]?.outcome).toBe('skipped');
    expect(t.content().kirtan?.row.raag).toBe('Placeholder raag');
  });

  it('keeps the receiving database disk reserve even when its unpacking disk has ample space', async () => {
    const t = await setup();
    await t.source.exportBundle(false);
    const temp = join(t.target.dir, 'Placeholder unpack disk');
    await mkdir(temp);
    const summary = await runImport({
      db: t.target.db,
      media: t.target.media,
      runId: randomUUID(),
      paths: [t.source.output],
      options: {},
      tempDir: temp,
      freeBytes: (dir) => (dir === temp ? 1024 ** 4 : BUNDLE_LIMITS.reserve),
    });
    expect(summary.totals.failed).toBe(1);
    expect(t.target.db.prepare('SELECT count(*) FROM presentations').pluck().get()).toBe(0);
  });
  it('updates an incoming title when this library has not edited the kirtan', async () => {
    const t = await setup();
    await t.run();
    const id = t.content().presentationId;
    t.source.db
      .prepare("UPDATE presentations SET name = 'Placeholder incoming title' WHERE id = ?")
      .run(t.source.id);
    await t.source.exportBundle();
    expect((await t.run()).report.items[0]?.outcome).toBe('replaced');
    expect(t.target.repo.get(id)?.name).toBe('Placeholder incoming title');
    expect(t.content().presentationId).toBe(id);
  });

  it('reports cancellation during bundle validation without a failed-file notice or library writes', async () => {
    const t = await setup();
    const stopper = new AbortController();
    const summary = await runImport({
      db: t.target.db,
      media: t.target.media,
      runId: randomUUID(),
      paths: [t.source.output],
      options: {},
      signal: stopper.signal,
      isCancelled: () => stopper.signal.aborted,
      tempDir: t.target.dir,
      progressEveryMs: 0,
      onProgress: (p) => {
        if (p.phase === 'importing' && p.current !== null) stopper.abort();
      },
    });
    expect(summary.status).toBe('cancelled');
    expect(summary.totals.failed).toBe(0);
    expect(t.target.db.prepare('SELECT count(*) FROM presentations').pluck().get()).toBe(0);
    expect((await readdir(t.target.dir)).filter((n) => n.startsWith('drashti-kirtan-import-'))).toEqual([]);
  });
  it('keeps attached media points and picture looks, including a generated picture', async () => {
    const t = await setup();
    const bmp = Buffer.alloc(58);
    bmp.write('BM');
    bmp.writeUInt32LE(58, 2);
    bmp.writeUInt32LE(54, 10);
    bmp.writeUInt32LE(40, 14);
    bmp.writeUInt32LE(1, 18);
    bmp.writeUInt32LE(1, 22);
    bmp.writeUInt16LE(1, 26);
    bmp.writeUInt16LE(24, 28);
    bmp[54] = 68;
    bmp[55] = 85;
    bmp[56] = 102;
    const picture = join(t.source.dir, 'Placeholder pixel.bmp');
    await writeFile(picture, bmp);
    const imported = await t.source.media.importFile(picture, { kind: 'media', path: picture });
    if (!('mediaId' in imported)) throw new Error('Generated pixel was not imported');
    const rows = must(t.source.repo.content(t.source.id));
    rows.elements.push({
      id: randomUUID(),
      slide_id: must(rows.slides[0]).id,
      position: 1,
      kind: 'image',
      x: 10,
      y: 20,
      width: 100,
      height: 100,
      rotation: 0,
      props: JSON.stringify({ mediaId: imported.mediaId, fit: 'fit' }),
    });
    t.source.repo.setContent(rows);
    const look = { ...PLAIN, brightness: 0.2, turn: 90 as const };
    const points = {
      startMs: 0,
      endMs: 1,
      markers: [{ id: 'placeholder-marker', name: 'Placeholder mark', atMs: 0 }],
    };
    new MediaRepo(t.source.db).setLook(imported.mediaId, look);
    new MediaRepo(t.source.db).setMarkers(must(rows.kirtan?.row.audio_media_id), points);
    await t.source.exportBundle();
    await t.run();
    const images = t.target.db.prepare("SELECT id FROM media WHERE kind = 'image'").get() as
      { id: string } | undefined;
    expect(new MediaRepo(t.target.db).look(must(images).id)).toEqual(look);
    expect(new MediaRepo(t.target.db).markersOf(must(t.content().kirtan?.row.audio_media_id))).toEqual(
      points,
    );
  });

  it('can supply media omitted from the first bundle and preserves locally edited notes', async () => {
    const t = await setup();
    await t.source.exportBundle(false);
    await t.run();
    const id = t.content().presentationId;
    await t.source.exportBundle(true);
    expect((await t.run()).report.items[0]?.outcome).toBe('replaced');
    const audioId = t.content().kirtan?.row.audio_media_id;
    expect(t.target.db.prepare('SELECT missing FROM media WHERE id = ?').pluck().get(audioId)).toBe(0);
    t.target.db.prepare("UPDATE presentations SET notes = 'Placeholder local notes' WHERE id = ?").run(id);
    expect((await t.run()).report.items[0]?.issues[0]?.code).toBe('bundle-local-edit');
    expect(t.target.db.prepare('SELECT notes FROM presentations WHERE id = ?').pluck().get(id)).toBe(
      'Placeholder local notes',
    );
  });
  it('imports everything into a fresh library through the normal import pipeline, with one report per kirtan', async () => {
    const t = await setup();
    const { summary, report, wrote } = await t.run();
    expect(summary.totals).toMatchObject({
      presentations: 1,
      groups: 2,
      arrangements: 1,
      media: 1,
      failed: 0,
    });
    expect(report.items).toHaveLength(1);
    expect(report.items[0]).toMatchObject({
      format: 'kirtan-bundle',
      outcome: 'imported',
      target: { kind: 'presentation' },
      issues: [],
    });
    const rows = t.content();
    expect(rows.kirtan?.row).toMatchObject({ kavi: 'Placeholder poet', raag: 'Placeholder raag' });
    expect(rows.arrangementEntries.map((r) => r.group_id)).toEqual([
      must(rows.groups[0]).id,
      must(rows.groups[1]).id,
      must(rows.groups[0]).id,
    ]);
    expect(rows.selectedArrangementId).toBe(must(rows.arrangements[0]).id);
    expect(rows.slides[1]?.enabled).toBe(0);
    expect(rows.slides[0]?.notes).toBe('Placeholder slide notes');
    expect(rows.autoLines).toEqual([
      { slide_id: must(rows.slides[0]).id, lang: 'translit', text: 'Placeholder roman' },
    ]);
    expect(rows.elements[0]?.props).toContain('translit');
    const media = t.target.db.prepare('SELECT id, path FROM media').get() as {
      id: string;
      path: string;
    };
    expect(await readFile(join(t.target.mediaDir, media.path))).toEqual(t.source.wav);
    expect(rows.kirtan?.row.audio_media_id).toBe(media.id);
    expect(rows.cues[0]?.media_id).toBe(media.id);
    expect(wrote).toEqual([{ presentationId: rows.presentationId, replaced: false }]);
    expect(rows.presentationId).not.toBe(t.source.id);
    expect(must(rows.groups[0]).id).not.toBe(must(must(t.source.repo.content(t.source.id)).groups[0]).id);
    // No live/recovery state is written by an import.
    expect(new SettingsRepo(t.target.db).get('engineState')).toBeUndefined();
  });
  it('recognizes an identical bundle copied and renamed, then updates a changed kirtan in place', async () => {
    const t = await setup();
    await t.run();
    const before = t.content();
    const renamed = join(t.source.dir, 'Renamed.drashti-kirtans');
    await copyFile(t.source.output, renamed);
    expect((await t.run(renamed)).report.items[0]?.outcome).toBe('skipped');
    const rows = must(t.source.repo.content(t.source.id));
    must(rows.kirtan).row.raag = 'Placeholder changed raag';
    t.source.repo.setContent(rows);
    await t.source.exportBundle();
    const replaced = await t.run();
    expect(replaced.report.items[0]?.outcome).toBe('replaced');
    expect(t.content().presentationId).toBe(before.presentationId);
    expect(t.content().groups.map((g) => g.id)).toEqual(before.groups.map((g) => g.id));
    expect(must(t.content().kirtan).row.raag).toBe('Placeholder changed raag');
    expect(t.target.db.prepare('SELECT count(*) FROM presentations').pluck().get()).toBe(1);
  });
  it('keeps a local text/detail edit and reports it even when replace is requested; never duplicates it', async () => {
    const t = await setup();
    await t.run();
    const local = t.content();
    must(local.kirtan).row.kavi = 'Placeholder local poet';
    t.target.repo.setContent(local);
    const remote = must(t.source.repo.content(t.source.id));
    must(remote.kirtan).row.kavi = 'Placeholder incoming poet';
    t.source.repo.setContent(remote);
    await t.source.exportBundle();
    const result = await t.run(t.source.output, { onConflict: 'replace' });
    expect(result.report.items[0]).toMatchObject({
      outcome: 'skipped',
      issues: [{ code: 'bundle-local-edit' }],
    });
    expect(must(t.content().kirtan).row.kavi).toBe('Placeholder local poet');
    expect(t.target.db.prepare('SELECT count(*) FROM presentations').pluck().get()).toBe(1);
  });
  it('leaves a locally deleted kirtan deleted, and keeps unrelated same-name kirtans separate', async () => {
    const t = await setup();
    await t.run();
    t.target.db.prepare("UPDATE presentations SET deleted_at = '2026-01-01T00:00:00Z'").run();
    expect((await t.run()).report.items[0]?.outcome).toBe('skipped');
    expect(
      t.target.db.prepare('SELECT count(*) FROM presentations WHERE deleted_at IS NULL').pluck().get(),
    ).toBe(0);
    const other = await bundleLibrary();
    await other.exportBundle();
    expect((await t.run(other.output)).report.items[0]?.outcome).toBe('imported');
    expect(t.target.db.prepare('SELECT count(*) FROM presentations').pluck().get()).toBe(2);
  });
  it('keeps media omitted from the ZIP as a named missing item, with a useful report', async () => {
    const t = await setup();
    await t.source.exportBundle(false);
    const result = await t.run();
    expect(result.report.items[0]?.issues.some((i) => i.code === 'missing-media')).toBe(true);
    expect(t.target.db.prepare('SELECT name, missing FROM media').get()).toMatchObject({
      name: 'Placeholder.wav',
      missing: 1,
    });
    expect(must(t.content().kirtan).row.audio_media_id).not.toBeNull();
  });
  it('can export the received item and return it to its origin without duplicating that kirtan', async () => {
    const t = await setup();
    await t.run();
    const output = join(t.target.dir, 'Return.drashti-kirtans');
    await exportKirtanBundle({
      db: t.target.db,
      mediaDir: t.target.mediaDir,
      presentationIds: [t.content().presentationId],
      output,
      includeMedia: true,
    });
    const back = await runImport({
      db: t.source.db,
      media: t.source.media,
      runId: randomUUID(),
      paths: [output],
      options: {},
      tempDir: t.source.dir,
    });
    expect(back.totals.failed).toBe(0);
    expect(t.source.db.prepare('SELECT count(*) FROM presentations').pluck().get()).toBe(1);
  });
});
describe('damaged and hostile kirtan bundles', () => {
  async function parts(t: Awaited<ReturnType<typeof setup>>) {
    return withKirtanBundle(t.source.output, {}, async (b) => {
      const k = must(b.manifest.kirtans[0]);
      return [
        { name: 'manifest.json', data: JSON.stringify(b.manifest) },
        { name: k.entry, data: JSON.stringify(b.kirtans[0]) },
        ...(await Promise.all(
          b.media
            .filter((m) => m.path)
            .map(async (m) => ({ name: must(m.entry), data: await readFile(must(m.path)) })),
        )),
      ];
    });
  }

  for (const part of ['manifest', 'kirtan'] as const)
    it(`refuses invalid UTF-8 in the ${part}, even with matching checksums`, async () => {
      const t = await setup();
      const entries = await parts(t);
      const at = part === 'manifest' ? 0 : 1;
      const entry = must(entries[at]);
      const bytes = Buffer.from(String(entry.data), 'utf8');
      const offset = bytes.indexOf(part === 'manifest' ? 'Placeholder.wav' : 'Placeholder');
      if (offset < 0) throw new Error('Missing placeholder bytes');
      bytes[offset] = 0xff;
      entries[at] = { ...entry, data: bytes };
      if (part === 'kirtan') {
        const manifest = JSON.parse(String(must(entries[0]).data)) as BundleManifest;
        must(manifest.kirtans[0]).sha256 = hash(bytes);
        must(manifest.kirtans[0]).bytes = bytes.length;
        entries[0] = { name: 'manifest.json', data: JSON.stringify(manifest) };
      }
      const path = join(t.source.dir, 'Invalid UTF8.drashti-kirtans');
      await writeFile(path, makeZip(entries));
      expect((await t.run(path)).summary.totals.failed).toBe(1);
      expect(t.target.db.prepare('SELECT count(*) FROM presentations').pluck().get()).toBe(0);
    });

  for (const field of [
    'darken',
    'transition',
    'editor_design',
    'editor_guides',
    'deck',
    'document_page',
    'page_size',
  ] as const)
    it(`refuses invalid nested ${field} JSON with an otherwise matching checksum`, async () => {
      const t = await setup();
      const entries = await parts(t);
      const doc = JSON.parse(String(must(entries[1]).data)) as BundleKirtan;
      must(doc.content.slides[0])[field] = '{damaged';
      const bytes = Buffer.from(JSON.stringify(doc));
      const manifest = JSON.parse(String(must(entries[0]).data)) as BundleManifest;
      must(manifest.kirtans[0]).sha256 = hash(bytes);
      must(manifest.kirtans[0]).bytes = bytes.length;
      const path = join(t.source.dir, 'Nested damaged.drashti-kirtans');
      await writeFile(
        path,
        makeZip([
          { name: 'manifest.json', data: JSON.stringify(manifest) },
          { ...must(entries[1]), data: bytes },
          ...entries.slice(2),
        ]),
      );
      expect((await t.run(path)).summary.totals.failed).toBe(1);
      expect(t.target.db.prepare('SELECT count(*) FROM presentations').pluck().get()).toBe(0);
    });

  it('a slide change only a later Drashti has leaves a kirtan with no change of its own there, and refuses nothing (alpha.31)', async () => {
    const t = await setup();
    const entries = await parts(t);
    const later = { kind: 'placeholder-later', durationMs: 900 };
    const kept = JSON.stringify({ kind: 'dissolve', durationMs: 700 });
    const deck = {
      steps: [],
      media: [],
      transition: { name: 'Placeholder later', durationMs: 900 },
    };
    const bundle = async (name: string, change: (content: BundleKirtan['content']) => void) => {
      const doc = JSON.parse(String(must(entries[1]).data)) as BundleKirtan;
      change(doc.content);
      const bytes = Buffer.from(JSON.stringify(doc));
      const manifest = JSON.parse(String(must(entries[0]).data)) as BundleManifest;
      must(manifest.kirtans[0]).sha256 = hash(bytes);
      must(manifest.kirtans[0]).bytes = bytes.length;
      const path = join(t.source.dir, name);
      await writeFile(
        path,
        makeZip([
          { name: 'manifest.json', data: JSON.stringify(manifest) },
          { ...must(entries[1]), data: bytes },
          ...entries.slice(2),
        ]),
      );
      return path;
    };
    const path = await bundle('Later.drashti-kirtans', (content) => {
      content.transition = JSON.stringify(later);
      must(content.slides[0]).transition = JSON.stringify({ ...later, softness: 3 });
      must(content.slides[0]).deck = JSON.stringify({
        ...deck,
        transition: { ...deck.transition, nativeTransition: { ...later, deckEffect: 'placeholder-later' } },
        drashti: { transition: later, mode: 'over' },
      });
      must(content.slides[1]).transition = kept;
    });
    const first = await t.run(path);
    expect(first.summary.totals.failed).toBe(0);
    // Said, by a code the window shows (import-notices.ts).
    expect(first.report.items[0]?.issues).toEqual([
      {
        severity: 'warning',
        code: 'slide-changes-left-out',
        message: 'Slide changes that need a newer Drashti were left out.',
        fix: null,
      },
    ]);
    const slides = t.target.db.prepare('SELECT transition, deck FROM slides ORDER BY position').all() as {
      transition: string | null;
      deck: string | null;
    }[];
    expect(slides.slice(0, 2).map((s) => s.transition)).toEqual([null, kept]);
    expect(JSON.parse(must(slides[0]).deck ?? 'null')).toEqual(deck);
    // The same file again is no other kirtan, and changes nothing.
    expect((await t.run(path)).summary.totals.failed).toBe(0);
    expect(t.target.db.prepare('SELECT count(*) FROM presentations').pluck().get()).toBe(1);
    // A change this one knows, with a length that cannot be, is damage: said, never left out without a word.
    for (const damaged of [
      { transition: JSON.stringify({ kind: 'dissolve', durationMs: -1 }) },
      { deck: JSON.stringify({ ...deck, drashti: { transition: { kind: 'cut' }, mode: 'over' } }) },
    ]) {
      const wrong = await bundle('Damaged.drashti-kirtans', (content) => {
        Object.assign(must(content.slides[0]), damaged);
      });
      await expect(withKirtanBundle(wrong, {}, () => undefined)).rejects.toThrow();
    }
  });

  it('validates every kirtan before applying a multi-kirtan bundle, including repeated made-line keys', async () => {
    const t = await setup();
    const entries = await parts(t);
    const second = JSON.parse(String(must(entries[1]).data)) as BundleKirtan;
    const id = randomUUID();
    second.content.presentationId = id;
    second.content.autoLines.push(must(second.content.autoLines[0]));
    const bytes = Buffer.from(JSON.stringify(second));
    const manifest = JSON.parse(String(must(entries[0]).data)) as BundleManifest;
    const entry = `kirtans/${id}.json`;
    manifest.kirtans.push({ id, entry, sha256: hash(bytes), bytes: bytes.length });
    const path = join(t.source.dir, 'Two with one damaged.drashti-kirtans');
    await writeFile(
      path,
      makeZip([
        { name: 'manifest.json', data: JSON.stringify(manifest) },
        ...entries.slice(1),
        { name: entry, data: bytes },
      ]),
    );
    expect((await t.run(path)).summary.totals.failed).toBe(1);
    expect(t.target.db.prepare('SELECT count(*) FROM presentations').pluck().get()).toBe(0);
  });
  const attacks: {
    name: string;
    change: (entries: ZipWriterEntry[]) => ZipWriterEntry[] | Buffer;
  }[] = [
    { name: 'truncated archive', change: () => Buffer.from('PK\x03\x04') },
    { name: 'parent path', change: (e) => [...e, { name: '../escape', data: 'Placeholder' }] },
    { name: 'Windows drive path', change: (e) => [...e, { name: 'C:\\escape.txt', data: 'Placeholder' }] },
    { name: 'UNC path', change: (e) => [...e, { name: '\\\\server\\escape.txt', data: 'Placeholder' }] },
    { name: 'backslash path', change: (e) => e.map((r) => ({ ...r, name: r.name.replace('/', '\\') })) },
    { name: 'symbolic link', change: (e) => e.map((r, i) => (i === 1 ? { ...r, unixMode: 0o120777 } : r)) },
    { name: 'repeated entry', change: (e) => [...e, must(e[0])] },
    { name: 'case collision', change: (e) => [...e, { ...must(e[0]), name: 'MANIFEST.JSON' }] },
    { name: 'missing payload', change: (e) => e.filter((_r, i) => i !== 1) },
    {
      name: 'wrong checksum',
      change: (e) =>
        e.map((r, i) =>
          i === 0
            ? {
                ...r,
                data: String(r.data).replace(/"sha256":"[0-9a-f]{64}"/u, `"sha256":"${'0'.repeat(64)}"`),
              }
            : r,
        ),
    },
    {
      name: 'unknown version',
      change: (e) =>
        e.map((r, i) =>
          i === 0 ? { ...r, data: String(r.data).replace('"version":1', '"version":99') } : r,
        ),
    },
    {
      name: 'unknown field',
      change: (e) =>
        e.map((r, i) => (i === 0 ? { ...r, data: String(r.data).replace('{', '{"unexpected":true,') } : r)),
    },
    {
      name: 'zip bomb',
      change: (e) => [
        ...e,
        { name: `media/${'a'.repeat(64)}.wav`, data: Buffer.alloc(2 * 1024 ** 2), deflate: true },
      ],
    },
  ];
  for (const attack of attacks)
    it(`refuses a ${attack.name} before any library rows are written`, async () => {
      const t = await setup();
      const changed = attack.change(await parts(t));
      const path = join(t.source.dir, 'Hostile.drashti-kirtans');
      await writeFile(path, Buffer.isBuffer(changed) ? changed : makeZip(changed));
      const result = await t.run(path);
      expect(result.summary.totals.failed).toBe(1);
      expect(result.report.items[0]?.outcome).toBe('failed');
      expect(t.target.db.prepare('SELECT count(*) FROM presentations').pluck().get()).toBe(0);
      expect(t.target.db.prepare('SELECT count(*) FROM media').pluck().get()).toBe(0);
      expect((await readdir(t.target.dir)).filter((n) => n.startsWith('drashti-kirtan-import-'))).toEqual([]);
    });
  it('checks valid-looking kirtan references after a matching checksum, and enforces disk/size limits', async () => {
    const t = await setup();
    const entries = await parts(t);
    const doc = JSON.parse(String(must(entries[1]).data)) as BundleKirtan;
    must(doc.content.slides[0]).group_id = 'not-a-group';
    const bytes = Buffer.from(JSON.stringify(doc));
    const manifest = JSON.parse(String(must(entries[0]).data)) as BundleManifest;
    must(manifest.kirtans[0]).sha256 = hash(bytes);
    must(manifest.kirtans[0]).bytes = bytes.length;
    const path = join(t.source.dir, 'Broken refs.drashti-kirtans');
    await writeFile(
      path,
      makeZip([
        { name: 'manifest.json', data: JSON.stringify(manifest) },
        { ...must(entries[1]), data: bytes },
        ...entries.slice(2),
      ]),
    );
    expect((await t.run(path)).summary.totals.failed).toBe(1);
    await expect(
      withKirtanBundle(t.source.output, { freeBytes: () => BUNDLE_LIMITS.reserve }, () => null),
    ).rejects.toThrow(/space|free/iu);
    const fake = makeZip(entries);
    const central = fake.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    fake.writeUInt32LE(BUNDLE_LIMITS.entry + 1, central + 24);
    await writeFile(path, fake);
    expect((await t.run(path)).summary.totals.failed).toBe(1);
  });
});
