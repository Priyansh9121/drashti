import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import type { PageGlobals } from '../helpers/helpers';
import {
  chooseMenuItem,
  closeLibrary,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  relaunchApp,
  setUpScreen,
} from '../helpers/helpers';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { makeTestImage, makeTestTone, makeTestVideo } from '../helpers/shows/test-media';
import { audioPage, dispatch } from '../helpers/seeing/time-bar-helpers';

/*
 * alpha.27 (reqaudit11 G4, part 2): Drashti with its data folder, and so its library (drashti.sqlite) and its Media
 * folder, under a name in Gujarati, Hindi and accented Latin with spaces, as a volunteer's own user name or folder can
 * be. Its media come from a folder named so too, one of them under a name written decomposed (NFD, as macOS's older
 * disks and some external drives keep names), and the backup goes into such a folder. Each step is checked as it
 * happens: the start on that folder, the import, a slide with both pictures on a screen (with a video behind it and a
 * sound playing), the slide saved and opened again through the editor's own save and open calls, then after a
 * restart; a backup and what it holds; and that backup restored into a fresh data folder with the library whole.
 * Placeholder words and media only.
 */

const ffmpeg = testFfmpeg();
test.skip(!ffmpeg && !process.env['CI'], 'FFmpeg is not fetched here: run node scripts/fetch-ffmpeg.mjs');

const outputs = { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' };

// Gujarati, Hindi (Devanagari with a conjunct), accented Latin and spaces in every name.
const DATA_FOLDER = 'દ્રષ્ટિ ड्राष्टि Café';
const MEDIA_FOLDER = 'મીડિયા मीडिया Crème brûlée';
const BACKUP_FOLDER = 'બેકઅપ बैकअप Sauvegardé';
const RESTORED_FOLDER = 'નવું नया Nouveau dossier';
const FILES = {
  picture: 'ચિત્ર चित्र Été.png',
  // "Crème" decomposed: e and a combining grave accent (U+0300), not the one letter è (U+00E8).
  nfdPicture: 'પ્રતીક प्रतीक Cre\u0300me.png',
  video: 'વિડિયો वीडियो Noël.webm',
  sound: 'ધ્વનિ ध्वनि Señor.wav',
} as const;
const PRESENTATION = 'Placeholder પ્રસ્તુતિ प्रस्तुति Café';
const LINE_ONE = 'Placeholder ગુજરાતી પંક્તિ';
const LINE_TWO = 'Placeholder हिन्दी पंक्ति é';
// The ids the test proposes for its two picture elements. Saving gives an element new to the presentation an id of
// Drashti's own (applySlideEdit, main/library/slides/slides.ts: "anything new gets an id from here"); the ids as saved are
// then what must last through a restart and a restore.
const PICTURE_ELEMENT = 'placeholder-nonascii-picture';
const NFD_PICTURE_ELEMENT = 'placeholder-nonascii-nfd-picture';
interface Picture {
  id: string;
  mediaId: string;
}
type Key = keyof typeof FILES;
const KIND: Record<Key, 'image' | 'video' | 'audio'> = {
  picture: 'image',
  nfdPicture: 'image',
  video: 'video',
  sound: 'audio',
};

const nfc = (s: string) => s.normalize('NFC');
const sha256 = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

/** Every file under a folder, by its SHA-256. */
function hashesUnder(folder: string, out = new Set<string>()): Set<string> {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) hashesUnder(path, out);
    else if (entry.isFile()) out.add(sha256(path));
  }
  return out;
}

/** Import through the bridge; each file's report row (its outcome, what it became, and why not). */
function importRows(win: Page, paths: string[]) {
  return win.evaluate(async (files) => {
    const d = (globalThis as PageGlobals).drashti;
    const result = await d.library.importPaths(files);
    if (!result.ok) throw new Error(result.message);
    const report = await d.library.getImportReport(result.run.id);
    return (report?.items ?? []).map((i) => ({
      sourcePath: i.sourcePath,
      outcome: i.outcome,
      kind: i.target?.kind ?? null,
      id: i.target?.id ?? '',
      message: i.message,
    }));
  }, paths);
}

