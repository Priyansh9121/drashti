import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, join } from 'node:path';
import { makeDeckMedia } from '../../../src/main/import/testing/make-deck';
import {
  placeholderDeck,
  placeholderJpegs,
  placeholderPdf,
} from '../../../src/main/import/testing/timing-placeholders';
import { stepCount } from '../../../src/shared/decks/deck';
import { STEPS_LINE } from '../../../src/main/import/work/step-times';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
  sizeSlideEditor,
  slideEditorWindow,
} from '../helpers/helpers';
import { logLines } from '../helpers/log-lines';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * Where a deck's or a PDF's import spends its time, step by step (Session 56): placeholder decks of 6, 30 and 60
 * slides (a third with animations, src/main/import/testing/timing-placeholders.ts) and placeholder PDFs of 10 and
 * 100 pages, each imported into a Drashti of its own, then Edit slides opened on it (where the words and shapes for
 * editing are read). Each import's steps come from Drashti's own log line ("Import steps: …", main/import/
 * step-times.ts), with the import's time as the operator waits for it, and Edit slides' until the first slide's
 * words can be edited; each row is printed and attached, and the table at the end.
 *
 * Only when asked, so it never slows the suite:
 *   DRASHTI_IMPORT_TIMING=1 node_modules/.bin/playwright test tests/e2e/import/import-timing.spec.ts
 * or a manual CI run (the CI workflow, os windows or macos) naming tests/e2e/import/import-timing.spec.ts in its specs.
 * PowerPoint is the tests' stand-in, its movie as big as PowerPoint's own (1080 lines), unless
 * DRASHTI_IMPORT_TIMING_REAL=1: this Mac's own PowerPoint (DRASHTI_IMPORT_TIMING_APP=keynote: Keynote), which opens on
 * the screen for a moment, so only with the owner told first; then only the decks are imported.
 *
 * alpha.28 (the owner, 10 Dec 2026: "when i IMPORT VERY heavy PPT, it takes a lot of time. i want faster"): the same
 * decks again, drawn and played by Drashti's own reading with no app asked at all, as a .pptx now always comes in on a
 * Mac (main/import/decks/deck-converters.ts, ownReadingOnly): the rows named "own reading".
 */

const asked =
  process.env['DRASHTI_IMPORT_TIMING'] === '1' ||
  (process.env['SPECS'] ?? '').includes('import-timing.spec.ts');
test.skip(!asked, 'Only when asked: DRASHTI_IMPORT_TIMING=1, or named in a manual CI run');
const ffmpeg = testFfmpeg();
test.skip(!ffmpeg && !process.env['CI'], 'FFmpeg is not fetched here: run node scripts/fetch-ffmpeg.mjs');
const real = process.env['DRASHTI_IMPORT_TIMING_REAL'] === '1';
const realApp = process.env['DRASHTI_IMPORT_TIMING_APP'] === 'keynote' ? 'keynote' : 'powerpoint';

/** Whether an app of this name is running for this user (a Mac). */
const running = (name: string) =>
  spawnSync('pgrep', ['-x', '-U', String(process.getuid?.() ?? 0), name]).status === 0;

/** The process numbers of PowerPoint and Keynote running for this user now (a Mac). */
const officePids = (): string[] =>
  ['Microsoft PowerPoint', 'Keynote'].flatMap((name) =>
    spawnSync('pgrep', ['-x', '-U', String(process.getuid?.() ?? 0), name], { encoding: 'utf8' })
      .stdout.split('\n')
      .filter((pid) => pid !== '')
      .map((pid) => `${name} ${pid}`),
  );

/*
 * alpha.28 (the lead, 10 Dec ~21:30): the owner's own files, imported in the running built app on a Mac as he imports
 * them (no stand-in, no switch: a .pptx by own reading, a .ppt or a .key by Quick Look), each checked to start neither
 * PowerPoint nor Keynote, and timed like the rows above. Never in Git or CI: the paths come from this computer only,
 *   DRASHTI_IMPORT_TIMING=1 DRASHTI_IMPORT_TIMING_FILES="/path/a.key:/path/b.pptx" node_modules/.bin/playwright test \
 *     tests/e2e/import/import-timing.spec.ts -g "own file"
 */
const OWN_FILES = (process.env['DRASHTI_IMPORT_TIMING_FILES'] ?? '').split(delimiter).filter((f) => f !== '');

// This computer's own apps only when neither is open: the check never works beside anyone's documents.
test.beforeAll(() => {
  if (real && (running('Microsoft PowerPoint') || running('Keynote')))
    throw new Error(
      'Quit PowerPoint and Keynote first: the timing check never works beside anyone’s documents.',
    );
});

