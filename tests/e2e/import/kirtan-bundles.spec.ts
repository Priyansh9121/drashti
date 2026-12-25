import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cocoaRtf, pp6Presentation } from '../../../src/main/import/testing/pp6-fixtures';
import type { Lang } from '../../../src/shared/slides/model';
import {
  type PageGlobals,
  dropFiles,
  importAndGetIds,
  launchApp,
  NO_PLACEHOLDERS,
  openLibrary,
  operatorPage,
  operatorReady,
} from '../helpers/helpers';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { expectFits } from '../helpers/seeing/fit';
import { wordsByLanguage } from '../helpers/seeing/words-by-language';

const KIRTAN = 'Placeholder shared kirtan';

/** Generated silent audio and placeholder words only; no internet or real library is used. */
function silentWav(): Buffer {
  const wav = Buffer.alloc(44 + 16000);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(16000, 40);
  return wav;
}

async function saveBundle(app: ElectronApplication, win: Page, output: string) {
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: path });
  }, output);
  await openLibrary(win);
  await win.getByTestId('kirtan-bundle-export').click();
  const dialog = win.getByTestId('kirtan-bundle-export-dialog');
  await expect(dialog).toBeVisible();
  await expectFits(dialog, 'Kirtan bundle export dialog');
  await expectNoSeriousA11yIssues(win, 'Kirtan bundle export dialog');
  await dialog.getByRole('checkbox', { name: KIRTAN, exact: true }).check();
  await dialog.getByRole('checkbox', { name: 'Include media files', exact: true }).check();
  await dialog.getByRole('button', { name: 'Save bundle…', exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

async function snapshot(win: Page, id: string) {
  const slides = await wordsByLanguage(win, id);
  const details = await win.evaluate(async (pid) => {
    const doc = await (globalThis as PageGlobals).drashti.library.getPresentation(pid);
    if (!doc) throw new Error('Missing placeholder kirtan');
    return {
      name: doc.name,
      width: doc.width,
      height: doc.height,
      details: doc.kirtan
        ? {
            category: doc.kirtan.category,
            kavi: doc.kirtan.kavi,
            raag: doc.kirtan.raag,
            occasions: doc.kirtan.occasions,
            tracks: doc.kirtan.tracks,
          }
        : null,
      arrangements: doc.arrangements.map((a) => ({
        name: a.name,
        groups: a.groupIds.map((id) => doc.groups.find((g) => g.id === id)?.name),
      })),
      selected: doc.arrangements.find((a) => a.id === doc.selectedArrangementId)?.name ?? null,
    };
  }, id);
  return { ...details, slides };
}

/** Lines written on the first slides of a presentation, each in its language, as the slide editor saves them. */
async function writeLines(win: Page, id: string, slides: { lang: Lang; line: string }[][]) {
  await win.evaluate(
    async ({ pid, slides }) => {
      const d = (globalThis as PageGlobals).drashti;
      const opened = await d.library.slidesForEdit(pid);
      if (!opened.ok) throw new Error(opened.message);
      const boxes = opened.doc.groups.flatMap((g) =>
        g.slides.map((s) => s.elements.find((el) => el.kind === 'text')),
      );
      slides.forEach((lines, i) => {
        const box = boxes[i];
        if (box?.kind !== 'text') throw new Error('Missing placeholder words');
        box.runs = lines.map(({ lang, line }, n) => ({
          lang,
          text: n < lines.length - 1 ? `${line}\n` : line,
        }));
        box.text = box.runs.map((run) => run.text).join('');
      });
      const saved = await d.library.saveSlides(pid, opened.doc, opened.stamp);
      if (!saved.ok) throw new Error(saved.message);
    },
    { pid: id, slides },
  );
}

const inEveryLanguage = (english: string): { lang: Lang; line: string }[] => [
  { lang: 'gu', line: 'નમૂના' },
  { lang: 'hi', line: 'नमूना' },
  { lang: 'en', line: english },
  { lang: 'translit', line: 'Namūnā' },
];

test('a chosen kirtan exports from one library and imports into a fresh library with its tracks, details, arrangements and media; re-import updates it while the live show stays put', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'drashti-kirtan-bundle-e2e-'));
  const firstBundle = join(folder, 'Placeholder first.drashti-kirtans');
  const secondBundle = join(folder, 'Placeholder changed.drashti-kirtans');
  const wav = silentWav();
  const sound = join(folder, 'Placeholder silent.wav');
  writeFileSync(sound, wav);
  const kirtan = join(folder, `${KIRTAN}.pro6`);
  const verse = (words: string) => ({ text: [{ rtf: cocoaRtf([[words, 80, [255, 255, 255]]]) }] });
  writeFileSync(
    kirtan,
    pp6Presentation({
      uuid: 'E2E-BUNDLE-PLACEHOLDER',
      ccliAuthor: 'Placeholder poet',
      groups: [
        { name: 'Placeholder verse', uuid: 'BUNDLE-VERSE', slides: [verse('Placeholder verse')] },
        { name: 'Placeholder chorus', uuid: 'BUNDLE-CHORUS', slides: [verse('Placeholder chorus')] },
      ],
      arrangements: [
        { name: 'Placeholder order', groups: ['BUNDLE-VERSE', 'BUNDLE-CHORUS', 'BUNDLE-VERSE'] },
      ],
      selectedArrangement: 0,
    }),
  );
  const source = await launchApp();
  const win = await operatorPage(source.app);
  await operatorReady(win);
  const [audioId] = await importAndGetIds(win, [sound]);
  const [presentationId] = await importAndGetIds(win, [kirtan]);
  const id = await win.evaluate(
    async ({ mediaId, presentationId }) => {
      const d = (globalThis as PageGlobals).drashti;
      const p = await d.library.getPresentation(presentationId);
      if (!p || !mediaId) throw new Error('Missing placeholder seed');
      const saved = await d.kirtans.setDetails(p.id, {
        category: 'Kirtan',
        kavi: 'Placeholder poet',
        raag: 'Placeholder raag',
        occasions: ['Placeholder occasion'],
        audioMediaId: mediaId,
      });
      if (!saved.ok) throw new Error(saved.message);
      return p.id;
    },
    { mediaId: audioId ?? '', presentationId: presentationId ?? '' },
  );
  await writeLines(win, id, ['Placeholder line 1', 'Placeholder line 2'].map(inEveryLanguage));
  const expected = await snapshot(win, id);
  expect(expected.arrangements).toEqual([
    { name: 'Placeholder order', groups: ['Placeholder verse', 'Placeholder chorus', 'Placeholder verse'] },
  ]);
  expect(expected.selected).toBe('Placeholder order');
  expect(expected.details?.tracks).toEqual(expect.arrayContaining(['gu', 'hi', 'en', 'translit']));
  await saveBundle(source.app, win, firstBundle);
  await writeLines(win, id, [inEveryLanguage('Placeholder incoming bundle change')]);
  const changed = await snapshot(win, id);
  await saveBundle(source.app, win, secondBundle);
  await source.app.close();

  const target = await launchApp(NO_PLACEHOLDERS);
  const receiving = await operatorPage(target.app);
  await operatorReady(receiving);
  expect(
    await receiving.evaluate(() => (globalThis as PageGlobals).drashti.library.listPresentations()),
  ).toEqual([]);
  await openLibrary(receiving);
  await dropFiles(receiving, receiving.getByTestId('library-sheet'), [firstBundle]);
  await expect
    .poll(() =>
      receiving.evaluate(
        async () => (await (globalThis as PageGlobals).drashti.library.listPresentations()).length,
      ),
    )
    .toBe(1);
  const receivedId = await receiving.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.library.listPresentations())[0]?.id ?? '',
  );
  expect(receivedId).not.toBe(id);
  expect(await snapshot(receiving, receivedId)).toEqual(expected);
  const media = await receiving.evaluate(async (pid) => {
    const d = (globalThis as PageGlobals).drashti;
    const doc = await d.library.getPresentation(pid);
    return (await d.library.listMedia()).find((m) => m.id === doc?.kirtan?.audioMediaId);
  }, receivedId);
  expect(media).toMatchObject({ name: 'Placeholder silent.wav', missing: false, kind: 'audio' });
  const digest = createHash('sha256').update(wav).digest('hex');
  expect(readFileSync(join(target.userData, 'Media', digest.slice(0, 2), `${digest}.wav`))).toEqual(wav);

  await receiving.evaluate(async (pid) => {
    const result = await (globalThis as PageGlobals).drashti.engine.dispatch({
      type: 'goLive',
      presentationId: pid,
      slideIndex: 0,
    });
    if (!result.ok) throw new Error('Placeholder slide did not go live');
  }, receivedId);
  const live = () =>
    receiving.evaluate(async () => {
      const { state } = await (globalThis as PageGlobals).drashti.engine.snapshot();
      return {
        live: state.live,
        slide: state.layers.slide,
        background: state.layers.background,
        audio: state.layers.audio,
      };
    });
  const before = await live();
  const report = await receiving.evaluate(async (path) => {
    const d = (globalThis as PageGlobals).drashti;
    const imported = await d.library.importPaths([path]);
    if (!imported.ok) throw new Error(imported.message);
    return d.library.getImportReport(imported.run.id);
  }, secondBundle);
  expect(report?.items[0]).toMatchObject({
    format: 'kirtan-bundle',
    outcome: 'replaced',
    target: { id: receivedId },
  });
  expect(await snapshot(receiving, receivedId)).toEqual(changed);
  expect(await live()).toEqual(before);
  expect(
    await receiving.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.library.listPresentations()).length,
    ),
  ).toBe(1);
  await target.app.close();
});