/** The library as the window has it: presentations by name, and every media item. */
function libraryNow(win: Page) {
  return win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    return {
      presentations: (await d.library.listPresentations()).map((p) => ({
        id: p.id,
        name: p.name,
        slides: p.slideCount,
      })),
      media: (await d.library.listMedia()).map((m) => ({
        id: m.id,
        name: m.name,
        kind: m.kind,
        missing: m.missing,
        unplayable: m.unplayable,
      })),
    };
  });
}

/** The presentation's slides as the slide editor opens them: its name, the first slide's words and pictures. */
function opened(win: Page, id: string) {
  return win.evaluate(async (presentationId) => {
    const d = (globalThis as PageGlobals).drashti;
    const doc = await d.library.slidesForEdit(presentationId);
    if (!doc.ok) throw new Error(doc.message);
    const first = doc.doc.groups.flatMap((g) => g.slides)[0];
    return {
      name: doc.doc.name,
      words: (first?.elements ?? []).flatMap((e) => (e.kind === 'text' ? [e.text] : [])).join('\n'),
      pictures: (first?.elements ?? []).flatMap((e) =>
        e.kind === 'image' ? [{ id: e.id, mediaId: e.mediaId }] : [],
      ),
    };
  }, id);
}

/** A video or sound element in a page plays: has frames or samples, is not paused, and its time moves on. */
async function plays(page: Page, selector: string, what: string): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate((s) => {
          const m = document.querySelector<HTMLMediaElement>(s);
          return !!m && m.readyState >= 2 && !m.paused && m.currentTime > 0.2;
        }, selector),
      { message: `${what} plays`, timeout: 30_000 },
    )
    .toBe(true);
}

/**
 * The library whole, as a start on `userData` finds it: the presentation with its one slide, both lines and both
 * pictures (the elements as saved, each with its own id), every media item there and playable, and each file in the
 * data folder's Media, byte for byte.
 */
async function libraryWhole(
  win: Page,
  userData: string,
  presentationId: string,
  ids: Record<Key, string>,
  sources: Record<Key, string>,
  pictures: Picture[],
): Promise<void> {
  const now = await libraryNow(win);
  expect(now.presentations.find((p) => p.id === presentationId)).toEqual({
    id: presentationId,
    name: PRESENTATION,
    slides: 1,
  });
  expect(now.media.map((m) => m.id).sort()).toEqual(Object.values(ids).sort());
  expect(now.media.filter((m) => m.missing || m.unplayable !== null)).toEqual([]);
  const again = await opened(win, presentationId);
  expect(again.name).toBe(PRESENTATION);
  expect(again.words).toContain(LINE_ONE);
  expect(again.words).toContain(LINE_TWO);
  expect(again.pictures).toEqual(pictures);
  const copies = hashesUnder(join(userData, 'Media'));
  for (const file of Object.values(sources)) {
    expect(copies.has(sha256(file)), `${basename(file)} in Media, byte for byte`).toBe(true);
  }
}