interface Placeholder {
  name: string;
  kind: 'deck' | 'pdf';
  count: number;
  /** alpha.28: drawn and played by Drashti's own reading, with no app (and no stand-in) asked. */
  own?: boolean;
}
const PLACEHOLDERS: Placeholder[] = [
  { name: 'Placeholder deck 6', kind: 'deck', count: 6 },
  { name: 'Placeholder deck 30', kind: 'deck', count: 30 },
  { name: 'Placeholder deck 60', kind: 'deck', count: 60 },
  { name: 'Placeholder PDF 10', kind: 'pdf', count: 10 },
  { name: 'Placeholder PDF 100', kind: 'pdf', count: 100 },
  { name: 'Placeholder deck 6 own reading', kind: 'deck', count: 6, own: true },
  { name: 'Placeholder deck 30 own reading', kind: 'deck', count: 30, own: true },
  { name: 'Placeholder deck 60 own reading', kind: 'deck', count: 60, own: true },
];

interface Row {
  name: string;
  how: string;
  slides: number;
  /** The import as the operator waits for it, from asking to the report. */
  importMs: number;
  steps: Record<string, number>;
  /** The file's own time in the import (the log line's). */
  totalMs: number;
  /** From its start until its slides were first in the library (Session 56: a deck's pictures, before its clips). */
  shownMs?: number;
  /** Edit slides, from asking to the first slide's own words being there to edit (not timed for an own file). */
  editMs?: number;
  /**
   * alpha.28 (#9): an own file's slides as they came in: Drashti's own drawing (each with its motion and its effects in
   * all), and pictures.
   */
  drawn?: { own: number; effects: number; pictures: number };
}
const rows: Row[] = [];

/** Each placeholder, made once in a folder of the run's own. */
const made = (() => {
  let dir: string | null = null;
  return (p: Placeholder): string => {
    dir ??= mkdtempSync(join(tmpdir(), 'drashti-e2e-timing-'));
    const file = join(dir, `${p.name}.${p.kind === 'deck' ? 'pptx' : 'pdf'}`);
    if (existsSync(file)) return file;
    if (p.kind === 'deck')
      writeFileSync(file, placeholderDeck(p.count, makeDeckMedia(ffmpeg ?? '', join(dir, 'media'))));
    else writeFileSync(file, placeholderPdf(p.count, placeholderJpegs(ffmpeg ?? '', join(dir, 'pictures'))));
    return file;
  };
})();

interface StepsEntry {
  name: string;
  how: string;
  slides: number;
  steps: Record<string, number>;
  totalMs: number;
  shownMs?: number;
}

/** The file's line among Drashti's log's "Import steps". */
function stepsOf(userData: string, fileName: string): StepsEntry {
  const entry = logLines(userData)
    .filter((l) => l.includes(STEPS_LINE))
    .map((l) => JSON.parse(l.slice(l.indexOf(STEPS_LINE) + STEPS_LINE.length)) as StepsEntry)
    .find((e) => e.name === fileName);
  if (!entry) throw new Error(`No "${STEPS_LINE}" line for ${fileName} in Drashti's log`);
  return entry;
}

const seconds = (ms: number | undefined) => (ms === undefined ? '' : (ms / 1000).toFixed(1));
const STEP_COLUMNS = [
  'original',
  'read',
  'app',
  'timed-copy',
  'app-pdf',
  'movie',
  'app-close',
  'find-steps',
  'cut',
  'deck',
  'pictures',
  'quicklook',
  'write',
];

/** The rows as a table in seconds: a step's column only where any row took time in it. */
function table(all: readonly Row[]): string {
  const columns = STEP_COLUMNS.filter((c) => all.some((r) => r.steps[c] !== undefined));
  const head = [
    'placeholder',
    'how',
    'slides',
    ...columns,
    'file total',
    'slides show',
    'import (waited)',
    'Edit slides',
  ];
  const lines = [
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...all.map(
      (r) =>
        `| ${[
          r.name,
          r.how,
          String(r.slides),
          ...columns.map((c) => seconds(r.steps[c])),
          seconds(r.totalMs),
          seconds(r.shownMs),
          seconds(r.importMs),
          seconds(r.editMs),
        ].join(' | ')} |`,
    ),
  ];
  return lines.join('\n');
}

