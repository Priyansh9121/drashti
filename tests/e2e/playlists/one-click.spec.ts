import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeTestPdf } from '../../../src/main/import/testing/make-pdf';
import { makeTestPptx } from '../../../src/main/import/testing/make-pptx';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import type { PageGlobals } from '../helpers/helpers';
import {
  chooseMenuItem,
  holdStill,
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
} from '../helpers/helpers';
import { mouseDrag } from '../helpers/mouse-drag';
import { pEvidenceWanted, pHostLine } from '../helpers/p-evidence';
import { makeTestImage, makeTestTone, makeTestVideo } from '../helpers/shows/test-media';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * One click puts it live (Session 54, F2; the owner: "1 click means its live. only the pdf/pptx open into the
 * middle"): in Pro Mode's open playlist, one click on a video, a picture or a sound puts it on the screens at
 * once, and Enter on its card does the same; a double click puts it up once and never starts it again;
 * Cmd/Ctrl-click and Shift-click only mark, right-click opens the card's menu. Since Session 55 (Part 4) a PDF's and a
 * deck's slides are rows under their names in the playlist itself (the slides area under it went), which a click on
 * the name folds. Simple Mode keeps its Next. In CI's window, 1024 × 645. Placeholder files only, made here.
 */

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

const VIDEO = 'Placeholder clip';
const PICTURE = 'Placeholder backdrop';
const SOUND = 'Placeholder tone';
const PDF = 'Placeholder notices';
const DECK = 'Placeholder katha';

const state = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);

/** What is up from the playlist, as the engine has it: the item, the background's file and start, the sound's. */
async function up(win: Page) {
  const s = await state(win);
  const bg = s.layers.background;
  return {
    item: s.live.playlist?.itemId ?? null,
    background: bg?.kind === 'media' ? bg.mediaId : null,
    startedAt: bg?.kind === 'media' ? bg.startedAt : null,
    sound: s.layers.audio?.mediaId ?? null,
  };
}

interface Show {
  app: ElectronApplication;
  win: Page;
  playlistId: string;
  /** The playlist's items, by name, and the files and presentations they play. */
  items: Record<string, string>;
  ids: Record<string, string>;
}