test('Drashti works with its data folder, its media and its backup under Gujarati, Hindi and accented names with spaces', async () => {
  // Four starts of Drashti (two of them after a restore or a restart) and a backup: as backup.spec, and more.
  test.setTimeout(360_000);
  // Every folder under a plain temporary one, so the run's own clean-up takes them.
  const root = mkdtempSync(join(tmpdir(), 'drashti-nonascii-e2e-'));
  const userData = join(root, DATA_FOLDER);
  const from = join(root, MEDIA_FOLDER);
  const backups = join(root, BACKUP_FOLDER);
  mkdirSync(userData);
  mkdirSync(from);
  mkdirSync(backups);
  // The test's own media are made under plain names, then copied in under the non-ASCII ones: what is checked is
  // Drashti with those names, not FFmpeg or this test's writing of them.
  const made = mkdtempSync(join(tmpdir(), 'drashti-nonascii-made-'));

  const first = await launchApp(outputs, userData);
  const win = await operatorPage(first.app);
  await operatorReady(win);

  const sources: Record<Key, string> = { picture: '', nfdPicture: '', video: '', sound: '' };
  const ids: Record<Key, string> = { picture: '', nfdPicture: '', video: '', sound: '' };
  let presentationId = '';
  let backup = '';
  let saved: Picture[] = [];

  await test.step('starts on the data folder, with the library and Media folder in it', async () => {
    const used = await first.app.evaluate(({ app }) => app.getPath('userData'));
    expect(nfc(used)).toBe(nfc(userData));
    expect(existsSync(join(userData, 'drashti.sqlite'))).toBe(true);
    expect(existsSync(join(userData, 'Media'))).toBe(true);
  });

  await test.step('imports two pictures (one named in NFD), a video and a sound from a folder with such a name', async () => {
    // The names as this test means them: the one decomposed, the others composed (NFC).
    for (const [key, name] of Object.entries(FILES) as [Key, string][]) {
      if (key === 'nfdPicture') expect(name, 'written decomposed').not.toBe(nfc(name));
      else expect(name, 'written composed').toBe(nfc(name));
    }
    sources.picture = join(from, FILES.picture);
    copyFileSync(
      await makeTestImage(win, join(made, 'picture.png'), { width: 160, height: 90, color: '#2f855a' }),
      sources.picture,
    );
    sources.nfdPicture = join(from, FILES.nfdPicture);
    copyFileSync(
      await makeTestImage(win, join(made, 'nfd-picture.png'), { width: 120, height: 90, color: '#b7791f' }),
      sources.nfdPicture,
    );
    // Kept on disk as written, decomposed.
    expect(readdirSync(from)).toContain(FILES.nfdPicture);
    sources.video = join(from, FILES.video);
    copyFileSync(await makeTestVideo(win, join(made, 'video.webm'), { seconds: 4 }), sources.video);
    sources.sound = join(from, FILES.sound);
    copyFileSync(makeTestTone(join(made, 'sound.wav'), { seconds: 4 }), sources.sound);

    const rows = await importRows(win, Object.values(sources));
    const row = (file: string) => rows.find((r) => nfc(r.sourcePath) === nfc(file));
    for (const [key, file] of Object.entries(sources) as [Key, string][]) {
      const r = row(file);
      expect(r, `the import's report has a row for ${basename(file)}: ${JSON.stringify(rows)}`).toBeTruthy();
      expect(r?.kind, `${basename(file)} became a media item: ${JSON.stringify(r)}`).toBe('media');
      expect(r?.id).not.toBe('');
      ids[key] = r?.id ?? '';
    }

    const { media } = await libraryNow(win);
    expect(media).toHaveLength(4);
    for (const [key, file] of Object.entries(sources) as [Key, string][]) {
      const item = media.find((m) => m.id === ids[key]);
      const stem = basename(file, extname(file));
      expect(item, `${stem} is in the library`).toBeTruthy();
      expect(nfc(item?.name ?? ''), 'its name, as it was').toContain(nfc(stem));
      expect(item?.kind).toBe(KIND[key]);
      expect(item?.missing, `${stem} is not missing`).toBe(false);
      expect(item?.unplayable, `${stem} plays`).toBeNull();
    }
    // Copied into the data folder's Media folder, byte for byte.
    const copies = hashesUnder(join(userData, 'Media'));
    for (const file of Object.values(sources)) {
      expect(copies.has(sha256(file)), `${basename(file)} copied into Media`).toBe(true);
    }
  });

  await test.step('builds a slide with both pictures and shows it on a screen, with the video behind and the sound playing', async () => {
    presentationId = await win.evaluate(
      async ({ name, text }) => {
        const added = await (globalThis as PageGlobals).drashti.library.newFromWords(name, text);
        if (!added.ok) throw new Error(added.message);
        return added.id;
      },
      { name: PRESENTATION, text: `${LINE_ONE}\n${LINE_TWO}` },
    );
    await win.evaluate(
      async ({ id, pictures }) => {
        const d = (globalThis as PageGlobals).drashti;
        const doc = await d.library.slidesForEdit(id);
        if (!doc.ok) throw new Error(doc.message);
        pictures.forEach(([element, mediaId], i) => {
          doc.doc.groups[0]?.slides[0]?.elements.push({
            id: element,
            kind: 'image',
            mediaId,
            fit: 'fit',
            frame: { x: 80 + i * 720, y: 80, width: 640, height: 360 },
          });
        });
        const saved = await d.library.saveSlides(id, doc.doc, doc.stamp);
        if (!saved.ok) throw new Error(saved.message);
      },
      {
        id: presentationId,
        pictures: [
          [PICTURE_ELEMENT, ids.picture],
          [NFD_PICTURE_ELEMENT, ids.nfdPicture],
        ] as [string, string][],
      },
    );

    await setUpScreen(win);
    const out = await outputPage(first.app);
    await outputReady(out);
    expect((await dispatch(win, { type: 'goLive', presentationId, slideIndex: 0 })).ok).toBe(true);
    const slide = out.locator('[data-layer="slide"]');
    await expect(slide).toContainText(LINE_ONE);
    await expect(slide).toContainText(LINE_TWO);
    // Both pictures drawn from the data folder's Media folder: loaded.
    const shown: [string, string][] = [
      ['picture', ids.picture],
      ['NFD-named picture', ids.nfdPicture],
    ];
    for (const [what, id] of shown) {
      await expect
        .poll(
          () =>
            out.evaluate((mediaId) => {
              const img = document.querySelector<HTMLImageElement>(
                `[data-layer="slide"] img[data-media-id="${mediaId}"]`,
              );
              return img?.complete ? img.naturalWidth : 0;
            }, id),
          { message: `the slide’s ${what} is drawn on the screen`, timeout: 15_000 },
        )
        .toBeGreaterThan(0);
    }

    const behind = await dispatch(win, {
      type: 'setBackground',
      background: { kind: 'media', mediaId: ids.video, media: 'video', fit: 'fill', loop: true },
    });
    expect(behind.ok).toBe(true);
    await plays(
      out,
      `[data-layer="background"] video[data-media-id="${ids.video}"]`,
      'the video behind the slide',
    );

    const sound = await dispatch(win, {
      type: 'playAudio',
      audio: {
        id: 'placeholder-nonascii-sound',
        title: 'Placeholder sound',
        mediaId: ids.sound,
        volume: 0,
        loop: true,
      },
    });
    expect(sound.ok).toBe(true);
    await plays(await audioPage(first.app), `audio[data-media-id="${ids.sound}"]`, 'the sound');
  });

  await test.step('the saved slide opens again as it was saved', async () => {
    const again = await opened(win, presentationId);
    expect(again.name).toBe(PRESENTATION);
    expect(again.words).toContain(LINE_ONE);
    expect(again.words).toContain(LINE_TWO);
    // Both pictures, in their order, on their media; each element with an id of its own.
    expect(again.pictures.map((p) => p.mediaId)).toEqual([ids.picture, ids.nfdPicture]);
    expect(new Set(again.pictures.map((p) => p.id)).size).toBe(2);
    expect(again.pictures.every((p) => p.id !== '')).toBe(true);
    saved = again.pictures;
    const sheet = await openLibrary(win);
    await expect(
      sheet.getByTestId('presentation-list').getByRole('button', { name: PRESENTATION }),
    ).toBeVisible();
    await closeLibrary(win);
  });

  await test.step('backs up into a folder with such a name, and the backup holds the library and its media', async () => {
    await first.app.evaluate(({ dialog }, into) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [into] });
      dialog.showMessageBox = () => Promise.resolve({ response: 0, checkboxChecked: true });
    }, backups);
    await operatorReady(win);
    await chooseMenuItem(first.app, 'backup-library');
    await expect(win.getByRole('alert').filter({ hasText: 'Library backed up to' })).toBeVisible({
      timeout: 30_000,
    });
    backup = readdirSync(backups)[0] ?? '';
    expect(backup).toMatch(/^Drashti backup \d{4}-\d{2}-\d{2} \d{2}-\d{2}$/u);
    const folder = join(backups, backup);
    expect(readdirSync(folder).sort()).toEqual(['Media', 'backup.json', 'drashti.sqlite']);
    const note = JSON.parse(readFileSync(join(folder, 'backup.json'), 'utf8')) as { media?: unknown };
    expect(note.media).toBe(true);

    const db = new Database(join(folder, 'drashti.sqlite'), { readonly: true });
    try {
      const names = db.prepare('SELECT name FROM presentations').all() as { name: string }[];
      expect(names.map((n) => nfc(n.name))).toContain(nfc(PRESENTATION));
      const rows = db.prepare('SELECT id, name, path, bytes FROM media').all() as {
        id: string;
        name: string;
        path: string;
        bytes: number | null;
      }[];
      expect(rows.map((r) => r.id).sort()).toEqual(Object.values(ids).sort());
      for (const r of rows) {
        const copy = join(folder, 'Media', r.path);
        expect(existsSync(copy), `the backup has ${r.name}’s file (${r.path})`).toBe(true);
        if (r.bytes !== null) expect(statSync(copy).size).toBe(r.bytes);
      }
    } finally {
      db.close();
    }
    const inBackup = hashesUnder(join(folder, 'Media'));
    for (const file of Object.values(sources)) {
      expect(inBackup.has(sha256(file)), `${basename(file)} in the backup, byte for byte`).toBe(true);
    }
  });

  await first.app.close();

  await test.step('starts again on the same folder with the library whole', async () => {
    const second = await relaunchApp(userData, outputs);
    try {
      const win2 = await operatorPage(second.app);
      await operatorReady(win2);
      expect(nfc(await second.app.evaluate(({ app }) => app.getPath('userData')))).toBe(nfc(userData));
      await libraryWhole(win2, userData, presentationId, ids, sources, saved);
    } finally {
      await second.app.close();
    }
  });

  await test.step('restores that backup into a fresh data folder with such a name, and the library is whole there', async () => {
    const fresh = join(root, RESTORED_FOLDER);
    mkdirSync(fresh);
    // A new Drashti on its own folder; after Restore Library… it just quits (the test starts it again itself).
    const third = await launchApp({ ...outputs, DRASHTI_TEST_NO_RELAUNCH: '1' }, fresh);
    const win3 = await operatorPage(third.app);
    await operatorReady(win3);
    await third.app.evaluate(
      ({ dialog }, from) => {
        dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [from] });
        dialog.showMessageBox = () => Promise.resolve({ response: 0, checkboxChecked: false });
        dialog.showMessageBoxSync = () => 0;
      },
      join(backups, backup),
    );
    const closed = third.app.waitForEvent('close', { timeout: 30_000 });
    await chooseMenuItem(third.app, 'restore-library');
    await closed;

    const fourth = await relaunchApp(fresh, outputs);
    try {
      const win4 = await operatorPage(fourth.app);
      await operatorReady(win4);
      await expect(
        win4.getByRole('alert').filter({ hasText: `Library restored from “${backup}”` }),
      ).toBeVisible({ timeout: 30_000 });
      expect(nfc(await fourth.app.evaluate(({ app }) => app.getPath('userData')))).toBe(nfc(fresh));
      await libraryWhole(win4, fresh, presentationId, ids, sources, saved);
      // The fresh folder's own library from before is kept there.
      expect(readdirSync(join(fresh, 'Backups')).some((f) => f.startsWith('Before restore '))).toBe(true);
    } finally {
      await fourth.app.close();
    }
  });
});