test.afterAll(() => {
  if (rows.length === 0) return;
  const how = real
    ? `this computer's own ${realApp === 'keynote' ? 'Keynote' : 'PowerPoint'}`
    : 'the stand-in';
  console.log(`Import timing on ${process.platform} with ${how} (seconds):\n${table(rows)}`);
});

for (const file of OWN_FILES) {
  const fileName = basename(file);
  test(`timing: own file ${fileName}`, async () => {
    test.setTimeout(40 * 60_000);
    const before = officePids();
    const { app, userData } = await launchApp({});
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const from = Date.now();
      const item = await win.evaluate(async (path) => {
        const d = (globalThis as PageGlobals).drashti;
        const result = await d.library.importPaths([path]);
        if (!result.ok) return { id: '', said: result.message };
        const report = await d.library.getImportReport(result.run.id);
        const it = report?.items.find((i) => i.sourcePath === path);
        const doc = it?.target ? await d.library.getPresentation(it.target.id) : null;
        const slides = (doc?.groups ?? []).flatMap((g) => g.slides.map((s) => s.slide));
        const own = slides.filter((s) => s.deck?.motion && s.deck.steps.length === 0);
        return {
          id: it?.target?.id ?? '',
          said: JSON.stringify({ outcome: it?.outcome, message: it?.message }),
          drawn: {
            own: own.length,
            effects: own.reduce((sum, s) => sum + (s.deck?.motion?.effects.length ?? 0), 0),
            pictures: slides.length - own.length,
          },
        };
      }, file);
      const importMs = Date.now() - from;
      expect(
        officePids().filter((pid) => !before.includes(pid)),
        'PowerPoint or Keynote started',
      ).toEqual([]);
      expect(item.id, `${fileName} came in: ${item.said}`).not.toBe('');
      if (['fixture-key-motion.key', 'fixture-key-selfplay.key'].includes(fileName)) {
        const doc = await win.evaluate(
          (id) => (globalThis as PageGlobals).drashti.library.getPresentation(id),
          item.id,
        );
        if (!doc) throw new Error('The imported Keynote deck is missing.');
        const slides = doc.groups.flatMap((group) => group.slides);
        expect(slides).toHaveLength(5);
        const [first, second, third] = slides.map((row) => row.slide);
        const movie = (slide: typeof first) => slide?.deck?.media.find((media) => media.kind === 'video');
        const firstMovie = movie(first);
        const thirdMovie = movie(third);
        if (!firstMovie || !thirdMovie) throw new Error('The imported Keynote movies are missing.');
        const selfPlaying = fileName === 'fixture-key-selfplay.key';
        expect(movie(first)?.start).toEqual(
          selfPlaying ? { step: 0, offsetMs: 2000 } : { step: 1, offsetMs: 0 },
        );
        expect(movie(second)?.start).toEqual({ step: 0, offsetMs: 0 });
        expect(second?.deck?.media).toContainEqual(
          expect.objectContaining({ kind: 'audio', acrossSlides: 999, start: { step: 0, offsetMs: 0 } }),
        );
        expect(first && stepCount(first.deck)).toBe(selfPlaying ? 1 : 2);
        expect(movie(third)?.start).toMatchObject({ step: selfPlaying ? 0 : 4 });
        if (selfPlaying) {
          const start = thirdMovie.start;
          expect(start).toHaveProperty('offsetMs', expect.any(Number));
          expect('offsetMs' in start ? start.offsetMs : -1).toBeGreaterThanOrEqual(8000);
        } else expect(third && stepCount(third.deck)).toBe(6);
        expect(slides[0]?.cues).toContainEqual(
          expect.objectContaining({ kind: 'audio', acrossSlides: 999, loop: true }),
        );
        const playback = await win.evaluate(
          async ({ id, clicks, mediaId }) => {
            const d = (globalThis as PageGlobals).drashti;
            const result = await d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex: 0 });
            if (!result.ok) throw new Error(JSON.stringify(result));
            const before = (await d.engine.snapshot()).state.layers.slide;
            const seeks = [before?.seeks?.[mediaId]];
            for (let k = 0; k < clicks; k++) {
              const next = await d.engine.dispatch({ type: 'next' });
              if (!next.ok) throw new Error(JSON.stringify(next));
              seeks.push((await d.engine.snapshot()).state.layers.slide?.seeks?.[mediaId]);
            }
            await d.engine.dispatch({ type: 'clearAll' });
            return seeks;
          },
          { id: item.id, clicks: selfPlaying ? 0 : 1, mediaId: firstMovie.mediaId },
        );
        if (selfPlaying) {
          expect(playback[0]).toMatchObject({ at: expect.any(Number), toMs: 0 });
          expect(playback[0]).not.toHaveProperty('waiting', true);
        } else {
          expect(playback[0]).toMatchObject({ paused: true, waiting: true });
          expect(playback[1]).toMatchObject({ at: expect.any(Number), toMs: 0 });
          expect(playback[1]?.waiting).not.toBe(true);
          expect(playback[1]?.paused).not.toBe(true);
        }
      }
      const steps = stepsOf(userData, fileName);
      const row: Row = { ...steps, importMs, drawn: item.drawn };
      rows.push(row);
      console.log(JSON.stringify(row));
    } finally {
      await app.close();
    }
  });
}