/** A playlist of a video, a picture, a sound, a PDF and a deck, open in CI's window. */
async function start(): Promise<Show> {
  // The stand-in saves a .pptx as PDF, as PowerPoint would (CI's computers have no PowerPoint).
  const { app } = await launchApp({ DRASHTI_TEST_DECK_CONVERTER: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-one-click-'));
  const pdf = join(dir, `${PDF}.pdf`);
  writeFileSync(
    pdf,
    makeTestPdf([
      { width: 960, height: 540, color: [30, 58, 138], text: 'Placeholder page one' },
      { width: 960, height: 540, color: [20, 83, 45], text: 'Placeholder page two' },
    ]),
  );
  const deck = join(dir, `${DECK}.pptx`);
  writeFileSync(
    deck,
    makeTestPptx([
      { color: '581C87', text: 'Placeholder slide one' },
      { color: '7C2D12', text: 'Placeholder slide two' },
    ]),
  );
  const files = [
    // Longer than the steps before its double click (P11, rc1's full native #1: on a CI Mac at load 10, 12 s passed
    // between its start and the double click, so the 4 s video had ended and was started again, by design).
    await makeTestVideo(win, join(dir, `${VIDEO}.webm`), { seconds: 30 }),
    await makeTestImage(win, join(dir, `${PICTURE}.png`), { color: '#1e3a8a' }),
    // Longer than the test, so it plays throughout.
    makeTestTone(join(dir, `${SOUND}.wav`), { seconds: 30 }),
    pdf,
    deck,
  ];
  const [video = '', picture = '', sound = '', pdfId = '', deckId = ''] = await importAndGetIds(win, files);
  expect(
    [video, picture, sound, pdfId, deckId].every((id) => id !== ''),
    'every file imported',
  ).toBe(true);
  const made = await win.evaluate(
    async (adding) => {
      const d = (globalThis as PageGlobals).drashti;
      const list = await d.playlists.create('Placeholder one click', null, false);
      if (!list.ok) throw new Error(list.message);
      const added = await d.playlists.addItems(list.ids[0] ?? '', null, [
        { kind: 'media', mediaId: adding.video },
        { kind: 'media', mediaId: adding.picture },
        { kind: 'media', mediaId: adding.sound },
        { kind: 'presentation', presentationId: adding.pdfId },
        { kind: 'presentation', presentationId: adding.deckId },
      ]);
      if (!added.ok) throw new Error(added.message);
      return { playlistId: list.ids[0] ?? '', ids: added.ids };
    },
    { video, picture, sound, pdfId, deckId },
  );
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder one click' }).click();
  await expect(win.getByTestId('open-playlist').getByTestId('playlist-item')).toHaveCount(5);
  const [videoItem = '', pictureItem = '', soundItem = '', pdfItem = '', deckItem = ''] = made.ids;
  return {
    app,
    win,
    playlistId: made.playlistId,
    items: {
      [VIDEO]: videoItem,
      [PICTURE]: pictureItem,
      [SOUND]: soundItem,
      [PDF]: pdfItem,
      [DECK]: deckItem,
    },
    ids: { [VIDEO]: video, [PICTURE]: picture, [SOUND]: sound, [PDF]: pdfId, [DECK]: deckId },
  };
}

const card = (win: Page, name: string) =>
  win.getByTestId('open-playlist').getByTestId('playlist-item').filter({ hasText: name });

/** The playlist's items in their order, as kept. */
const order = (win: Page, playlistId: string) =>
  win.evaluate(
    async (id) => (await (globalThis as PageGlobals).drashti.playlists.items(id)).map((i) => i.id),
    playlistId,
  );

test('one click on a playlist’s video, picture or sound puts it up at once; a double click once, never from the start again; Enter the same', async () => {
  test.setTimeout(180_000);
  pHostLine('P11'); // P_EVIDENCE_V1 host line (p-evidence.ts): the runner as this test starts.
  const { app, win, items, ids } = await start();
  expect((await up(win)).item).toBeNull();

  // One click on the video: up at once as the background, its card LIVE, and the middle shows it.
  await card(win, VIDEO).click();
  await expect.poll(async () => (await up(win)).item).toBe(items[VIDEO]);
  expect((await up(win)).background).toBe(ids[VIDEO]);
  await expect(card(win, VIDEO)).toHaveAttribute('data-live', 'true');
  // Chosen as the playlist's item (Session 55: the middle has no view of its own for it any more).
  await expect(card(win, VIDEO)).toHaveAttribute('aria-current', 'true');

  // A double click on it as it plays: it carries on, never from the start again.
  const playing = (await up(win)).startedAt;
  expect(playing).not.toBeNull();
  await letTimePass(win, 600, 'the video plays a moment before the double click');
  // P_EVIDENCE_V1 (P11, native-fail8): this test only (p-evidence.ts), what up() held at the check that failed.
  const p11 = pEvidenceWanted() ? observeP11(playing, items[VIDEO], ids[VIDEO]) : null;
  await card(win, VIDEO).dblclick();
  try {
    await holdStill(
      async () => {
        const now = await up(win);
        p11?.check(now);
        return now.item === items[VIDEO] && now.startedAt === playing;
      },
      1500,
      'a double click on the video up never puts it up again or starts it again',
    );
  } finally {
    p11?.finish();
  }

  // A double click on the picture: up once, in the video's place.
  await card(win, PICTURE).dblclick();
  await expect.poll(async () => (await up(win)).background).toBe(ids[PICTURE]);
  const shown = await up(win);
  expect(shown.item).toBe(items[PICTURE]);
  await holdStill(
    async () => (await up(win)).startedAt === shown.startedAt,
    1500,
    'the second click of the double click puts nothing up again',
  );

  // Enter on the sound's card: it plays, and the picture stays up.
  await card(win, SOUND).focus();
  await win.keyboard.press('Enter');
  await expect.poll(async () => (await up(win)).sound).toBe(ids[SOUND]);
  expect(await up(win)).toMatchObject({ item: items[SOUND], background: ids[PICTURE] });
  await expectNoSeriousA11yIssues(win, 'the open playlist, a sound and a picture put up with one click');
  const before = await up(win);
  const unchanged = async () => JSON.stringify(await up(win)) === JSON.stringify(before);

  // Cmd-click (Ctrl-click on Windows) and Shift-click only mark: nothing else goes up.
  await card(win, VIDEO).click({ modifiers: [mod] });
  await expect(card(win, VIDEO)).toHaveAttribute('data-marked', 'true');
  await card(win, PICTURE).click({ modifiers: ['Shift'] });
  await expect(card(win, PICTURE)).toHaveAttribute('data-marked', 'true');
  await expect(card(win, VIDEO)).toHaveAttribute('data-marked', 'true');
  await holdStill(unchanged, 1000, 'a Cmd/Ctrl-click and a Shift-click put nothing up');

  // Right-click opens the card's menu (Session 55: the one right-click menu, its Edit video…), putting nothing up.
  await card(win, VIDEO).click({ button: 'right' });
  await expect(win.getByRole('menuitem', { name: 'Edit video…' })).toBeVisible();
  await win.keyboard.press('Escape');
  await expect(win.getByRole('menuitem', { name: 'Edit video…' })).toHaveCount(0);
  await holdStill(unchanged, 1000, 'a right-click puts nothing up');

  // A PDF's and a deck's slides are rows under their names (Session 55); a click on the name folds them, Enter on it
  // opens them again: nothing else goes up.
  const slidesOf = (name: string) =>
    win
      .getByTestId('open-playlist')
      .locator(`[data-item-row="${items[name] ?? ''}"]`)
      .getByTestId('slide-thumb');
  await expect(slidesOf(PDF)).toHaveCount(2);
  await expect(slidesOf(DECK)).toHaveCount(2);
  await card(win, PDF).click();
  await expect(card(win, PDF)).toHaveAttribute('aria-expanded', 'false');
  await expect(slidesOf(PDF)).toHaveCount(0);
  await card(win, PDF).focus();
  await win.keyboard.press('Enter');
  await expect(slidesOf(PDF)).toHaveCount(2);
  await holdStill(
    unchanged,
    1000,
    'a PDF’s and a deck’s names fold and open their slides and put nothing up',
  );
  expect(ids[PDF]).not.toBe('');
  await app.close();
});

test('Simple Mode keeps its Next: it starts the playlist and goes on through it, the video, then the picture', async () => {
  test.setTimeout(180_000);
  const { app, win, items } = await start();
  // The playlist open in Pro Mode is Simple Mode's one playlist (Session 55, Part 18).
  await chooseMenuItem(app, 'switch-mode');
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await expect(win.getByTestId('simple-mode').getByTestId('playlist-item')).toHaveCount(5);
  await win.keyboard.press('ArrowRight');
  await expect.poll(async () => (await up(win)).item).toBe(items[VIDEO]);
  await win.keyboard.press('ArrowRight');
  await expect.poll(async () => (await up(win)).item).toBe(items[PICTURE]);
  await expectNoSeriousA11yIssues(win, 'Simple Mode, a picture up from the playlist');
  await app.close();
});

test('a double click on the card under the chosen one never lands on its Up or Down: the running order stays', async () => {
  test.setTimeout(180_000);
  const { app, win, playlistId, items, ids } = await start();
  const before = [VIDEO, PICTURE, SOUND, PDF, DECK].map((name) => items[name]);
  const kept = async () => JSON.stringify(await order(win, playlistId)) === JSON.stringify(before);
  /** A double click near a card's bottom right corner, where Up and Down come under it once it is chosen. */
  const doubleClickLow = async (name: string) => {
    const box = await card(win, name).boundingBox();
    if (!box) throw new Error(`the card of ${name} is not in view`);
    await card(win, name).dblclick({ position: { x: box.width - 24, y: box.height - 6 } });
  };

  // The sound chosen (only marked, with Cmd/Ctrl): its Up and Down under it, over the PDF's card.
  await card(win, SOUND).click({ modifiers: [mod] });
  await expect(win.getByTestId('open-playlist').getByTestId('playlist-item-moves')).toBeVisible();
  // The first click chooses the PDF: the sound's Up and Down go, the PDF's card moves up under the pointer and
  // its own come under it, where the second click lands. Its slides fold under its name (Session 55, once: the
  // second click does nothing more); nothing moves.
  await doubleClickLow(PDF);
  await expect(card(win, PDF)).toHaveAttribute('aria-expanded', 'false');
  await holdStill(kept, 1500, 'a double click’s second click never moves the PDF');

  // The same over the picture, under the video chosen alone: up once, and nothing moves. The PDF is let go first
  // (Cmd/Ctrl-click), so no bar of chosen items shows and goes with the first click, and the second lands on the
  // picture's own Up and Down, as the PDF's did (QA23-ROWDEL-1: it fell on the sound's trash).
  await card(win, PDF).click({ modifiers: [mod] });
  await expect(card(win, PDF)).toHaveAttribute('aria-pressed', 'false');
  await card(win, VIDEO).click({ modifiers: [mod] });
  await expect(win.getByTestId('open-playlist').getByTestId('chosen-bar')).toHaveCount(0);
  await doubleClickLow(PICTURE);
  await expect.poll(async () => (await up(win)).background).toBe(ids[PICTURE]);
  await holdStill(kept, 1500, 'a double click’s second click never moves the picture');
  await app.close();
});

test('a row’s trash pressed as soon as the mouse is on the row, in a window with its hands full: the row comes out, and nothing goes up', async () => {
  test.setTimeout(180_000);
  const { app, win, playlistId, items } = await start();
  const trash = win
    .getByTestId('open-playlist')
    .locator(`[data-item-row="${items[PICTURE] ?? ''}"]`)
    .getByTestId('row-delete');
  await card(win, PICTURE).hover();
  await expect(trash).toBeVisible();
  const box = await trash.boundingBox();
  if (!box) throw new Error('the picture’s trash is not in view');
  await win.getByTestId('playlist-title').hover();
  await expect(trash).toHaveCount(0);
  // The window is busy for a moment; the mouse comes and presses meanwhile, and all of it is heard in one go after.
  await win.evaluate(() => {
    setTimeout(() => {
      const till = performance.now() + 1200;
      while (performance.now() < till);
    }, 50);
  });
  await letTimePass(win, 200, 'the window is busy by then');
  await Promise.all([
    win.mouse.move(box.x + box.width / 2, box.y + box.height / 2),
    win.mouse.down(),
    win.mouse.up(),
  ]);
  await expect
    .poll(() => order(win, playlistId))
    .toEqual([VIDEO, SOUND, PDF, DECK].map((name) => items[name]));
  expect(await up(win)).toMatchObject({ item: null, background: null });
  await app.close();
});

test('a double click on a row’s trash takes out that row only, as one click does: the row that moves up under the pointer stays', async () => {
  test.setTimeout(180_000);
  const { app, win, playlistId, items } = await start();
  const trash = (name: string) =>
    win
      .getByTestId('open-playlist')
      .locator(`[data-item-row="${items[name] ?? ''}"]`)
      .getByTestId('row-delete');
  const left = [VIDEO, SOUND, PDF, DECK].map((name) => items[name]);

  // Nothing up and nothing chosen: the picture's trash shows as the pointer is over its row.
  await card(win, PICTURE).hover();
  await expect(trash(PICTURE)).toBeVisible();
  const box = await trash(PICTURE).boundingBox();
  if (!box) throw new Error('the picture’s trash is not in view');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await win.mouse.move(x, y);
  // The double click's first click: the picture comes out at once, with no question, as one click does.
  await win.mouse.down({ clickCount: 1 });
  await win.mouse.up({ clickCount: 1 });
  await expect.poll(() => order(win, playlistId)).toEqual(left);
  // The row's label is the file's name in Media.
  const removed = `Removed “${PICTURE}.png” from “Placeholder one click”`;
  await expect(win.getByTestId('undo-removal')).toContainText(removed);
  // The sound's row has moved up into its place, and its trash shows under the pointer (moved a pixel, as a
  // hand does) ...
  await win.mouse.move(x, y + 1);
  await expect(trash(SOUND)).toBeVisible();
  // ... where the second click lands (QA23-ROWDEL-1: it took the sound out too, with no question).
  await win.mouse.down({ clickCount: 2 });
  await win.mouse.up({ clickCount: 2 });
  await holdStill(
    async () => JSON.stringify(await order(win, playlistId)) === JSON.stringify(left),
    1500,
    'a double click’s second click takes out no other row',
  );
  await expect(win.getByRole('alertdialog')).toHaveCount(0);
  // One removal, the picture's: the Undo notice still names it, not the sound.
  await expect(win.getByTestId('undo-removal')).toContainText(removed);
  await expect(trash(SOUND)).toBeVisible();
  await app.close();
});

test('dragging a video’s or a picture’s card moves it and puts nothing up', async () => {
  test.setTimeout(180_000);
  const { app, win, playlistId, items } = await start();
  const nothingUp = { item: null, background: null, startedAt: null, sound: null };
  // The picture to the top, over the video; then the video under the sound.
  await mouseDrag(win, card(win, PICTURE), card(win, VIDEO), 'top');
  await expect
    .poll(() => order(win, playlistId))
    .toEqual([PICTURE, VIDEO, SOUND, PDF, DECK].map((name) => items[name]));
  expect(await up(win)).toEqual(nothingUp);
  await mouseDrag(win, card(win, VIDEO), card(win, SOUND), 'bottom');
  await expect
    .poll(() => order(win, playlistId))
    .toEqual([PICTURE, SOUND, VIDEO, PDF, DECK].map((name) => items[name]));
  await holdStill(
    async () => JSON.stringify(await up(win)) === JSON.stringify(nothingUp),
    1000,
    'a drag puts nothing up',
  );
  await app.close();
});

// ---- P_EVIDENCE_V1 (native-fail8, 8 Dec 2026): passive evidence for a held P group, never a verdict ----
// On CI, for the asking test only, in a full run or a selection naming it (p-evidence.ts): one line an attempt, of
// values only (no paths, no names, no ids), under 2 KB, kept by the bounded reader's P_EVIDENCE_V1 token. It notes
// what the test reads anyway: no Main call, page action, timer or wait; nothing here throws into the test or changes
// what it checks.

function pEvidenceLine(group: string, values: Record<string, unknown>): void {
  try {
    const head = { group, attempt: test.info().retry };
    let line = `P_EVIDENCE_V1 ${JSON.stringify({ ...head, ...values })}`;
    const bytes = Buffer.byteLength(line, 'utf8');
    if (bytes >= 2000) line = `P_EVIDENCE_V1 ${JSON.stringify({ ...head, incomplete: true, bytes })}`;
    console.log(line);
  } catch {
    /* Evidence never changes the test. */
  }
}

/**
 * P11 (one-click:146, its hold after the double click on the video failing at once): the first check that did not
 * hold, as what up() read there. Each of item and background is the expected one, null or another; startedAt as ms
 * from the one before the double click (0 for the same), and from the double click itself (a new start there reads
 * about 0 or more; an old one moved a little reads about -600 or less); ms into the hold; the checks made.
 */
function observeP11(
  playing: number | null,
  item: string | undefined,
  background: string | undefined,
): { check(now: Awaited<ReturnType<typeof up>>): void; finish(): void } {
  const clickedAt = Date.now();
  let checks = 0;
  let errors = 0;
  let first: Record<string, unknown> | null = null;
  const kind = (value: string | null, expected: string | undefined) =>
    value === null ? 'null' : value === expected ? 'expected' : 'other';
  return {
    check(now) {
      try {
        checks++;
        if (first !== null || (now.item === item && now.startedAt === playing)) return;
        first = {
          ms: Date.now() - clickedAt,
          item: kind(now.item, item),
          background: kind(now.background, background),
          startedAtFromBefore: now.startedAt === null || playing === null ? null : now.startedAt - playing,
          startedAtFromClick: now.startedAt === null ? null : now.startedAt - clickedAt,
          sound: now.sound !== null,
        };
      } catch {
        errors++;
      }
    },
    finish() {
      pEvidenceLine('P11', { checks, first, errors });
    },
  };
}