for (const p of PLACEHOLDERS.filter((x) => !real || x.kind === 'deck')) {
  test(`timing: ${p.name}`, async () => {
    test.setTimeout(40 * 60_000);
    const file = made(p);
    const fileName = file.split(/[\\/]/u).pop() ?? '';
    // Own reading: as if no Keynote or PowerPoint were here, the way a .pptx comes in on a Mac whatever is installed.
    const env: Record<string, string> = p.own
      ? { DRASHTI_TEST_NO_CONVERTER: '1' }
      : real
        ? { DRASHTI_TEST_DECK_APPS: realApp }
        : {
            DRASHTI_TEST_DECK_BAKER: '1',
            DRASHTI_TEST_DECK_CONVERTER: '1',
            DRASHTI_TEST_DECK_BAKER_LINES: '1080',
          };
    const { app, userData } = await launchApp(env);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const from = Date.now();
      const [id = ''] = await importAndGetIds(win, [file]);
      const importMs = Date.now() - from;
      expect(id, `${p.name} came in`).not.toBe('');
      const steps = stepsOf(userData, fileName);
      // Edit slides on it: the words and shapes for editing are read as it opens.
      await openLibrary(win);
      await win
        .getByTestId('presentation-list')
        .getByTestId('presentation-row')
        .filter({ hasText: p.name })
        .click();
      const editFrom = Date.now();
      await win.getByTestId('edit-slides').click();
      const { ed, editor } = await slideEditorWindow(app);
      await expect(
        editor
          .getByTestId('editor-slide')
          .locator('[data-element]')
          .filter({ hasText: '1. Velora tamsin orvel' }),
      ).toBeVisible({ timeout: 10 * 60_000 });
      const editMs = Date.now() - editFrom;
      if (p.kind === 'pdf' && p.count === 100) {
        await sizeSlideEditor(app, ed, { width: 1024, height: 645 });
        // While something is up the pages wait, and their chip with them (Session 58: PD-2's words and PD-3's size
        // read while it holds); once the screens are cleared, the reading carries on by itself.
        const dispatch = (command: unknown) =>
          win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);
        await dispatch({ type: 'goLive', presentationId: id, slideIndex: 0 });
        const last = editor.getByTestId('editor-slide-thumb').last();
        await expect(last).toHaveAttribute('data-source-preparing', 'true');
        const reads = 'nothing is up and the stream is neither on air nor recording';
        await expect(last).toHaveAccessibleName(new RegExp(`, preparing when ${reads}$`, 'u'));
        await last.click();
        await expect(editor.getByText('Preparing…', { exact: true })).toBeVisible();
        const chip = editor.getByRole('status').filter({ hasText: 'Preparing…' });
        await expect(chip).toHaveText(`Preparing… Reading continues when ${reads}.`);
        // A chip in the slide's top-left corner at 1024 × 645: at most 24rem wide, never a bar across the slide's top.
        const chipBox = await chip.boundingBox();
        const slideBox = await editor.getByTestId('editor-slide').boundingBox();
        console.log(
          `The Preparing chip at 1024 × 645: ${JSON.stringify({ chip: chipBox, slide: slideBox })}`,
        );
        expect(chipBox?.width ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(384.5);
        await dispatch({ type: 'clearLayer', layer: 'slide' });
        await expect(
          editor.getByTestId('editor-slide').locator('[data-element]').filter({ hasText: '100.' }),
        ).toBeVisible({ timeout: 30_000 });
        await expect(last).not.toHaveAttribute('data-source-preparing', 'true');
      }
      const row: Row = { ...steps, name: p.name, importMs, editMs };
      rows.push(row);
      console.log(`Import timing: ${JSON.stringify(row)}`);
      await test.info().attach('import-timing', {
        body: Buffer.from(JSON.stringify(row, null, 2)),
        contentType: 'application/json',
      });
    } finally {
      await app.close();
    }
  });
}
