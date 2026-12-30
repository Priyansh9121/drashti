import { DEFAULT_DARK } from '../helpers/seeing/approved-appearance-axis';
import {
  dressed,
  folder,
  madeUp,
  only,
  part,
  placeholderShow,
  says,
  shot,
  takesPictures,
  VERSION,
  VERSION_BEFORE,
} from '../helpers/shows/pictures';
import { makeScene, type Scene } from '../helpers/shows/scenery';
import { editorClosed, openEditor, openToolPanel } from '../helpers/seeing/tool-window';
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../src/shared/lower-thirds/lower-thirds';
import type { PageGlobals } from '../helpers/helpers';
import { helpOn } from '../helpers/help';
import { expectLiveWords } from '../helpers/seeing/live-words';
import { logLines } from '../helpers/log-lines';
import {
  apiCall,
  device,
  networkOn,
  NETWORK_ENV,
  pairByQr,
  pairingCode,
  pairToken,
  TABLET,
} from '../helpers/shows/devices';
import { CHAT_API } from '../../../src/shared/phones/chat';
import {
  chooseMenuItem,
  closeLibrary,
  closePlaylistIfOpen,
  dropFiles,
  importAndGetIds,
  launchApp,
  letTimePass,
  lockPage,
  openLibrary,
  LIVE_SECTIONS,
  openSection,
  operatorPage,
  operatorReady,
  outputPage,
  outputPages,
  outputReady,
  setUpScreen,
  showExtras,
  sizeSlideEditor,
  slideEditorClosed,
  slideEditorWindow,
  slidesOf,
  editorGroup,
  videoMiddle,
  windowShowing,
  leaveSlideEditor,
  typeTime,
} from '../helpers/helpers';
import {
  answerAgain,
  closedWatch,
  moveListClock,
  ownerCall,
  PLACEHOLDER_PERSON,
  pressLink,
  revoke,
  stopAnswering,
} from '../helpers/access';
import { callBody, COMPUTERS, PEOPLE, placeholderComputer } from '../../access-core';
import { KIRTAN, NOTE_ONE, NOTE_TWO, PICTURE, PLAYLIST, WELCOME } from '../helpers/shows/placeholder-show';
import { googleStandIn, STANDIN_CLIENT_ID, STANDIN_CLIENT_SECRET } from '../../youtube-standin';
import { freePort, rtmpListener, TEST_KEY, testFfmpeg } from '../helpers/shows/stream-helpers';
import { makeTestTone } from '../helpers/shows/test-media';
import { launchMain, launchNode, nodeCode, nodeView, pairNode, typePairing } from '../helpers/shows/nodes';
import { releaseServer } from '../helpers/shows/release-server';
import {
  DECK_HEIGHT,
  DECK_WIDTH,
  makeTestDeck,
  placeholderDeckMedia,
  type TestDeckSlide,
} from '../../../src/main/import/testing/make-deck';
import { makeTestPdf } from '../../../src/main/import/testing/make-pdf';
import { makeTestPptx } from '../../../src/main/import/testing/make-pptx';
import { addTestPptxShadow } from '../../../src/main/import/testing/pptx-shadow';
import { makeZip } from '../../../src/main/import/testing/zip-writer';
import { dropboxStandIn, folderLink } from '../helpers/shows/dropbox-stand-in';
import { expectPhoneRefuses } from '../helpers/shows/phone-refuses';
import { PDF_ENV, phoneAsks, placeholderPdf, playlistOf } from '../helpers/shows/pro-phone';
import { linkFinished, linkView, pasteLink } from '../helpers/shows/paste-link';
import { closePipWindow, openPipWindow } from '../pip/pip-window';
import { cutOff, liveColumnToTop, sizeOperatorWindow } from '../helpers/seeing/window-size';
import { choosePreviewSize, chooseView } from '../helpers/seeing/playlist-view';
import { openChatSection } from '../chat/chat-people';
import { chooseInPanel, ENGLISH, openPanel, rowAction, writeFlows } from '../sabha-flow/sabha-flow';
import { openMore } from '../helpers/menu-more';

/*
 * The screenshots in docs/screenshots/, with placeholder content only. Taken
 * on request, not in every CI run (the pictures depend on the computer's
 * fonts and displays): a manual CI run on a macOS runner keeps them as an
 * artifact,
 *
 *   gh workflow run CI --ref <branch> -f os=macos -f screenshots=true
 *
 * or on any Mac, hidden and muted, after pnpm build,
 *
 *   CI=1 DRASHTI_E2E_QUIET=1 DRASHTI_SCREENSHOTS=1 node_modules/.bin/playwright test tests/e2e/screenshots
 *
 * (screenshots-pdf.spec.ts with it: an imported PDF's; pictures.ts has the switches). They are kept at CSS pixel size.
 */

takesPictures();

/** Simple Mode's button in the header (as the time bar's specs find it since Session 54). */
const simpleModeButton = (win: Page) =>
  win.getByTestId('app-header').getByRole('button', { name: 'Simple Mode', exact: true });

/** The placeholder sabha running: the kirtan's verse live, a message on the screens and a timer going. */
async function running(win: Page, plain = false) {
  const show = await placeholderShow(win, { plain });
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  // Its slides are rows under its name (Session 55).
  await slidesOf(win, KIRTAN).nth(1).click();
  // Exactly Start: Countdown to the start… (Session 55) is in the panel too. Timers and Messages opened first, as the
  // operator would (alpha.22: every section under LIVE is folded at the start).
  await openToolPanel(win, 'timers');
  await win.getByTestId('timers').getByRole('button', { name: 'Start', exact: true }).click();
  await openToolPanel(win, 'messages');
  await win.getByTestId('messages').getByRole('textbox', { name: 'plate' }).fill('12');
  await win.getByTestId('messages').getByRole('button', { name: 'Show' }).click();
  await expect(win.getByTestId('live-text')).toContainText('slide 2 of 5');
  // The pointer off every button: in the top bar, where nothing is.
  await win.mouse.move(700, 2);
  return show;
}

/**
 * Edit slides at the slide on the screens, the kirtan's verse in `running`: a double click on its row in the open
 * playlist (Session 55, Part 4: the slides area and its Edit slides button went; the double click's first click
 * leaves the slide up as it is). The editor opens at that slide.
 */
async function editLiveSlide(app: ElectronApplication, win: Page) {
  const row = slidesOf(win, KIRTAN).nth(1);
  await expect(row).toHaveAttribute('aria-current', 'true');
  await row.dblclick();
  // Its own window (Session 55, Part 17a), the show going on in the operator window.
  const opened = await slideEditorWindow(app);
  await expect(win.getByTestId('live-text')).toContainText('slide 2 of 5');
  return opened;
}

/** The open playlist alone, without the round key on the edge before it, half of which would be in its picture. */
async function centre(win: Page, name: string) {
  const key = win.getByTestId('left-fold');
  await key.evaluate((el) => (el.style.visibility = 'hidden'));
  await part(win, name, [win.getByTestId('centre-playlist')], 3);
  await key.evaluate((el) => (el.style.visibility = ''));
}

test('the first start: the welcome, the practice show and the three steps (Session 26g)', async () => {
  // As a person meets it (Session 50): a new library without the tests' placeholder presentations, so the
  // middle behind the welcome has nothing chosen.
  const { app } = await launchApp({ DRASHTI_TEST_NO_WIZARD: '0', DRASHTI_TEST_SEED_PLACEHOLDERS: '' });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  const welcome = win.getByTestId('welcome');
  await expect(welcome).toBeVisible();
  await letTimePass(win, 2000, 'the docs’ picture: the lamp lit and the words in their places');
  await shot(win, 'first-start-welcome');
  await welcome.getByRole('button', { name: 'Try a practice show first' }).click();
  await win.keyboard.press('ArrowRight');
  await win.keyboard.press('ArrowRight');
  await expect(win.getByTestId('practice-thumb').nth(1)).toHaveAttribute('aria-current', 'true');
  await shot(win, 'practice-show');
  await win.getByTestId('practice-leave').click();
  await win.getByTestId('welcome').getByRole('button', { name: 'Skip for now' }).click();
  await expect(win.getByTestId('start-here')).toBeVisible();
  await shot(win, 'start-here');
  await app.close();
});

/*
 * Every appearance in Pro Mode in a show, side by side in one folder (Session 40), for the owner to compare and
 * choose from: docs/screenshots/appearances/ (never committed: .gitignore), numbered in the menu's order; and the
 * Appearance window itself, for the guides.
 */
test('every appearance in Pro Mode in a show, and the Appearance window (Session 40)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1440, height: 900 });
  await running(win);
  const live = win.getByRole('complementary', { name: 'Live' });
  await liveColumnToTop(live);
  mkdirSync(join(folder, 'appearances'), { recursive: true });
  // alpha.29 (lead-approved, 16 Dec): the colour sets View › Appearance offers now, in its order (menu.ts
  // appearanceChoices, the Appearance window's), read from the menu itself, in place of alpha.28's BUILT_IN looks,
  // which it no longer offers (chooseMenuItem throws on those, C049). Follow the Computer, first in the menu, is no
  // colour set of its own (it shows Black or White), so it is not pictured, as alpha.28's loop had it not.
  const items = await app.evaluate(({ Menu }) =>
    (Menu.getApplicationMenu()?.getMenuItemById('appearance')?.submenu?.items ?? [])
      .filter((item) => item.type === 'checkbox' && item.id.startsWith('appearance-'))
      .map((item) => item.id.slice('appearance-'.length)),
  );
  expect(items[0], 'the menu’s Appearance choices, Follow the Computer first').toBe('follow');
  const offered = items.slice(1);
  expect(offered.length, 'the colour sets after it').toBeGreaterThan(1);
  // Each picture's own time, as alpha.28's 26 had, for the sets offered now (the catalogue's 100).
  test.setTimeout(180_000 + offered.length * 3_000);
  for (const [i, id] of (only ? [] : offered).entries()) {
    await chooseMenuItem(app, `appearance-${id}`);
    await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
    await shot(win, join('appearances', `${String(i + 1).padStart(2, '0')}-${id}`));
  }
  await chooseMenuItem(app, `appearance-${DEFAULT_DARK.id}`);
  // After all of them, one tick.
  const ticked = () =>
    app.evaluate(({ Menu }) =>
      (Menu.getApplicationMenu()?.getMenuItemById('appearance')?.submenu?.items ?? []).flatMap((item) =>
        item.checked ? [item.id] : [],
      ),
    );
  await expect.poll(ticked).toEqual([`appearance-${DEFAULT_DARK.id}`]);
  await chooseMenuItem(app, 'appearance-window');
  const dialog = win.getByTestId('appearance-dialog');
  await expect(dialog).toBeVisible();
  // It opens at the colour in use, far down: from its top, where the families start.
  const toTop = () =>
    dialog.evaluate((root) => {
      for (const el of [root, ...root.querySelectorAll('*')]) el.scrollTop = 0;
    });
  await toTop();
  await shot(win, 'appearance-motion');
  await dialog.getByTestId('appearance-switches-all').click();
  await dialog.getByTestId('appearance-switches').evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
  });
  await shot(win, 'appearance-switches');
  await dialog.getByText('Colours', { exact: true }).evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
  });
  await shot(win, 'appearance-window');
  // A colour of one's own: its form, filled in, before Save and use it.
  await dialog.getByTestId('appearance-copy').click();
  await dialog.getByTestId('appearance-make-name').fill('Placeholder hall');
  await dialog.getByTestId('appearance-make-accent').fill('#3fa7ff');
  await expect(dialog.getByTestId('appearance-make-ok')).toBeVisible();
  await dialog.getByTestId('appearance-make-save').scrollIntoViewIfNeeded();
  await shot(win, 'own-appearance');
  await app.close();
});

test('the operator window and its panels', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1920, height: 1080 });
  await running(win);
  // The live column from its top (starting the timer and showing the message scrolled it): the previews.
  const live = win.getByRole('complementary', { name: 'Live' });
  const toTop = () => liveColumnToTop(live);
  await toTop();
  await shot(win, 'operator-1920x1080');
  await part(win, 'top-bar', [win.getByTestId('open-stream'), simpleModeButton(win)], 9);

  await win.setViewportSize({ width: 1280, height: 720 });
  await toTop();
  await shot(win, 'operator-1280x720');
  await part(win, 'live-column', [live, win.getByTestId('all-tools-key')]);
  await part(
    win,
    'back-next-oops',
    ['show-back', 'show-next', 'show-oops'].map((id) => win.getByTestId(id)),
    12,
  );

  await win.setViewportSize({ width: 1600, height: 900 });
  // The words editor: New… from words (Session 55: the open presentation's Edit words went). Closing with words
  // typed asks first (Session 25).
  await openLibrary(win);
  await win.getByTestId('library-sheet').getByRole('button', { name: 'New…' }).click();
  const words = win.getByTestId('words-text');
  await words.fill('Placeholder line\n\nPlaceholder line added');
  await shot(win, 'new-from-words');
  await win.keyboard.press('Escape');
  await expect(win.getByTestId('keep-changes')).toBeVisible();
  await shot(win, 'keep-changes');
  await win.getByTestId('keep-changes').getByRole('button', { name: 'Throw them away' }).click();
  await closeLibrary(win);

  // The keys sheet (Help > Keyboard Shortcuts…, or ?; Session 25). Help on, for its keys and the next picture's ?.
  await win.setViewportSize({ width: 1280, height: 720 });
  await helpOn(win);
  await chooseMenuItem(app, 'keyboard-shortcuts');
  await expect(win.getByTestId('keys-sheet')).toBeVisible();
  await shot(win, 'keys-sheet');
  await win.keyboard.press('Escape');

  // What is this? on the Messages panel (the Looks panel's until Session 55): its words in a card beside the live
  // column (since alpha.24, helpcards; under the heading, in the live column, until then), both in the picture. In a window tall enough for the heading and its words whole under the LIVE block (since alpha.21 only
  // what is under it scrolls: at 720 high the words' first lines were hidden under it, the heading too).
  await win.setViewportSize({ width: 1280, height: 1000 });
  await toTop();
  // Its heading is in the Messages tool's body, one body open at a time under the rail (running() left it chosen).
  await openToolPanel(win, 'messages');
  await win.getByTestId('what-is-this-messages').click();
  const card = win.getByTestId('what-is-this');
  await expect(card).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  for (const whole of [win.getByTestId('what-is-this-messages'), card])
    await expect(whole, 'the heading and its words whole in the picture').toBeInViewport({ ratio: 1 });
  await part(
    win,
    'what-is-this',
    [win.getByTestId('message-row').first(), win.getByTestId('what-is-this-messages'), card],
    8,
  );
  await win.getByRole('button', { name: 'Got it' }).click();
  await win.getByTestId('help-toggle').dispatchEvent('click');
  await win.setViewportSize({ width: 1280, height: 720 });

  // The playlist without dragging: the chosen item's Up and Down, and Add to playlist on the
  // library's chosen row.
  await openLibrary(win);
  await win.getByTestId('presentation-list').getByRole('button').first().click();
  await win.getByTestId('playlist-item').filter({ hasText: KIRTAN }).click();
  await expect(win.getByTestId('playlist-item-moves')).toBeVisible();
  await win.getByTestId('presentation-list').getByRole('button').first().click();
  await expect(win.getByTestId('add-to-playlist')).toBeVisible();
  await expect(win.getByTestId('playlist-item-moves')).toBeVisible();
  // The library on the left and the open playlist in the middle (Session 26b).
  await part(
    win,
    'playlist-up-down',
    [win.getByTestId('column-left'), win.getByTestId('centre-playlist')],
    6,
  );
  // A row taken out by mistake: the line at the foot of the left column, with Undo.
  await closeLibrary(win);
  await win.getByTestId('playlist-item').filter({ hasText: PICTURE }).click({ button: 'right' });
  await win.getByRole('menuitem', { name: /^Remove from (?:the )?playlist/u }).click();
  await expect(win.getByTestId('undo-removal')).toBeVisible();
  // The pointer off the bar of clears, whose tip would show.
  await win.mouse.move(640, 60);
  await part(win, 'row-undo', [win.getByTestId('column-left'), win.getByTestId('centre-playlist')], 6);
  await app.close();
});

test('the open playlist in the middle, its items as cards of every kind (Session 26b)', async () => {
  // The stand-in saves a .pptx as PDF, as PowerPoint would (CI's runners have no PowerPoint).
  const { app } = await launchApp({ DRASHTI_TEST_DECK_CONVERTER: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1600, height: 900 });
  const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-cards-'));
  const words = join(dir, 'Placeholder Dhun.txt');
  writeFileSync(words, 'Placeholder dhun line one\nનમૂના ધૂન\n\nPlaceholder dhun line two\n');
  const deck = join(dir, 'Placeholder Katha.pptx');
  writeFileSync(
    deck,
    makeTestPptx([
      { color: '7C2D12', text: 'Placeholder katha', notes: '' },
      { color: '14532D', text: 'Placeholder katha, part two', notes: '' },
      { color: '1E3A8A', text: 'Placeholder katha, part three', notes: '' },
    ]),
  );
  const picture = makeScene(join(dir, 'Placeholder darshan.png'), 'lamps');
  const clip = makeScene(join(dir, 'Placeholder opening video.webm'), 'sunrise', { seconds: 8 });
  const tone = makeTestTone(join(dir, 'Placeholder arti tune.wav'), { seconds: 3, hz: 440 });
  const [wordsId, deckId, pictureId, clipId, toneId] = await importAndGetIds(win, [
    words,
    deck,
    picture,
    clip,
    tone,
  ]);
  await win.evaluate(
    async (ids) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.playlists.create('Placeholder Ravi Sabha', null, false);
      const id = made.ok ? (made.ids[0] ?? '') : '';
      await d.playlists.addItems(id, null, [
        { kind: 'header', label: 'Welcome' },
        { kind: 'media', mediaId: ids.clipId },
        { kind: 'presentation', presentationId: ids.wordsId },
        { kind: 'header', label: 'Katha' },
        { kind: 'presentation', presentationId: ids.deckId },
        { kind: 'media', mediaId: ids.pictureId },
        { kind: 'media', mediaId: ids.toneId },
      ]);
      await d.playlists.create('Placeholder Youth Sabha', null, false);
    },
    {
      wordsId: wordsId ?? '',
      deckId: deckId ?? '',
      pictureId: pictureId ?? '',
      clipId: clipId ?? '',
      toneId: toneId ?? '',
    },
  );
  await dressed(win);
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder Ravi Sabha' }).click();
  // Its slides are rows under its name (Session 55): the playlist has the whole middle.
  await expect(slidesOf(win, 'Placeholder Katha')).toHaveCount(3);
  await win.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });
  // The video's own picture is made once nobody has pressed for a moment.
  await expect
    .poll(
      () =>
        win
          .locator('img[data-still]')
          .evaluateAll(
            (all) => all.length > 0 && all.every((img) => (img as HTMLImageElement).naturalWidth > 0),
          ),
      { timeout: 60_000 },
    )
    .toBe(true);
  await centre(win, 'playlist-cards');
  await shot(win, 'operator-playlist-1600x900');
  await app.close();
});

/** Click a point on the slide in the slide editor (slide pixels). */
async function clickSlide(win: Page, x: number, y: number) {
  const canvas = win.getByTestId('editor-canvas');
  const box = await canvas.boundingBox();
  const scale = Number(await canvas.getAttribute('data-scale'));
  if (box) await win.mouse.click(box.x + x * scale, box.y + y * scale);
}

test('the slide editor as it opens, with words chosen; with All tools; the slide changes; the safe areas (alpha.31)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await running(win);
  await slidesOf(win, KIRTAN).nth(1).dblclick();
  const { ed, editor } = await slideEditorWindow(app, { simple: true });
  await sizeSlideEditor(app, ed, { width: 1280, height: 800 });
  await shot(ed, 'slide-editor');
  await clickSlide(ed, 960, 480);
  await editor.getByTestId('quick-bigger').click();
  await expect(editor.getByTestId('editor-saved')).toHaveText('Not saved yet');
  await shot(ed, 'editor-first-tools');
  await editor.getByRole('button', { name: 'All tools', exact: true }).click();
  await expect(editor.getByRole('tablist', { name: 'The editor’s groups' })).toBeVisible();
  await shot(ed, 'editor-all-tools');
  await chooseMenuItem(app, 'show-safe-areas');
  await ed.keyboard.press('Escape');
  await expect(editor.getByTestId('safe-areas')).toBeVisible();
  await shot(ed, 'editor-safe-areas');
  await chooseMenuItem(app, 'show-safe-areas');
  await editorGroup(ed, 'Motion');
  await editor.getByTestId('motion-transition').click();
  await expect(ed.getByTestId('transition-tile').first()).toBeVisible();
  await shot(ed, 'slide-changes');
  await ed.keyboard.press('Escape');
  await leaveSlideEditor(editor);
  await ed.getByTestId('keep-changes').getByRole('button', { name: 'Throw them away' }).click();
  await slideEditorClosed(app);
  await app.close();
});

test('the kirtan library, screens’ languages, templates and the setup wizard', async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await dressed(win);
  await showExtras(win);
  await win.setViewportSize({ width: 1600, height: 900 });
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: /^Sample kirtan/ })
    .click();

  // Session 55 (Part 12): the Kirtan dialog and Edit words by language went; their pictures with them.

  // Screens: two groups, each with its own languages; and an output showing them.
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    for (const [name, i, langs] of [
      ['Hall', 0, ['gu', 'translit']],
      ['Lobby', 1, ['translit', 'en']],
    ] as const) {
      const created = await d.screens.createGroup(name);
      if (!created.ok) continue;
      const g = created.snapshot.groups.find((x) => x.name === name);
      await d.screens.assignDisplay(g?.id ?? '', created.snapshot.displays[i]?.id ?? -1, {
        coverOperator: true,
      });
      await d.screens.setGroupLanguages(g?.id ?? '', [...langs]);
    }
  });
  await win.getByTestId('slide-thumb').first().click();
  await win.getByRole('button', { name: 'Screens', exact: true }).click();
  // The groups' own settings, below the three cards (Session 26).
  await win
    .getByTestId('screen-group')
    .first()
    .evaluate((el) => {
      el.scrollIntoView({ block: 'start' });
    });
  await shot(win, 'screens-languages');
  await win.getByRole('button', { name: 'Close screens' }).click();
  // The pointer off the button now under it (Simple Mode's), whose tip would cover LIVE.
  await win.mouse.move(640, 690);
  await shot(win, 'operator-kirtan-languages');

  // Templates, a playlist made from one, and filling a slot: in the playlists' column, under the library's
  // sheet (Session 44), shut first.
  await closeLibrary(win);
  await win.getByTestId('playlist-view-tab-templates').click();
  await part(
    win,
    'templates',
    [win.getByTestId('playlist-view-tab-templates'), win.getByTestId('template-list')],
    6,
  );
  await win.getByRole('button', { name: 'New playlist from Example: Ravi Sabha' }).click();
  await win.getByRole('textbox', { name: 'Playlist name' }).press('Enter');
  await win.getByTestId('playlist-item').nth(1).click();
  await expect(win.getByTestId('fill-slot')).toBeVisible();
  await shot(win, 'fill-slot');
  await win.getByTestId('fill-slot').getByRole('button', { name: 'Cancel' }).click();

  // The setup wizard's screens step: where it opens (Session 44).
  await chooseMenuItem(app, 'set-up-screens');
  await expect(win.getByTestId('setup-wizard').getByTestId('setup-step')).toHaveText('Screens');
  await shot(win, 'setup-wizard');
  await app.close();
});

test('Simple Mode', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await placeholderShow(win);
  // The playlist open in Pro Mode is Simple Mode's one playlist (Session 55, Part 18).
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await expect(win.getByTestId('playlist-title')).toHaveText(PLAYLIST);
  // One of Pro Mode's tools for Simple Mode (Edit › Simple Mode Features…), for the last picture here.
  await win.evaluate(async () => {
    const set = await (globalThis as PageGlobals).drashti.app.setSimpleFeature('timers', true);
    if (!set.ok) throw new Error(set.message);
  });
  // One press of the switch says what it wants.
  await simpleModeButton(win).click();
  const said = win.getByTestId('operator-notice');
  await expect(said).toContainText('Double-click Simple Mode');
  await part(win, 'mode-switch', [win.getByTestId('open-stream'), simpleModeButton(win), said], 8);
  await simpleModeButton(win).dblclick();
  await win.keyboard.press('ArrowRight');
  await win.keyboard.press('PageDown');
  await win.keyboard.press('PageDown');
  await expect(win.getByTestId('live-text')).toContainText('slide 2 of 5');
  // The keys were pressed with the top bar in focus, whose ring no picture needs.
  await win.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });
  await shot(win, 'simple-mode-1280x720');
  await win.keyboard.press('F1');
  await expect(win.getByTestId('simple-put-back')).toBeVisible();
  await shot(win, 'simple-mode-put-it-back');
  await win.getByTestId('simple-put-back').click();
  await win
    .getByTestId('simple-mode')
    .getByRole('button', { name: /^Timers/u })
    .click();
  // Tall enough for a timer whole under its button.
  await win.setViewportSize({ width: 1280, height: 860 });
  await part(win, 'simple-mode-tools', [win.getByTestId('column-right')]);
  await app.close();
});

test('the component gallery', async () => {
  const { app } = await launchApp({ DRASHTI_DIAGNOSTICS: '1' });
  await expect((await operatorPage(app)).getByTestId('live-status')).toBeVisible();
  const opened = app.waitForEvent('window', { predicate: (w) => w.url().includes('gallery.html') });
  await chooseMenuItem(app, 'component-gallery');
  const gallery = await opened;
  await gallery.setViewportSize({ width: 1440, height: 900 });
  await gallery.locator('#buttons').scrollIntoViewIfNeeded();
  await shot(gallery, 'component-gallery');
  await app.close();
});

test('the stream: the panel on air and recording, its settings, and the Program in both layouts', async () => {
  test.setTimeout(120_000);
  const ffmpeg = testFfmpeg() ?? '';
  // Chromium's fake camera only, and FFmpeg on this computer in YouTube's place (a made-up key).
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-stream-'));
  const listener = rtmpListener(ffmpeg, port, join(dir, 'received.flv'));
  try {
    const { app } = await launchApp({ DRASHTI_TEST_FAKE_DEVICES: '1' }, undefined, {}, stageCamera(dir));
    const win = await operatorPage(app);
    // A window of Drashti's own may close in this very moment: said again then, which changes no name twice.
    await expect(() => namedDevices(app)).toPass();
    await win.setViewportSize({ width: 1600, height: 900 });
    // Slides of words alone: the camera shows behind them.
    await running(win, true);
    await app.evaluate(({ dialog }, into) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [into] });
    }, dir);
    await win.getByTestId('open-stream').click();
    const isStream = (p: Page) => p.url().includes('stream.html');
    const program =
      app.windows().find(isStream) ?? (await app.waitForEvent('window', { predicate: isStream }));
    await expect
      .poll(
        async () =>
          (await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status())).inputs.cameras
            .length,
      )
      .toBeGreaterThan(0);
    await win.evaluate(
      async ({ port, key }) => {
        const d = (globalThis as PageGlobals).drashti;
        const s = await d.stream.status();
        const { profiles, activeId } = await d.stream.profiles();
        const p = profiles.find((x) => x.id === activeId);
        if (!p) return;
        await d.stream.saveProfile(p.id, {
          name: 'YouTube',
          url: `rtmp://127.0.0.1:${port}/live2`,
          preset: 'good',
          camera: s.inputs.cameras[0] ?? null,
          sound: s.inputs.microphones[0] ?? null,
          soundDelayMs: 120,
          mixOwnSound: false,
        });
        await d.stream.setKey(p.id, key);
        const group = (await d.screens.get()).groups.find((g) => g.role === 'stream');
        if (group) await d.screens.setGroupLanguages(group.id, ['translit', 'en']);
        await d.stream.pickFolder();
        await d.stream.startRecording();
        await d.stream.goLive({ confirmed: true });
      },
      { port, key: TEST_KEY },
    );
    await expect
      .poll(
        async () =>
          (await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status())).live.state,
        {
          timeout: 30_000,
        },
      )
      .toBe('live');
    await expect(win.getByTestId('stream-preview')).toBeVisible();
    await letTimePass(win, 3000, 'the docs’ picture: the preview shows the camera');
    await says(win.getByTestId('stream-recording').locator('p[title]'), 'Movies/Drashti');
    // The tests' microphone is one loud beep a second ("Too loud"): the meter as a mixer's good level has it.
    await win.getByTestId('stream-level').evaluate((meter) => {
      const row = meter.parentElement;
      if (!row) return;
      const good = row.cloneNode(true) as HTMLElement;
      const bar = good.querySelector<HTMLElement>('[role=meter] > div');
      if (bar) {
        bar.className = 'h-full bg-success';
        bar.style.width = '70%';
      }
      const words = good.querySelector('span');
      if (words) {
        words.className = 'w-16 text-right text-xs tabular-nums text-muted';
        words.textContent = '-18 dB';
      }
      row.after(good);
      row.style.display = 'none';
    });
    await shot(win, 'stream-panel');
    await mkdirAndShot(program, 'stream-program-camera');
    // Not black (T15): the camera fills the Program between its words, so at least half of the picture is lit, as the
    // Zoom test asks of zoom-window.png (alpha.26's CI Mac picture: 87.5 %). Kept with the results, so a red has it.
    await test.info().attach('stream-program-camera.png', {
      path: join(folder, 'stream-program-camera.png'),
      contentType: 'image/png',
    });
    expect(
      await pictureNotBlack(program, 'stream-program-camera', 64),
      'the share of stream-program-camera.png that is not black',
    ).toBeGreaterThanOrEqual(0.5);
    await win.getByTestId('stream-layout-slides').click();
    await letTimePass(win, 1000, 'the docs’ picture: the preview shows the slides');
    await mkdirAndShot(program, 'stream-program-slides');
    await win.getByTestId('stream-layout-camera').click();
    await win.getByTestId('open-stream-settings').click();
    await expect(win.getByTestId('stream-key-saved')).toBeVisible();
    await part(win, 'stream-settings', [win.getByRole('dialog', { name: 'Stream settings' })]);
    await win.getByRole('button', { name: 'Close stream settings' }).click();
    await win.getByRole('button', { name: 'Close stream' }).click();
    await win.setViewportSize({ width: 1280, height: 720 });
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('on-air')).toBeVisible();
    await shot(win, 'simple-mode-on-air');
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      await d.stream.end({ confirmed: true });
      await d.stream.stopRecording();
    });
    await app.close();
  } finally {
    listener.kill('SIGKILL');
  }
});

/** Chromium's fake camera looking at a drawn stage, in place of its green test pattern. */
const stageCamera = (dir: string) => [
  `--use-file-for-fake-video-capture=${makeScene(join(dir, 'Placeholder camera.mjpeg'), 'stage', { seconds: 4 })}`,
];

/** That camera, by its file's path, and the fake microphones, by names as a hall's would have. */
const namedDevices = (app: ElectronApplication) =>
  app.context().addInitScript(() => {
    const devices = navigator.mediaDevices;
    const list = devices.enumerateDevices.bind(devices);
    devices.enumerateDevices = async () =>
      (await list()).map((d) =>
        Object.assign(d.toJSON() as MediaDeviceInfo, {
          label:
            d.kind === 'videoinput'
              ? 'Placeholder camera'
              : d.label.replace('Fake Audio Input', 'Placeholder mixer'),
        }),
      );
  });

/** The Program's own picture (its offscreen page), at the stream's size. */
async function mkdirAndShot(page: Page, name: string) {
  mkdirSync(folder, { recursive: true });
  await letTimePass(page, 700, 'the docs’ picture: the stream’s page settles');
  await page.screenshot({ path: join(folder, `${name}.png`), scale: 'css', animations: 'disabled' });
}

/**
 * How much of a docs' picture as saved is not black, from 0 to 1: the page reads its PNG back at 32 × 18 and counts
 * the pixels whose brightest channel is over `over`. 0 if the page cannot draw it.
 */
function pictureNotBlack(page: Page, name: string, over: number): Promise<number> {
  const png = readFileSync(join(folder, `${name}.png`)).toString('base64');
  return page.evaluate(
    async ({ data, over }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const picture = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const c = document.createElement('canvas');
      c.width = 32;
      c.height = 18;
      const g = c.getContext('2d');
      if (!g) return 0;
      g.drawImage(picture, 0, 0, 32, 18);
      const rgba = g.getImageData(0, 0, 32, 18).data;
      let lit = 0;
      for (let i = 0; i < rgba.length; i += 4)
        if (Math.max(rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0) > over) lit++;
      return lit / (32 * 18);
    },
    { data: png, over },
  );
}

/**
 * What the window for Zoom and its picture are doing, for the record (A15: the CI Mac saved alpha.26's zoom-window.png
 * all black and 1024 × 576). Places and states only: of each window its page's file name, never its title or the rest
 * of its address, and of the app's log only whether each request for a screen's picture was granted or refused.
 */
async function zoomState(
  app: ElectronApplication,
  zoom: Page,
  userData: string,
  when: string,
): Promise<object> {
  const windows = await app.evaluate(({ BrowserWindow, screen }) => {
    const shown = screen.getPrimaryDisplay();
    return {
      workArea: shown.workArea,
      scale: shown.scaleFactor,
      windows: BrowserWindow.getAllWindows().map((w) => ({
        page: new URL(w.webContents.getURL() || 'about:blank').pathname.split('/').pop() ?? '',
        bounds: w.getBounds(),
        visible: w.isVisible(),
        minimized: w.isMinimized(),
        focused: w.isFocused(),
      })),
    };
  });
  const page = await zoom.evaluate(() => {
    const v = document.querySelector('video');
    const stream = v?.srcObject instanceof MediaStream ? v.srcObject : null;
    const track = stream?.getVideoTracks()[0];
    const settings = track?.getSettings();
    return {
      visibility: document.visibilityState,
      focus: document.hasFocus(),
      program: document.querySelector('[data-testid="zoom-picture"]')?.getAttribute('data-program') ?? null,
      video: v
        ? {
            size: `${String(v.videoWidth)}x${String(v.videoHeight)}`,
            readyState: v.readyState,
            time: Math.round(v.currentTime * 1000) / 1000,
            paused: v.paused,
            frames: v.getVideoPlaybackQuality().totalVideoFrames,
          }
        : null,
      track: track
        ? {
            state: track.readyState,
            muted: track.muted,
            enabled: track.enabled,
            size: `${String(settings?.width ?? 0)}x${String(settings?.height ?? 0)}`,
            rate: settings?.frameRate ?? null,
          }
        : null,
    };
  });
  const capture = logLines(userData).flatMap(
    (line) => /Capture (granted|refused) for /u.exec(line)?.[1] ?? [],
  );
  return { when, ...windows, page, capture };
}

test('converting media: the Media tab during conversion and after it finishes', async () => {
  test.setTimeout(180_000);
  const ffmpeg = testFfmpeg() ?? '';
  const dir = mkdtempSync(join(tmpdir(), 'drashti-convert-shots-'));
  const make = (args: string[]) => {
    const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
    if (r.status !== 0) throw new Error(r.stderr.toString());
  };
  // Generated files only: a long old-style AVI (so it is still converting for the picture), a ProRes clip,
  // an AIFF and the tiny HEIC from the fixtures.
  const files = ['Welcome loop.avi', 'Intro.mov', 'Bell.aiff', 'Photo.heic'].map((n) => join(dir, n));
  const loop = makeScene(join(dir, 'loop.mp4'), 'sunrise', { seconds: 10 });
  make(['-stream_loop', '8', '-i', loop, '-c:v', 'mpeg4', '-q:v', '6', files[0] ?? '']);
  const intro = makeScene(join(dir, 'intro.mp4'), 'garden', { seconds: 2, size: '320x180' });
  make(['-i', intro, '-c:v', 'prores_ks', files[1] ?? '']);
  make(['-f', 'lavfi', '-i', 'sine=r=44100', '-t', '2', files[2] ?? '']);
  copyFileSync(join(process.cwd(), 'tests', 'fixtures', 'media', 'placeholder.heic'), files[3] ?? '');

  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1600, height: 720 });
  await operatorReady(win);
  await openLibrary(win);
  await dropFiles(win, win.getByTestId('library-drop'), files);
  await expect(win.getByTestId('import-report')).toHaveCount(0);
  await win.getByRole('tab', { name: 'Media' }).click();
  await expect(win.getByTestId('convert-progress')).toBeVisible({ timeout: 60_000 });
  await part(win, 'convert-media-list', [win.getByTestId('column-left'), win.getByTestId('left-fold')]);
  await expect(win.getByTestId('convert-bar')).toBeHidden({ timeout: 150_000 });
  await part(win, 'convert-media-list-done', [win.getByTestId('column-left'), win.getByTestId('left-fold')]);
  await app.close();
});

test('the local network: the Phones panel and the pages on a phone and a tablet', async () => {
  test.setTimeout(240_000);
  // The phone's generated PDF stays as pages, with no desktop converter opened for the pictures.
  const { app } = await launchApp({
    ...NETWORK_ENV,
    ...PDF_ENV,
    DRASHTI_WINDOWED_OUTPUTS: '1',
  });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  const show = await running(win);
  await setUpScreen(win);
  await outputPage(app);
  const { base } = await networkOn(win);
  const phone = await device('webkit');
  const tablet = await device('webkit', TABLET);
  const stage = await device('webkit', 'iPad (gen 7) landscape');
  const fresh = await device('webkit');
  const limited: string[] = [];
  for (const { page } of [phone, tablet, stage, fresh])
    page.on('response', (response) => {
      const path = new URL(response.url()).pathname;
      if (response.status() === 429 && !path.startsWith('/api/')) limited.push(path);
    });
  // These uncached browsers share one loopback address. The server's page bucket is 200 requests, refilling at
  // 50/s (network/server/server.ts): let it refill between devices, after their fonts too, without retrying any page.
  const beforeNextDevice = async (page: Page) => {
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await letTimePass(
      page,
      4_000,
      'the loopback address’s page-request allowance refills before another device',
    );
  };
  try {
    await pairByQr(phone.page, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    await expect(phone.page.getByTestId('connection')).toHaveText('Connected');
    await beforeNextDevice(phone.page);
    await pairByQr(tablet.page, base, await pairingCode(win, 'remote', 'Placeholder tablet'), '/remote');
    await expect(tablet.page.getByTestId('connection')).toHaveText('Connected');
    await beforeNextDevice(tablet.page);
    await pairByQr(stage.page, base, await pairingCode(win, 'stage', 'Placeholder stage tablet'), '/stage');
    await expect(stage.page.getByTestId('stage-view')).toBeVisible();
    await beforeNextDevice(stage.page);

    // The Phones panel, offering a code, with the devices paired. Its first part is now
    // "1. Join the Wi-Fi" (netrelay 29a06731d, NetworkPanel.tsx:320), about 185 px above the switch: at 720 high the
    // code lay wholly under the window's bottom (gate4's A6, run 46947139626, ratio 0 at both attempts). So a window
    // tall enough for the switch, the address and the code whole from the panel's top, as what-is-this's picture is
    // taken (1280 × 1000); back to 1280 × 720 once the panel is closed.
    await win.setViewportSize({ width: 1280, height: 1000 });
    await win.getByTestId('open-network').click();
    const panel = win.getByTestId('network-panel');
    await panel.getByTestId('pair-name').fill('Placeholder remote');
    await panel.getByTestId('pair-remote').click();
    await expect(panel.getByTestId('pairing-offer')).toBeVisible();
    // From the panel's top, as the guides name it ("The Phones panel with its address"): alpha.22's first picture run
    // took it 278 px down, past the switch and the address, the offer's QR code at the panel's top edge, as a scroll
    // into view by an action leaves it (nothing in the panel scrolls itself). Back to its top, then the switch, the
    // address and the code whole in view before and after the picture: one that moved fails here, not in the guides.
    await panel.evaluate((root) => {
      for (const el of root.querySelectorAll('*')) el.scrollTop = 0;
    });
    const fromItsTop = async () => {
      for (const id of ['network-switch', 'network-addresses', 'pairing-code'])
        await expect(panel.getByTestId(id), `${id} whole in the picture`).toBeInViewport({ ratio: 1 });
    };
    await fromItsTop();
    await madeUp(panel.getByTestId('pairing-code'), panel.getByTestId('qr-code'));
    await shot(win, 'phones-panel');
    await fromItsTop();
    await win.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await win.setViewportSize({ width: 1280, height: 720 });

    // A PDF in the open playlist, after the operator's pictures: what a phone's Playlist tab offers (alpha.23,
    // QA23-PHONE-1: a playlist's PowerPoints and PDFs only).
    const pdfId = await placeholderPdf(win, 'Placeholder announcements PDF');
    await win.evaluate(
      async ({ playlistId, presentationId }) => {
        const added = await (globalThis as PageGlobals).drashti.playlists.addItems(playlistId, null, [
          { kind: 'presentation', presentationId },
        ]);
        if (!added.ok) throw new Error(added.message);
      },
      { playlistId: show.playlistId, presentationId: pdfId },
    );
    await expect(phone.page.getByTestId('connection')).toHaveText('Connected');
    await phone.page.getByTestId('remote-tab-show').click();
    await expect(phone.page.getByTestId('remote-tab-show')).toHaveAttribute('aria-selected', 'true');
    await expect(phone.page.getByTestId('remote-live').locator('[data-layer="slide"]')).toContainText(
      'Placeholder first verse',
    );
    await expect(phone.page.getByTestId('remote-next-button')).toHaveCount(0);
    await expect(phone.page.getByTestId('remote-time-bars')).toHaveCount(0);
    await shot(phone.page, 'phone-remote');
    await phone.page.getByTestId('remote-tab-playlist').click();
    await phone.page.getByTestId('remote-playlist').selectOption(show.playlistId);
    await expect(phone.page.getByTestId('remote-items')).toContainText('Placeholder announcements PDF');
    await expect(phone.page.getByTestId('remote-playlist')).toHaveValue(show.playlistId);
    await expect(phone.page.getByTestId('remote-row')).toHaveCount(3);
    await expect(phone.page.getByTestId('remote-items')).not.toContainText(KIRTAN);
    await expect(phone.page.getByTestId('remote-row-menu')).toHaveCount(0);
    await shot(phone.page, 'phone-remote-playlist');
    await expect(tablet.page.getByTestId('connection')).toHaveText('Connected');
    await expect(tablet.page.getByTestId('remote')).toHaveAttribute('data-layout', 'wide');
    await expect(tablet.page.getByTestId('remote-items')).toBeVisible();
    await tablet.page.getByTestId('remote-playlist').selectOption(show.playlistId);
    await expect(tablet.page.getByTestId('remote-playlist')).toHaveValue(show.playlistId);
    await expect(tablet.page.getByTestId('remote-row')).toHaveCount(3);
    await expect(tablet.page.getByTestId('remote-items')).not.toContainText(KIRTAN);
    await shot(tablet.page, 'tablet-remote');
    await expect(stage.page.getByTestId('stage-view')).toBeVisible();
    await shot(stage.page, 'tablet-stage-display');
    await fresh.page.goto(`${base}/pair`);
    // Its field in use, whose six boxes stand apart then.
    await fresh.page.getByTestId('pair-code').click();
    await expect(fresh.page.getByTestId('pair-code')).toBeFocused();
    await shot(fresh.page, 'phone-pair');
    expect(limited, 'every device page and its assets loaded without a rate-limit refusal').toEqual([]);
  } finally {
    for (const d of [phone, tablet, stage, fresh]) await d.close();
  }
  await app.close();
});

test('the presenter’s remote: a PDF put up from its playlist with its notes on an iPhone, and an iPad held sideways and upright (Session 18; the library refused since alpha.23)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ ...NETWORK_ENV, ...PDF_ENV, DRASHTI_WINDOWED_OUTPUTS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await placeholderShow(win);
  // The presenter's PDF (its pages' comments its notes), in a playlist: a Pro phone puts up a PowerPoint or a PDF only
  // (alpha.23, QA23-PHONE-1; before, a talk of words from the whole library).
  const pdfId = await placeholderPdf(win, 'Placeholder presenter PDF', [
    { width: 520, height: 292, color: [30, 58, 138], text: 'Placeholder PDF opening', note: NOTE_ONE },
    { width: 520, height: 292, color: [127, 29, 29], text: 'Placeholder PDF point two', note: NOTE_TWO },
    { width: 520, height: 292, color: [20, 83, 45], text: 'Placeholder PDF closing' },
  ]);
  const list = await playlistOf(win, 'Placeholder presenter list', [
    { kind: 'presentation', presentationId: pdfId },
  ]);
  await setUpScreen(win);
  await outputPage(app);
  const { base } = await networkOn(win);
  const phone = await device('webkit');
  const sideways = await device('webkit', 'iPad (gen 7) landscape');
  const upright = await device('webkit', TABLET);
  try {
    await pairByQr(
      phone.page,
      base,
      await pairingCode(win, 'remote', 'Placeholder presenter phone'),
      '/remote',
    );
    await pairByQr(
      sideways.page,
      base,
      await pairingCode(win, 'remote', 'Placeholder presenter iPad'),
      '/remote',
    );
    await pairByQr(upright.page, base, await pairingCode(win, 'remote', 'Placeholder tablet'), '/remote');
    const p = phone.page;
    await expect(p.getByTestId('connection')).toHaveText('Connected');
    // The PDF's row, put up from the phone.
    expect(
      (
        await phoneAsks(p, 'POST', '/api/v1/trigger/item', {
          playlistId: list.playlistId,
          itemId: list.rows[0] ?? '',
        })
      ).status,
    ).toBe(200);
    // The live slide's notes and the next one's, under the live picture.
    await expect(p.getByTestId('remote-notes-live')).toHaveText(NOTE_ONE);
    await expect(p.getByTestId('remote-notes-next')).toHaveText(`Next: ${NOTE_TWO}`);
    await shot(p, 'phone-remote-notes');
    // The whole library and its search: refused to a phone, so no picture of them (phone-remote-library and
    // phone-remote-search were taken here before alpha.23).
    await expectPhoneRefuses({ win, page: p }, 'GET', '/api/v1/presentations', undefined, 'library');
    await expectPhoneRefuses({ win, page: p }, 'GET', '/api/v1/search?q=talk', undefined, 'library');
    await expect(p.getByTestId('remote-tab-library')).toHaveCount(0);
    // Held sideways: the live picture, the notes and Next beside the PDF's pages.
    const t = sideways.page;
    await expect(t.getByTestId('remote')).toHaveAttribute('data-layout', 'landscape');
    await expect(t.getByTestId('remote-notes-live')).toHaveText(NOTE_ONE);
    await expect(t.getByTestId('remote-slide').first()).toHaveAttribute('data-live', 'true');
    await expect(t.getByTestId('remote-next-button')).toBeVisible();
    await shot(t, 'tablet-remote-sideways');
    // Held upright: the playlist beside the show, never the library (tablet-remote-library was taken here before
    // alpha.23).
    const u = upright.page;
    await expect(u.getByTestId('remote')).toHaveAttribute('data-layout', 'wide');
    await expect(u.getByTestId('remote-side-library')).toHaveCount(0);
    // Paired before the PDF went up, with nothing live, it opened the first playlist (remote-store.ts readPlaylists:
    // its own choice, else the live one, else the first), the show's, which has no PowerPoint or PDF; only when its
    // first read came after the phone put the PDF up did it open the presenter's (gate4's A6 on CI's Mac: not on either
    // attempt). The presenter picks theirs, as the Phones test's tablet does.
    await u.getByTestId('remote-playlist').selectOption(list.playlistId);
    await expect(u.getByTestId('remote-items')).toBeVisible();
    await expect(u.getByTestId('remote-items')).toContainText('Placeholder presenter PDF');
  } finally {
    for (const d of [phone, sideways, upright]) await d.close();
  }
  await app.close();
});

test('stage layouts, key and fill, MIDI and the slide editor (Session 11; Looks and masks went in Session 55)', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_EXTRA_DISPLAYS: '3',
    ...NETWORK_ENV,
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1600, height: 900 });
  await running(win);
  // A hall, a stage, and a key and fill pair (its slides as lower thirds); a stage layout.
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const group = async (name: string, role: 'audience' | 'stage' | 'keyfill', displays: number[]) => {
      const g = await d.screens.createGroup(name);
      if (!g.ok) throw new Error(g.message);
      const id = g.snapshot.groups.find((x) => x.name === name)?.id ?? '';
      if (role !== 'audience') await d.screens.setGroupRole(id, role);
      for (const i of displays)
        await d.screens.assignDisplay(id, g.snapshot.displays[i]?.id ?? -1, { coverOperator: true });
      return id;
    };
    await group('Placeholder hall', 'audience', [0]);
    await group('Placeholder stage', 'stage', [1]);
    await group('Placeholder switcher', 'keyfill', [2, 3]);
    const layout = await d.stageLayouts.save(null, {
      name: 'Placeholder band layout',
      background: '#0b0d11',
      boxes: [
        {
          id: 'm',
          kind: 'stageMessage',
          frame: { x: 48, y: 40, width: 1824, height: 110 },
          size: 64,
          color: '#000000',
          align: 'left',
          label: '',
        },
        {
          id: 'c',
          kind: 'current',
          frame: { x: 48, y: 180, width: 1180, height: 560 },
          size: 'fit',
          color: '#ffffff',
          align: 'left',
          label: 'NOW',
        },
        {
          id: 'k',
          kind: 'clock',
          frame: { x: 1280, y: 180, width: 592, height: 140 },
          size: 'fit',
          color: '#ffffff',
          align: 'right',
          label: '',
        },
        {
          id: 't',
          kind: 'timer',
          frame: { x: 1280, y: 340, width: 592, height: 200 },
          size: 80,
          color: '#fde68a',
          align: 'right',
          label: '',
          timerId: null,
        },
        {
          id: 'u',
          kind: 'upcoming',
          frame: { x: 1280, y: 560, width: 592, height: 480 },
          size: 44,
          color: '#c9ced8',
          align: 'left',
          label: 'COMING UP',
          count: 5,
        },
        {
          id: 'n',
          kind: 'next',
          frame: { x: 48, y: 780, width: 1180, height: 260 },
          size: 48,
          color: '#c9ced8',
          align: 'left',
          label: 'NEXT',
        },
      ],
    });
    if (!layout.ok) throw new Error(layout.message);
    // The layout every stage screen shows (Session 55: chosen for them all, no longer per Look).
    await d.stageLayouts.choose(layout.id);
    await d.engine.dispatch({ type: 'setStageMessage', text: 'Placeholder: two minutes' });
  });
  // (The right column's Looks and masks, operator-looks-macros-masks.png, and Screens' Looks, screens-looks.png,
  // were taken here until Session 55 took them out.)

  await win.getByRole('button', { name: 'Screens', exact: true }).click();
  await win.getByTestId('edit-stage-layouts').click();
  const layouts = win.getByTestId('stage-layout-editor');
  await layouts.getByRole('button', { name: 'Placeholder band layout' }).click();
  await layouts.getByTestId('stage-box-list').getByRole('button').nth(1).click();
  await shot(win, 'stage-layout-editor');
  await layouts.getByRole('button', { name: 'Close stage layouts' }).click();
  await win.getByRole('button', { name: 'Close screens' }).click();

  // The outputs: the stage's layout, the key and fill pair (the hall with its own mask and as a lower third, until
  // Session 55).
  const outputs = async (role: string, feed?: string) => {
    let found: Page | undefined;
    await expect
      .poll(async () => {
        for (const p of app
          .windows()
          .filter((w) => w.url().includes('output.html') && !w.url().includes('identify='))) {
          const root = p.locator(
            `[data-testid="output-root"][data-role="${role}"]${feed ? `[data-feed="${feed}"]` : ''}`,
          );
          if ((await root.count()) > 0) found = p;
        }
        return found !== undefined;
      })
      .toBe(true);
    if (!found) throw new Error(`no ${role} output`);
    return found;
  };
  await shot(await outputs('stage'), 'output-stage-layout');
  await shot(await outputs('keyfill', 'fill'), 'output-fill');
  await shot(await outputs('keyfill', 'key'), 'output-key');

  await win.evaluate(() => {
    const input = {
      id: 'pad',
      name: 'Placeholder pad',
      state: 'connected',
      type: 'input',
      onmidimessage: null,
    };
    const access = {
      inputs: new Map([['pad', input]]),
      outputs: new Map(),
      onstatechange: null,
      sysexEnabled: false,
    };
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      configurable: true,
      value: () => Promise.resolve(access),
    });
  });
  await openSection(win, 'midi');
  await win.getByTestId('section-midi').getByTestId('open-midi').click();
  await win.getByTestId('midi-device').selectOption('Placeholder pad');
  await shot(win, 'midi-dialog');
  await win.getByRole('button', { name: 'Close MIDI' }).click();

  // The slide editor with two elements selected together.
  const together = await editLiveSlide(app, win);
  await sizeSlideEditor(app, together.ed, { width: 1600, height: 900 });
  await editorGroup(together.ed, 'Insert');
  await together.editor.getByTestId('add-shape').click();
  await together.ed.getByRole('menuitem', { name: 'Rounded rectangle' }).click();
  // Below the words, so both show.
  await together.editor.getByTestId('field-y').fill('700');
  await together.editor.getByTestId('editor-canvas').focus();
  await together.ed.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await expect(together.editor.getByTestId('group-box')).toBeVisible();
  await editorGroup(together.ed, 'Arrange');
  await shot(together.ed, 'slide-editor-together');
  await leaveSlideEditor(together.editor);
  await together.ed.getByTestId('keep-changes').getByRole('button', { name: 'Throw them away' }).click();
  await slideEditorClosed(app);

  // The phone remote's More tab (its Looks until Session 55) went with alpha.23 (QA23-PHONE-1: the stage layouts, MIDI
  // and the screens are the computer's): a Pro phone has Show, Playlist and Chat, and no picture of More is taken
  // (phone-remote-more was, before).
  const { base } = await networkOn(win);
  const code = await pairingCode(win, 'remote', 'Placeholder phone');
  const phone = await device('chromium');
  try {
    await pairByQr(phone.page, base, code, '/remote');
    await expect(phone.page.getByTestId('connection')).toHaveText('Connected');
    await expect(phone.page.getByTestId('remote-tab-more')).toHaveCount(0);
    for (const tab of ['show', 'playlist', 'chat'])
      await expect(phone.page.getByTestId(`remote-tab-${tab}`), tab).toBeVisible();
    await expectPhoneRefuses(
      { win, page: phone.page },
      'GET',
      '/api/v1/stage-layouts',
      undefined,
      'computer',
    );
    await expectPhoneRefuses({ win, page: phone.page }, 'GET', '/api/v1/midi', undefined, 'computer');
  } finally {
    await phone.close();
  }
  await app.close();
});

test('Books, timers in the running order, Samvat and tithi (Session 12; the idle rotation went in Session 55)', async () => {
  test.setTimeout(300_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_EXTRA_DISPLAYS: '2',
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  await showExtras(win);
  await win.setViewportSize({ width: 1600, height: 900 });
  await running(win);
  // The made-up texts and a made-up calendar for today.
  const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-12-'));
  const examples = join(__dirname, '..', '..', '..', 'docs', 'examples');
  const pad = (n: number) => String(n).padStart(2, '0');
  const now = new Date();
  const today = `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const calendar = join(dir, 'placeholder-calendar.json');
  writeFileSync(
    calendar,
    JSON.stringify({
      format: 'drashti-calendar',
      version: 1,
      name: 'Placeholder calendar',
      days: [
        {
          date: today,
          samvat: 1001,
          month: { gu: 'નમૂના માસ', en: 'Placeholder month' },
          paksha: { gu: 'પહેલો પક્ષ', en: 'First half' },
          tithi: { gu: 'નમૂના તિથિ ૩', en: 'Placeholder tithi 3' },
          festivals: [{ gu: 'નમૂના ઉત્સવ', en: 'Placeholder festival' }],
        },
      ],
    }),
  );
  const files = [
    join(examples, 'placeholder-granth.json'),
    join(examples, 'placeholder-vachan.json'),
    calendar,
  ];
  const made = await win.evaluate(
    async ({ files }) => {
      const d = (globalThis as PageGlobals).drashti;
      const started = await d.library.importPaths(files);
      if (!started.ok) throw new Error(started.message);
      const screens: Record<string, string> = {};
      const group = async (name: string, role: 'audience' | 'stage', display: number) => {
        const g = await d.screens.createGroup(name);
        if (!g.ok) throw new Error(g.message);
        const id = g.snapshot.groups.find((x) => x.name === name)?.id ?? '';
        if (role !== 'audience') await d.screens.setGroupRole(id, role);
        const assigned = await d.screens.assignDisplay(id, g.snapshot.displays[display]?.id ?? -1, {
          coverOperator: true,
        });
        if (!assigned.ok) throw new Error(assigned.message);
        screens[name] = assigned.snapshot.groups.find((x) => x.id === id)?.screens[0]?.id ?? '';
        return id;
      };
      const hall = await group('Placeholder hall', 'audience', 0);
      await group('Placeholder lobby', 'audience', 1);
      await group('Placeholder stage', 'stage', 2);
      const layout = await d.stageLayouts.save(null, {
        name: 'Placeholder day layout',
        background: '#0b0d11',
        boxes: [
          {
            id: 'c',
            kind: 'clock',
            frame: { x: 48, y: 40, width: 1824, height: 260 },
            size: 'fit',
            color: '#ffffff',
            align: 'right',
            label: '',
            calendar: true,
            lang: 'en',
          },
          {
            id: 's',
            kind: 'samvat',
            frame: { x: 48, y: 340, width: 1824, height: 220 },
            size: 64,
            color: '#fde68a',
            align: 'left',
            label: 'TODAY',
            lang: 'gu',
          },
          {
            id: 'q',
            kind: 'quote',
            frame: { x: 48, y: 620, width: 1824, height: 420 },
            size: 56,
            color: '#ffffff',
            align: 'left',
            label: 'QUOTE OF THE DAY',
          },
        ],
      });
      if (!layout.ok) throw new Error(layout.message);
      // The hall's languages, in Screens since Session 55 (the hall's and the lobby's idle rotation, and the quotes
      // for the quote box, were set here until Session 55 took the idle rotation out).
      await d.screens.setGroupLanguages(hall, ['sa-gu', 'translit', 'gu']);
      await d.stageLayouts.choose(layout.id);
      await d.messages.create({
        name: 'Placeholder today',
        template: 'Today: {date}',
        fields: { date: { kind: 'samvat', lang: 'en' } },
      });
      return { screens };
    },
    { files },
  );
  const outputs = async (name: string): Promise<Page> => {
    const screenId = made.screens[name] ?? '-';
    let found: Page | undefined;
    await expect
      .poll(async () => {
        for (const p of app.windows().filter((w) => w.url().includes('output.html')))
          if ((await p.getByTestId('output-root').getAttribute('data-screen')) === screenId) found = p;
        return found !== undefined;
      })
      .toBe(true);
    if (!found) throw new Error(`no ${name} output`);
    return found;
  };

  // Books: a passage found by its reference, its slides as rows in the middle (Session 55, Part 4: the slide grid
  // went; with no playlist open, the library's chosen presentation or passage fills the middle), its first one up;
  // the loaded texts.
  await closePlaylistIfOpen(win);
  await openLibrary(win);
  await win.getByRole('tab', { name: 'Books' }).click();
  const panel = win.getByTestId('shastra-panel');
  await panel.getByTestId('shastra-reference').fill('PG 14-15');
  await panel.getByTestId('shastra-reference').press('Enter');
  const passage = win.getByTestId('slide-grid');
  await expect(passage).toHaveAttribute('data-presentation-id', 'shastra:pg#14-15');
  await passage.getByTestId('slide-thumb').first().click();
  await expectLiveWords(win, /^Placeholder Granth 14–15 · slide 1 of \d+$/u);
  await win.getByTestId('tool-rail-messages').click();
  await expect(win.getByTestId('tool-rail-messages')).toHaveAttribute('aria-expanded', 'false');
  await panel.getByTestId('shastra-search').fill('placeholder meaning 14');
  await expect(panel.getByTestId('shastra-hit').first()).toContainText('Placeholder Granth 14');
  await win.setViewportSize({ width: 1280, height: 720 });
  await shot(win, 'shastra-tab');
  await win.setViewportSize({ width: 1600, height: 900 });
  await panel.getByTestId('shastra-search').fill('');
  await panel.getByTestId('open-shastra-texts').click();
  await expect(win.getByTestId('shastra-texts-dialog')).toBeVisible();
  await shot(win, 'shastra-texts');
  await win.getByRole('button', { name: 'Close Books' }).click();
  await shot(await outputs('Placeholder hall'), 'output-shastra');

  // A playlist item's timers: the playlist open in the middle again.
  await closeLibrary(win);
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await win.getByTestId('playlist-item').filter({ hasText: KIRTAN }).click({ button: 'right' });
  await openMore(win);
  await win.getByRole('menuitem', { name: 'Timers when it goes up…' }).click();
  await win.getByTestId('timer-cues').getByTestId('add-timer-cue').click();
  await shot(win, 'timer-cues');
  await win.getByTestId('timer-cues').getByRole('button', { name: 'Cancel' }).click();

  // Samvat and tithi: the Calendar dialog, and the stage screen's clock, Samvat and quote boxes. Its button is in the
  // Timers tool's body, one body open at a time under the rail (running() left Messages chosen).
  await openToolPanel(win, 'timers');
  await win.getByTestId('open-calendar').click();
  await expect(win.getByTestId('calendar-dialog')).toBeVisible();
  await shot(win, 'calendar-dialog');
  await win.getByRole('button', { name: 'Close the calendar' }).click();
  await shot(await outputs('Placeholder stage'), 'output-stage-samvat');
  // (The idle rotation's dialog and pictures, idle-dialog.png, output-idle-picture.png and output-idle-quote.png,
  // were taken here until Session 55 took the idle rotation out.)
  await app.close();
});

test('output nodes: the node’s window, Screens with a node, pairing, the dashboard and its warning (Session 13)', async () => {
  test.setTimeout(240_000);
  const main = await launchMain({ DRASHTI_TEST_COMPUTER_NAME: 'Placeholder Mandir Mac' });
  const node = await launchNode({ DRASHTI_TEST_COMPUTER_NAME: 'Placeholder Lobby PC' });
  try {
    await node.page.setViewportSize({ width: 1280, height: 720 });
    await shot(node.page, 'node-window-unpaired');
    // Main offering a code, then the node paired.
    await main.win.setViewportSize({ width: 1920, height: 1080 });
    await main.win.getByRole('button', { name: 'Screens', exact: true }).click();
    await nodeCode(main.win);
    await expect(main.win.getByTestId('node-pairing')).toBeVisible();
    await main.win.getByTestId('nodes-section').scrollIntoViewIfNeeded();
    await madeUp(main.win.getByTestId('node-pairing-code'));
    await shot(main.win, 'screens-pair-node');
    await main.win.getByRole('button', { name: 'Close screens' }).click();
    const nodeId = await pairNode(main, node);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-nodes-'));
    const words = join(dir, 'Placeholder Node Kirtan.txt');
    writeFileSync(words, '[Verse]\nPlaceholder line one on every screen\nPlaceholder line two\n');
    const backdrop = makeScene(join(dir, 'Placeholder hall backdrop.png'), 'evening');
    const [id = ''] = await main.win.evaluate(
      async (files) => {
        const d = (globalThis as PageGlobals).drashti;
        const r = await d.library.importPaths(files);
        if (!r.ok) throw new Error(r.message);
        const report = await d.library.getImportReport(r.run.id);
        return files.map((f) => report?.items.find((i) => i.sourcePath === f)?.target?.id ?? '');
      },
      [words, backdrop],
    );
    await setUpScreen(main.win, 'Placeholder Hall', 1);
    await expect
      .poll(async () =>
        main.win.evaluate(
          async (n) =>
            (await (globalThis as PageGlobals).drashti.screens.get()).nodes.find((x) => x.id === n)?.displays
              .length ?? 0,
          nodeId,
        ),
      )
      .toBeGreaterThanOrEqual(2);
    await main.win.evaluate(
      async ({ nodeId, id }) => {
        const d = (globalThis as PageGlobals).drashti;
        const s = await d.screens.get();
        const group = s.groups.find((g) => g.name === 'Placeholder Hall');
        const n = s.nodes.find((x) => x.id === nodeId);
        const r = await d.screens.assignNodeDisplay(group?.id ?? '', nodeId, n?.displays[1]?.id ?? -1);
        if (!r.ok) throw new Error(r.message);
        const media = await d.library.listMedia();
        const bg = media.find((m) => m.name.startsWith('Placeholder hall backdrop'));
        if (bg)
          await d.engine.dispatch({
            type: 'setBackground',
            background: { kind: 'media', mediaId: bg.id, media: 'image', fit: 'fill', loop: false },
          });
        await d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex: 0 });
      },
      { nodeId, id },
    );
    await outputPage(node.app);
    await expect
      .poll(async () => (await nodeView(node.page)).displays.some((d) => d.screen?.showing))
      .toBe(true);
    await shot(node.page, 'node-window');
    // A node's Save Diagnostics (Session 17): its window says where the file went.
    const desktop = mkdtempSync(join(tmpdir(), 'drashti-shots-node-desktop-'));
    await node.app.evaluate(({ app }, folder) => {
      app.setPath('desktop', folder);
    }, desktop);
    await chooseMenuItem(node.app, 'save-diagnostics');
    await expect(node.page.getByTestId('node-notice')).toContainText('Diagnostics saved on the Desktop');
    await shot(node.page, 'node-diagnostics-saved');
    // Screens, with the node and its displays.
    await main.win.getByRole('button', { name: 'Screens', exact: true }).click();
    await main.win.getByTestId('nodes-section').scrollIntoViewIfNeeded();
    await shot(main.win, 'screens-with-node');
    await main.win.getByRole('button', { name: 'Close screens' }).click();
    // The dashboard, with both pictures.
    await main.win.getByTestId('screens-summary').click();
    const dashboard = main.win.getByTestId('screens-dashboard');
    await expect(dashboard.getByTestId('dashboard-thumb')).toHaveCount(2, { timeout: 20_000 });
    await shot(main.win, 'screens-dashboard');
    await main.win.setViewportSize({ width: 1280, height: 720 });
    await shot(main.win, 'screens-dashboard-1280x720');
    await dashboard.getByRole('button', { name: 'Close the dashboard' }).click();
    // The node goes: the status bar's warning.
    await node.app.close();
    await expect(main.win.getByTestId('node-warning')).toBeVisible({ timeout: 20_000 });
    await main.win.setViewportSize({ width: 1920, height: 1080 });
    await shot(main.win, 'operator-node-offline');
  } finally {
    await node.app.close().catch(() => undefined);
    await main.app.close();
  }
});

test('music, markers, scheduled backups, and Simple Mode with music (Session 14)', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 800 });
  await operatorReady(win);
  await running(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-14-'));
  const toneOne = makeTestTone(join(dir, 'Placeholder tone one.wav'), { seconds: 40, hz: 440 });
  const toneTwo = makeTestTone(join(dir, 'Placeholder tone two.wav'), { seconds: 50, hz: 330 });
  const clip = makeScene(join(dir, 'Placeholder marked clip.mp4'), 'sunrise', {
    seconds: 6,
    size: '640x360',
  });
  await win.evaluate(
    async (files) => {
      const d = (globalThis as PageGlobals).drashti;
      const r = await d.library.importPaths(files);
      if (!r.ok) throw new Error(r.message);
      const media = await d.library.listMedia();
      const tones = media.filter((m) => m.name.startsWith('Placeholder tone')).map((m) => m.id);
      const list = await d.music.create('Placeholder before sabha');
      if (!list.ok || !list.id) throw new Error('not made');
      await d.music.addTracks(list.id, tones, null);
    },
    [toneOne, toneTwo, clip],
  );

  // The Music panel, playing.
  await openSection(win, 'audio');
  const music = win.getByTestId('music-panel');
  await music.scrollIntoViewIfNeeded();
  await music.getByTestId('music-play').click();
  await expect(music.getByTestId('music-now')).toContainText('Placeholder tone');
  // The window tall enough for all of it, to the switch at its end.
  const audio = win.getByTestId('audio-group');
  await win.setViewportSize({ width: 1280, height: 1300 });
  await audio.scrollIntoViewIfNeeded();
  await expect(audio).toBeInViewport({ ratio: 1 });
  await part(win, 'music-panel', [audio], 8);
  await win.setViewportSize({ width: 1280, height: 800 });

  // Setting markers on a video, then its jumps under the live picture.
  await openLibrary(win);
  await win.getByRole('tab', { name: 'Media' }).click();
  await win.getByTestId('media-markers').first().click();
  const markers = win.getByTestId('edit-video');
  await markers.getByTestId('markers-start').fill('0:01.0');
  await markers.getByTestId('markers-end').fill('0:05.0');
  await markers.getByRole('button', { name: 'More', exact: true }).click();
  const preview = markers.getByTestId('edit-video-preview');
  await expect.poll(() => preview.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(1);
  for (const [at, name] of [
    [2, 'Placeholder verse'],
    [3.5, 'Placeholder chorus'],
  ] as const) {
    await preview.evaluate((v: HTMLVideoElement, t) => {
      v.currentTime = t;
    }, at);
    await expect.poll(() => preview.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(at, 1);
    await markers.getByTestId('marker-name').fill(name);
    await markers.getByTestId('marker-add').click();
  }
  // Played for a moment: after a jump alone the player goes on showing that it is loading.
  await preview.evaluate(async (v: HTMLVideoElement) => {
    await v.play();
    v.pause();
  });
  await shot(win, 'markers-dialog');
  await markers.getByTestId('markers-save').click();
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const video = (await d.library.listMedia()).find((m) => m.kind === 'video');
    await d.engine.dispatch({
      type: 'setBackground',
      background: { kind: 'media', mediaId: video?.id ?? '', media: 'video', fit: 'fill', loop: true },
    });
  });
  await expect(win.getByTestId('marker-jumps')).toContainText('Placeholder chorus');
  await openToolPanel(win, 'messages');
  await win.setViewportSize({ width: 1280, height: 1000 });
  await part(win, 'marker-jumps', [win.getByTestId('column-right'), win.getByTestId('all-tools-key')]);
  await win.setViewportSize({ width: 1280, height: 800 });

  // Scheduled backups: a folder, weekdays at 03:00.
  const drive = mkdtempSync(join(tmpdir(), 'Placeholder backup drive-'));
  await win.evaluate(async (folder) => {
    const d = (globalThis as PageGlobals).drashti;
    const { schedule } = await d.backups.view();
    await d.backups.save({ ...schedule, folder, enabled: true, time: '03:00', keep: 5 });
  }, drive);
  await chooseMenuItem(app, 'scheduled-backups');
  const backups = win.getByTestId('backups-dialog');
  await expect(backups.getByTestId('backups-next')).toContainText('03:00');
  await says(backups.getByTestId('backups-folder'), 'Placeholder USB stick');
  await shot(win, 'scheduled-backups');
  await backups.getByRole('button', { name: 'Close', exact: true }).click();

  // Simple Mode with music playing (roles and their PINs, pictured here until Session 54, are gone: E5): its time bar
  // under Next and Back says what plays (Session 55, Part 18: no Audio panel or music strip of its own).
  await win.setViewportSize({ width: 1280, height: 720 });
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const list = (await d.music.view()).playlists.find((p) => p.name === 'Placeholder before sabha');
    if (list) await d.music.play(list.id);
  });
  await simpleModeButton(win).dblclick();
  await expect(win.getByTestId('simple-mode').getByTestId('time-bars')).toBeVisible();
  await win.setViewportSize({ width: 1280, height: 1000 });
  await part(win, 'simple-mode-music', [win.getByTestId('column-right')]);
  await app.close();
});

test('updates: the Updates dialog, the status bar, and a node offering to match Main (Session 14)', async () => {
  test.setTimeout(240_000);
  const release = await releaseServer({ '9.9.9': randomBytes(1024 * 1024) }, '9.9.9');
  const installLog = join(mkdtempSync(join(tmpdir(), 'drashti-shots-update-')), 'install.json');
  try {
    const { app } = await launchApp({
      DRASHTI_UPDATE_URL: release.base,
      DRASHTI_TEST_UPDATE_INSTALL: installLog,
    });
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1280, height: 720 });
    await operatorReady(win);
    await chooseMenuItem(app, 'check-for-updates');
    const dialog = win.getByTestId('updates-dialog');
    await dialog.getByTestId('updates-check').click();
    await expect(dialog.getByTestId('updates-offer')).toContainText('Drashti 9.9.9');
    await shot(win, 'updates-offer');
    await dialog.getByTestId('updates-download').click();
    await expect(dialog.getByTestId('updates-ready')).toContainText('Downloaded and checked', {
      timeout: 30_000,
    });
    await dialog.getByTestId('updates-install-on-quit').click();
    await expect
      .poll(
        async () =>
          (await win.evaluate(() => (globalThis as PageGlobals).drashti.updates.view())).installOnQuit,
      )
      .toBe(true);
    await shot(win, 'updates-ready');
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(win.getByTestId('update-status')).toContainText('installs when Drashti quits');
    await shot(win, 'update-status');
    await app.close();
  } finally {
    release.close();
  }
  // Main on this Drashti's own version, the node on the one before (Session 55: the picture showed test versions), as
  // when Main was updated first.
  const mains = await releaseServer({ [VERSION]: randomBytes(256 * 1024) }, VERSION);
  const main = await launchMain({
    DRASHTI_TEST_VERSION: VERSION,
    DRASHTI_TEST_COMPUTER_NAME: 'Placeholder Mandir Mac',
  });
  const node = await launchNode({
    DRASHTI_TEST_VERSION: VERSION_BEFORE,
    DRASHTI_TEST_COMPUTER_NAME: 'Placeholder Lobby PC',
    DRASHTI_UPDATE_URL: mains.base,
    DRASHTI_TEST_UPDATE_INSTALL: installLog,
  });
  try {
    await node.page.setViewportSize({ width: 1280, height: 720 });
    await typePairing(node.page, main.port, await nodeCode(main.win));
    const offer = node.page.getByTestId('node-update');
    await expect(offer).toContainText(`Main runs Drashti ${VERSION}; this node runs ${VERSION_BEFORE}`);
    await offer.getByTestId('node-update-check').click();
    await expect(offer.getByTestId('node-update-download')).toBeVisible();
    await madeUp(node.page.getByTestId('node-pair-form').getByLabel('Code'));
    await shot(node.page, 'node-update-offer');
  } finally {
    await node.app.close().catch(() => undefined);
    await main.app.close();
    mains.close();
  }
});

test('imported PDF slides and a notice explaining a damaged deck', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1' });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  const output = await outputPage(app);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-pictures-'));
  const pdf = join(dir, 'Placeholder announcements.pdf');
  writeFileSync(
    pdf,
    makeTestPdf([
      {
        width: 520,
        height: 292,
        color: [30, 58, 138],
        text: 'Placeholder page one',
        note: 'Placeholder note, page one',
      },
      { width: 390, height: 292, color: [127, 29, 29], text: 'Placeholder page two' },
      { width: 520, height: 292, color: [20, 83, 45], text: 'Placeholder page three' },
    ]),
  );
  const deck = join(dir, 'Placeholder deck.pptx');
  writeFileSync(deck, Buffer.from('PK\u0003\u0004 placeholder, cut short'));
  await openLibrary(win);
  await dropFiles(win, win.getByTestId('library-drop'), [pdf, deck]);
  await expect(win.getByTestId('import-notice').filter({ hasText: 'Placeholder deck.pptx' })).toContainText(
    'This file looks damaged',
    { timeout: 60_000 },
  );
  await expect(win.getByTestId('import-report')).toHaveCount(0);
  await shot(win, 'pictures-report');
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: /^Placeholder announcements/u })
    .click();
  // An import with a problem says so in the status bar, in the warning colour (Session 16).
  await expect(win.getByTestId('import-result').getByLabel('Problems')).toBeVisible();
  await win.getByTestId('slide-thumb').nth(1).click();
  await expect(win.getByTestId('live-text')).toContainText('slide 2 of 3');
  await shot(win, 'pictures-slides');
  await shot(output, 'output-pictures-page');
  await app.close();
});

test('Import from a Link: the Dropbox paste field, status and failure notices', async () => {
  test.setTimeout(300_000);
  const work = mkdtempSync(join(tmpdir(), 'drashti-shots-link-'));
  const video = makeScene(join(work, 'big.mp4'), 'sunrise', { seconds: 1, size: '3840x2160' });
  // A slide Drashti cannot draw itself (a shadow), so the deck still needs PowerPoint or Keynote and its notice shows:
  // since IM-6 (Session 57) a still deck Drashti can draw comes in with no converter.
  const deck = join(work, 'Placeholder deck.pptx');
  writeFileSync(
    deck,
    makeTestPptx([{ color: '1E3A8A', text: 'Placeholder slide', notes: 'Placeholder note' }]),
  );
  await addTestPptxShadow(deck);
  const zip = makeZip([
    { name: 'Placeholder deck.pptx', data: readFileSync(deck) },
    { name: 'Videos/Placeholder 2160p.mp4', data: readFileSync(video) },
    { name: 'Read me.txt', data: 'placeholder words' },
  ]);
  const standIn = await dropboxStandIn(
    {},
    { shotAAAAAAAAAAA: { name: 'Placeholder sabha folder.zip', body: zip, type: 'application/zip' } },
  );
  try {
    const { app } = await launchApp({
      DRASHTI_TEST_LINK_ORIGIN: standIn.origin,
      DRASHTI_TEST_DOWNLOADS_DIR: join(work, 'Videos'),
      DRASHTI_TEST_ON_AIR_HOOK: '1',
      DRASHTI_TEST_NO_CONVERTER: '1',
    });
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1280, height: 720 });
    await operatorReady(win);
    await chooseMenuItem(app, 'import-from-link');
    const field = win.getByTestId('link-paste');
    const notices = win.getByTestId('import-notice');
    await expect(field).toBeVisible();
    await shot(win, 'import-link-kind');
    await pasteLink(win, 'https://example.net/placeholder/clip.mp4', false);
    await expect(
      field.getByText('Paste a share link from YouTube or Dropbox.', { exact: true }),
    ).toBeVisible();
    await shot(win, 'import-link-refused');
    await pasteLink(win, folderLink('shotAAAAAAAAAAA'), false);
    await expect(win.getByTestId('link-download')).toBeEnabled();
    await savedIn(win);
    await shot(win, 'import-link-dropbox');
    const onAir = (on: boolean) =>
      app.evaluate((_electron, value) => {
        (globalThis as { drashtiTestOnAir?: (on: boolean) => void }).drashtiTestOnAir?.(value);
      }, on);
    await onAir(true);
    await pasteLink(win, folderLink('shotAAAAAAAAAAA'));
    // Its check or its download, whichever the stream found going.
    await expect(win.getByTestId('link-status')).toContainText('waits while the stream is in use');
    await shot(win, 'import-link-waiting');
    await onAir(false);
    await linkFinished(win, 180_000);
    await expect
      .poll(
        () =>
          win.evaluate(async () =>
            (await (globalThis as PageGlobals).drashti.media.conversions()).find(
              (job) => job.name === 'Placeholder 2160p.mp4',
            ),
          ),
        { timeout: 180_000 },
      )
      .toMatchObject({ maxHeight: 1080, state: 'done' });
    await expect(notices.filter({ hasText: 'Read me.txt' })).toBeVisible();
    await expect(notices.filter({ hasText: 'Placeholder deck' })).toBeVisible();
    // As they come, a stack of cards (alpha.31); then fanned out under the pointer, each to be read.
    const place = win.getByTestId('column-right').getByTestId('notice-place');
    const under = win.getByTestId('sound-levels');
    // High enough for every card whole.
    await win.setViewportSize({ width: 1280, height: 900 });
    await part(win, 'notices-stack', [place, under], 8);
    // By the keyboard: a picture brings a move of the computer's own mouse, and the stack folds again.
    await notices.first().getByRole('button').last().focus();
    await expect(win.locator('[data-stack]')).toHaveCSS('--open', '1');
    await part(win, 'import-link-report', [place, under], 8);
    await win.setViewportSize({ width: 1280, height: 800 });
    for (const button of await notices
      .getByRole('button', { name: 'Dismiss import notice' })
      .all()
      .then((buttons) => buttons.reverse()))
      await button.click();
    await expect(win.getByTestId('link-show-saved')).toBeVisible();
    await shot(win, 'import-link-saved');
    await app.close();
  } finally {
    await standIn.close();
  }
});

/** The two folders a link's window names: on the computer taking the pictures, a temporary one's long path. */
async function savedIn(win: Page) {
  await says(win.getByTestId('link-folder'), 'Movies/Drashti');
  const captions = win.getByTestId('link-captions-folder');
  if (await captions.isVisible()) await says(captions, 'Documents/Placeholder captions');
}

test('Import from a Link, YouTube: the paste field, video and Audio progress, and a refusal', async () => {
  test.setTimeout(300_000);
  test.skip(!testFfmpeg(), 'FFmpeg is not fetched here');
  const work = mkdtempSync(join(tmpdir(), 'drashti-shots-youtube-'));
  const fake = join(__dirname, '../helpers/shows/fake-yt-dlp.cjs');
  const link = 'https://youtu.be/AAAAAAAAAAA?si=placeholderShare';
  const launch = async (config: Record<string, unknown>) => {
    const { app } = await launchApp({
      DRASHTI_TEST_FAKE_YT_DLP: fake,
      DRASHTI_TEST_FAKE_YT_DLP_CONFIG: JSON.stringify({
        title: 'Placeholder sabha video',
        duration: 3725,
        ...config,
      }),
      DRASHTI_TEST_DOWNLOADS_DIR: join(work, 'Videos'),
    });
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1280, height: 720 });
    await operatorReady(win);
    return { app, win };
  };
  const captions = (lang: string) => [
    { ext: 'vtt', url: `https://captions.invalid/placeholder?lang=${lang}` },
  ];
  const first = await launch({
    steps: 400,
    stepMs: 200,
    subtitles: { gu: captions('gu'), en: captions('en') },
  });
  await chooseMenuItem(first.app, 'import-from-link');
  await first.win.getByTestId('link-text').fill('https://youtu.be/AAAAAAAAAAA');
  await expect(first.win.getByText('Captions: 2 languages')).toBeVisible({ timeout: 20_000 });
  await savedIn(first.win);
  await shot(first.win, 'import-link-youtube');
  await pasteLink(first.win, link);
  await expect(first.win.getByTestId('link-status')).toContainText('Downloading from YouTube', {
    timeout: 60_000,
  });
  expect((await linkView(first.win)).choice).toEqual({ type: 'mp4', height: 1080 });
  await letTimePass(first.win, 1500, 'the docs’ picture: the download has made some progress');
  await shot(first.win, 'import-link-youtube-going');
  await first.win.getByTestId('link-stop').click();
  await expect.poll(async () => (await linkView(first.win)).phase).toBe('stopped');
  await openSection(first.win, 'audio');
  await first.win.getByTestId('music-empty').getByRole('button', { name: 'From a Link…' }).click();
  await first.win.getByTestId('link-text').fill('https://youtu.be/AAAAAAAAAAA');
  await savedIn(first.win);
  await shot(first.win, 'import-link-youtube-mp3');
  await first.app.close();

  const saved = await launch({});
  await chooseMenuItem(saved.app, 'import-from-link');
  await pasteLink(saved.win, link);
  await linkFinished(saved.win);
  await expect(saved.win.getByTestId('playlist-title')).toHaveText('Placeholder sabha video');
  await shot(saved.win, 'import-link-youtube-saved');
  await saved.app.close();

  const refused = await launch({
    failWith: 'ERROR: [youtube] AAAAAAAAAAA: Private video. Sign in if you have been granted access',
  });
  await chooseMenuItem(refused.app, 'import-from-link');
  await pasteLink(refused.win, link);
  await expect(refused.win.getByTestId('import-notice')).toContainText('Drashti never signs in to YouTube', {
    timeout: 60_000,
  });
  await shot(refused.win, 'import-link-youtube-refused');
  await refused.app.close();
});

test('this session’s playlists: a Dropbox folder as one playlist a folder at a time, a smart playlist, and Repeat Slides going round (Session 26c–d)', async () => {
  test.setTimeout(300_000);
  const work = mkdtempSync(join(tmpdir(), 'drashti-shots-26-'));
  const video = (name: string, scene: Scene): Buffer =>
    readFileSync(makeScene(join(work, name), scene, { seconds: 1, size: '640x360' }));
  const deck = (text: string, color: string) => makeTestPptx([{ color, text, notes: '' }]);
  const folders: Record<string, { name: string; body: Buffer; type: string }> = {};
  const standIn = await dropboxStandIn({}, folders);
  try {
    const { app } = await launchApp({
      DRASHTI_TEST_LINK_ORIGIN: standIn.origin,
      DRASHTI_TEST_DOWNLOADS_DIR: join(work, 'Videos'),
      DRASHTI_TEST_DECK_CONVERTER: '1',
      DRASHTI_TEST_SMART_SCAN_MS: '1000',
      DRASHTI_TEST_SMART_SETTLE_MS: '500',
    });
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.setViewportSize({ width: 1280, height: 720 });
    const { makeDropboxLikeZip } = await import('../../../src/main/import/testing/zip-writer');
    folders['foldSHOTSSHOTSSS'] = {
      name: 'Placeholder Sabha folder.zip',
      type: 'application/zip',
      body: makeDropboxLikeZip([
        { path: 'Opening video.mp4', data: video('a.mp4', 'sunrise') },
        { path: 'Welcome.pptx', data: deck('Placeholder welcome', '1E3A8A') },
        { path: 'Week 1/Katha 2.pptx', data: deck('Placeholder katha two', '7C2D12') },
        { path: 'Week 1/Katha 10.pptx', data: deck('Placeholder katha ten', '14532D') },
        { path: 'Week 1/Videos/Clip A.mp4', data: video('b.mp4', 'garden') },
      ]),
    };
    await chooseMenuItem(app, 'import-from-link');
    await pasteLink(win, folderLink('foldSHOTSSHOTSSS'));
    await expect(win.getByTestId('open-playlist').getByTestId('playlist-title')).toHaveText(
      'Placeholder Sabha folder',
      { timeout: 180_000 },
    );
    await win.keyboard.press('Escape');
    // A folder at a time (Session 44): the top folder's own two items in the middle and Week 1 at the bottom
    // left; then Week 1, chosen there: its own two decks, its Videos folder below, the way back up above them.
    const items = win.getByTestId('open-playlist').getByTestId('playlist-item');
    const folderRows = win.getByTestId('playlist-folders').getByTestId('playlist-folder');
    await expect(items).toHaveCount(2, { timeout: 60_000 });
    await folderRows.filter({ hasText: 'Week 1' }).click();
    await expect(win.getByTestId('playlist-items')).toHaveAttribute('data-folder', 'Week 1');
    await expect(items).toHaveCount(2, { timeout: 60_000 });
    await expect(folderRows).toHaveCount(1, { timeout: 60_000 });
    await expect(folderRows).toHaveAttribute('data-path', 'Week 1 › Videos');
    // Its first deck's slides, rows under its name in the playlist (Session 55: the slides area went).
    await expect(slidesOf(win, /Katha 2/u).first()).toBeVisible();
    await part(
      win,
      'dropbox-playlist',
      [win.getByTestId('column-left'), win.getByTestId('centre-playlist')],
      6,
    );

    // A smart playlist following a folder of placeholder pictures.
    const smart = join(work, 'Placeholder Lobby folder');
    mkdirSync(join(smart, 'Morning'), { recursive: true });
    makeScene(join(smart, 'Placeholder welcome.png'), 'evening');
    makeScene(join(smart, 'Morning', 'Placeholder darshan.png'), 'lamps');
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] });
    }, smart);
    await win.getByRole('button', { name: 'New playlist or folder' }).click();
    await win.getByRole('menuitem', { name: 'Smart Playlist from a Folder…' }).click();
    // Its top folder's own picture in the middle, the Morning folder at the bottom left.
    await expect(win.getByTestId('open-playlist').getByTestId('playlist-title')).toHaveText(
      'Placeholder Lobby folder',
    );
    await expect(items).toHaveCount(1, { timeout: 60_000 });
    await expect(folderRows).toHaveCount(1, { timeout: 60_000 });
    await expect(folderRows).toHaveAttribute('data-path', 'Morning');
    // One click on it puts it up too (Session 54): its card LIVE, as an operator's click leaves it.
    await items.first().click();
    await expect(items.first()).toHaveAttribute('data-live', 'true');
    await says(win.getByTestId('smart-folder'), 'Pictures/Placeholder Lobby folder');
    await part(
      win,
      'smart-playlist',
      [win.getByTestId('column-left'), win.getByTestId('centre-playlist')],
      6,
    );

    // Repeat Slides going round: LIVE says so, with Stop (Esc).
    await win.getByRole('button', { name: 'New playlist or folder' }).click();
    await win.getByRole('menuitem', { name: 'Repeat Slides' }).click();
    await win.getByRole('textbox', { name: 'Playlist name' }).fill('Placeholder Lobby pictures');
    await win.keyboard.press('Enter');
    const repeatId =
      (await win
        .getByTestId('playlist-node')
        .filter({ hasText: 'Placeholder Lobby pictures' })
        .getAttribute('data-node-id')) ?? '';
    await win.evaluate(async (id) => {
      const d = (globalThis as PageGlobals).drashti;
      const pictures = (await d.library.listMedia()).filter((m) => m.kind === 'image');
      await d.playlists.addItems(
        id,
        null,
        pictures.map((m) => ({ kind: 'media' as const, mediaId: m.id })),
      );
    }, repeatId);
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder Lobby pictures' }).click();
    await win.getByTestId('repeat-start').click();
    await expect(win.getByTestId('live-repeating')).toBeVisible();
    // Its rows in the middle, the step up marked (Session 55: the slides area went), its fade of a second over.
    await letTimePass(win, 1500, 'the first picture fades in');
    await part(win, 'repeat-slides', [
      win.getByTestId('centre-playlist'),
      win.getByTestId('column-right'),
      win.getByTestId('all-tools-key'),
    ]);
    await win.getByTestId('live-repeat-stop').click();
    await app.close();
  } finally {
    await standIn.close();
  }
});

test('this session’s videos and pictures: the timeline with Save as MP4, the Picture editor, and the live zoom (Session 26e)', async () => {
  test.setTimeout(240_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-26e-'));
  const clip = makeScene(join(dir, 'Placeholder Katha video.mp4'), 'sunrise', {
    seconds: 30,
    size: '640x360',
  });
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1280, height: 720 });
  const picture = makeScene(join(dir, 'Placeholder hall.png'), 'stage');
  const [, pictureId = ''] = await importAndGetIds(win, [clip, picture]);
  await openLibrary(win);
  await win.getByRole('tab', { name: 'Media' }).click();
  await win
    .getByTestId('media-row')
    .filter({ hasText: 'Placeholder Katha video' })
    .getByTestId('media-markers')
    .click();
  const markers = win.getByTestId('edit-video');
  await expect(markers.getByTestId('timeline').locator('img[data-still]')).toHaveCount(10, {
    timeout: 60_000,
  });
  await markers.getByTestId('markers-start').fill('0:07.4');
  await markers.getByTestId('markers-end').fill('0:22.0');
  await shot(win, 'video-trim');
  await win.setViewportSize({ width: 1280, height: 1150 });
  await markers.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(markers.getByTestId('markers-keyframe')).toContainText('the nearest clean frame', {
    timeout: 20_000,
  });
  await markers.getByTestId('markers-keyframe').scrollIntoViewIfNeeded();
  await shot(win, 'video-timeline');
  await win.setViewportSize({ width: 1280, height: 720 });
  // Closing asks about the changed start and end first: they are thrown away.
  await win.keyboard.press('Escape');
  await win.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect(markers).toHaveCount(0);
  await win
    .getByTestId('media-row')
    .filter({ hasText: 'Placeholder hall' })
    .getByTestId('media-picture')
    .click();
  const editor = win.getByTestId('picture-editor');
  await expect(editor).toBeVisible();
  await editor.getByTestId('pe-zoom').evaluate((el) => {
    const input = el as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '160');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await editor.getByTestId('pe-auto').click();
  await shot(win, 'picture-editor');
  await editor.getByTestId('pe-save').click();
  // The live zoom, under LIVE.
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'setBackground',
        background: { kind: 'media', mediaId: id, media: 'image', fit: 'fit', loop: false },
      }),
    pictureId,
  );
  await win.getByTestId('live-zoom-in').click();
  await expect(win.getByTestId('live-zoom-keep')).toBeVisible();
  // The pointer off the zoom's buttons: zoomed in, Keep this zoom comes in and the reset button slides under the pointer,
  // whose tip ("Back to the picture as it is kept") covered Next in B's picture (run 48258556562). The zoom's level has
  // no tip, and at 1280 × 720 the spot used for operator-kirtan-languages is on the bottom strip's buttons.
  await win.getByTestId('live-zoom-level').hover();
  await expect(win.getByRole('tooltip')).toHaveCount(0);
  await part(
    win,
    'live-zoom',
    [win.getByTestId('live-preview'), win.getByTestId('live-zoom'), win.getByTestId('all-tools-key')],
    5,
  );
  await app.close();
});

test('Screens with its three cards: the projector, the stage screen and YouTube (Session 26 step 13)', async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '2' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await dressed(win);
  await setUpScreen(win, 'Placeholder hall', 0);
  await setUpScreen(win, 'Placeholder stage', 1);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const stage = (await d.screens.get()).groups.find((g) => g.name === 'Placeholder stage');
    if (stage) await d.screens.setGroupRole(stage.id, 'stage');
    const kirtan = (await d.library.listPresentations()).find((p) => p.name.startsWith('Sample kirtan'));
    if (kirtan) await d.engine.dispatch({ type: 'goLive', presentationId: kirtan.id, slideIndex: 0 });
  });
  await win.setViewportSize({ width: 1440, height: 1500 });
  await win.getByRole('button', { name: 'Screens', exact: true }).click();
  const cards = win.getByTestId('screens-cards');
  await expect(cards.getByTestId('screens-card-stage').getByTestId('card-shows')).toBeVisible();
  await expect(cards.getByTestId('youtube-preview')).toHaveAttribute('data-kind', 'still');
  await part(win, 'screens-cards', [cards]);
  await win.setViewportSize({ width: 1280, height: 720 });
  // Under the cards: where the sound goes, and each display with its job.
  await win.getByTestId('sound-output').evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
  });
  await shot(win, 'screens');
  await app.close();
});

// Every built-in theme in the Themes window (themes-builtin.png and theme-<key>.png, Session 26 step 14) was taken here
// until Session 55 took Themes out of the window.

test('a stopped screen’s notice at the top of the window (Session 26h)', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_GIVE_UP: '1' });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await dressed(win);
  const screenId = await setUpScreen(win, 'Placeholder hall', 0);
  const out = await outputPage(app);
  await outputReady(out);
  // The sample kirtan up (Session 55: the tests' Language test slides are never in a picture).
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const id =
      (await d.library.listPresentations()).find((p) => p.name.startsWith('Sample kirtan'))?.id ?? '';
    await d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex: 0 });
  });
  await expectLiveWords(win, 'Sample kirtan (placeholder) · slide 1 of', true);
  // As a screen that kept failing does: given up on, until Try again.
  await app.evaluate((_electron, id) => {
    (globalThis as unknown as { drashtiTestGiveUp?: (screenId: string) => void }).drashtiTestGiveUp?.(id);
  }, screenId);
  await part(win, 'screen-stopped-notice', [win.getByTestId('screen-stopped-notice')], 64);
  await app.close();
});

/*
 * Lower Thirds (Session 44, in Macros' place), for the operator's guide (Session 45): the panel open under More
 * tools with a placeholder lower third up over the kirtan (its button says Hide, and LIVE shows it); and the Lower
 * Thirds studio (Session 55, Part 16), a window of its own, finding an animation by its words, the lower third held
 * in its live preview.
 */
test('Lower Thirds: the panel with one up, and the studio finding an animation (Sessions 44 and 55)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 800 });
  await operatorReady(win);
  await placeholderShow(win);
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  // Its slides are rows under its name (Session 55).
  await slidesOf(win, KIRTAN).nth(1).click();
  await expect(win.getByTestId('live-text')).toContainText('slide 2 of 5');
  await win.evaluate(async (look) => {
    const made = await (globalThis as PageGlobals).drashti.lowerThirds.save(null, {
      lines: ['Placeholder speaker', 'Placeholder title', 'Placeholder place'],
      look,
      where: 'both',
      animation: 'slide-left-steady',
    });
    if (!made.ok) throw new Error(made.message);
  }, DEFAULT_LOWER_THIRD_LOOK);
  await openSection(win, 'lower-thirds');
  const panel = win.getByTestId('lower-thirds-panel');
  await panel.scrollIntoViewIfNeeded();
  const row = panel.getByTestId('lower-third-row').filter({ hasText: 'Placeholder speaker' });
  await row.getByTestId('lower-third-show').click();
  await expect(row).toHaveAttribute('data-up', 'true');
  await expect(row.getByTestId('lower-third-show')).toHaveText('Hide');
  await expect(win.getByTestId('live-preview').getByTestId('lower-third-layer')).toHaveAttribute(
    'data-lt-phase',
    'still',
  );
  await part(win, 'lower-thirds', [win.getByTestId('column-right'), win.getByTestId('all-tools-key')]);
  // The studio opens on Behind the preview's Wallpaper (alpha.22): a calm placeholder wallpaper chosen for it.
  const wallDir = mkdtempSync(join(tmpdir(), 'drashti-studio-wall-'));
  const [wallId = ''] = await importAndGetIds(win, [
    makeScene(join(wallDir, 'Placeholder wallpaper.png'), 'evening'),
  ]);
  await win.evaluate(async (id) => {
    const d = (globalThis as PageGlobals).drashti;
    const added = await d.wallpapers.add([id], null);
    if (!added.ok) throw new Error(added.message);
    const chosen = await d.wallpapers.choose(added.ids[0] ?? null);
    if (!chosen.ok) throw new Error(chosen.message);
  }, wallId);
  // Edit opens the studio, a window of its own (Session 55, Part 16), on this one.
  await row.getByTestId('lower-third-edit').click();
  const studio = await windowShowing(
    app,
    (p) => p.url().includes('lower-thirds.html'),
    'the Lower Thirds studio',
  );
  await studio.setViewportSize({ width: 1280, height: 800 });
  await expect(studio.getByTestId('lt-studio')).toBeVisible();
  const studioWall = studio.getByTestId('studio-backdrop-wallpaper').locator('img').first();
  await expect
    .poll(() => studioWall.evaluate((img: HTMLImageElement) => img.naturalWidth), {
      message: 'the docs’ picture: the studio’s preview over the placeholder wallpaper',
    })
    .toBeGreaterThan(0);
  await studio.getByRole('tab', { name: 'Animation' }).click();
  await studio.getByTestId('lower-third-search').fill('slide');
  await expect(studio.getByTestId('lower-third-animation').first()).toBeVisible();
  await expect(studio.getByTestId('lower-third-animation-chosen')).toHaveText('Slide in from left');
  await letTimePass(studio, 700, 'the docs’ picture: the studio settles');
  // The preview plays it in, holds it, then takes it out: the picture is taken while it is held.
  const preview = studio.getByTestId('lower-third-preview').getByTestId('lower-third-layer');
  await studio.getByRole('button', { name: 'Play again' }).click();
  await expect(preview).toHaveAttribute('data-lt-phase', 'still');
  await shot(studio, 'lower-thirds-studio');
  await expect(preview, 'still held when the picture was taken').toHaveAttribute('data-lt-phase', 'still', {
    timeout: 1,
  });
  await app.close();
});

test('Zoom: the window for Zoom with the stream’s picture (Session 48; Show a Window…’s picture went with it after alpha.25)', async () => {
  test.setTimeout(120_000);
  // Chromium's fake camera.
  const { app, userData } = await launchApp(
    { DRASHTI_TEST_FAKE_DEVICES: '1' },
    undefined,
    {},
    stageCamera(mkdtempSync(join(tmpdir(), 'drashti-shots-zoom-'))),
  );
  const win = await operatorPage(app);
  await namedDevices(app);
  await win.setViewportSize({ width: 1600, height: 900 });
  await operatorReady(win);
  await running(win, true);

  // The window for Zoom: the stream's picture (the camera with the verse's words as a lower third), nothing else.
  await chooseMenuItem(app, 'zoom-window');
  const isZoom = (p: Page) => p.url().includes('zoom.html');
  const zoom = app.windows().find(isZoom) ?? (await app.waitForEvent('window', { predicate: isZoom }));
  await expect(zoom.getByTestId('zoom-picture')).toHaveAttribute('data-program', '1920x1080', {
    timeout: 30_000,
  });
  await expect
    .poll(() => zoom.evaluate(() => document.querySelector('video')?.videoWidth ?? 0), { timeout: 30_000 })
    .toBeGreaterThan(0);
  // The stream's camera: Chromium's fake one (a moving test pattern), seen once the stream's page is open.
  await expect
    .poll(
      async () =>
        (await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status())).inputs.cameras.length,
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const camera = (await d.stream.status()).inputs.cameras[0] ?? null;
    await d.stream.setInputs(camera, null);
  });
  await expect
    .poll(
      async () =>
        (await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status())).inputs.camera,
      {
        timeout: 30_000,
      },
    )
    .toBe('on');
  await letTimePass(zoom, 2000, 'the docs’ picture: the camera and the lower third settle');
  // Not black (alpha.26's picture run on the CI Mac saved a black zoom-window.png, and this test passed). The middle
  // is the camera, Chromium's fake one: green, its darker green's brightest part about 130 of 255; black reads 0.
  const NOT_BLACK = 64;
  const brightest = (rgb: number[] | null) => Math.max(0, ...(rgb ?? []));
  // Where the window for Zoom is and what its picture does, before (a), before the picture and at the end, whichever
  // check fails (A15). Attached, and one ZOOMDIAG line each in the job's log, which can be read without a download.
  const states: object[] = [];
  const note = async (when: string) => {
    const state = await zoomState(app, zoom, userData, when).catch((error: unknown) => ({
      when,
      error: String(error),
    }));
    states.push(state);
    console.log(`ZOOMDIAG ${JSON.stringify(state)}`);
  };
  try {
    await note('before (a)');
    await expect
      .poll(async () => brightest(await videoMiddle(zoom)), {
        message: 'the middle of the window for Zoom’s video is the camera, not black',
        timeout: 30_000,
      })
      .toBeGreaterThan(NOT_BLACK);
    await note('before the picture');
    await mkdirAndShot(zoom, 'zoom-window');
    // Kept with the test's results, so a red still has the picture: CI uploads docs/screenshots only when the run passes.
    await test.info().attach('zoom-window.png', {
      path: join(folder, 'zoom-window.png'),
      contentType: 'image/png',
    });
    // And the picture as saved: a page's screenshot can miss a video the page itself still plays. At least half of it
    // is not black (the committed one: about 85 %; its lower third is dark, so never all of it).
    expect(
      await pictureNotBlack(zoom, 'zoom-window', NOT_BLACK),
      'the share of zoom-window.png that is not black',
    ).toBeGreaterThanOrEqual(0.5);
  } finally {
    await note('at the end');
    await test.info().attach('zoom-diagnostics.json', {
      body: JSON.stringify(states, null, 2),
      contentType: 'application/json',
    });
  }
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('zoom.html'))
      ?.close();
  });
  await app.close();
});

/*
 * Session 54's windows, for the guides: stage timer layouts, the time bar, a deck with its animations, phones and
 * tablets as a mirror of the operator window, and access by Gmail (the lock screen, the countdown, the stop and the
 * owner's Access List). Placeholder words and generated media only; placeholder Gmails, on the tests' stand-in
 * access list (tests/e2e/helpers/access.ts); a deck's movie made by the tests' stand-in in PowerPoint's place; codes and
 * tokens made at run time, and never in a picture.
 */

/** The output showing this screen (outputs by data-screen). */
async function outputShowing(app: ElectronApplication, screenId: string): Promise<Page> {
  let found: Page | undefined;
  await expect
    .poll(async () => {
      for (const p of outputPages(app))
        if ((await p.getByTestId('output-root').getAttribute('data-screen')) === screenId) found = p;
      return found !== undefined;
    })
    .toBe(true);
  if (!found) throw new Error(`no output for ${screenId}`);
  return found;
}

/** Every animation in sight in the timers' gallery has its picture: they are drawn one after another. */
const timersDrawn = (look: Locator) =>
  expect
    .poll(
      () =>
        look.evaluate((root) => {
          const { top, bottom } = root.getBoundingClientRect();
          return [...root.querySelectorAll('[role="radio"]')].filter((tile) => {
            const box = tile.getBoundingClientRect();
            return box.bottom > top && box.top < bottom && tile.querySelector('[data-first-look]') !== null;
          }).length;
        }),
      { timeout: 60_000 },
    )
    .toBe(0);

test('the animated timers: Style… with those for children, one on the hall’s screens, and the countdown to the start (alpha.31)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 800 });
  await operatorReady(win);
  await running(win);
  await setUpScreen(win, 'Placeholder hall', 0);
  const hall = await outputPage(app);
  await outputReady(hall);
  await hall.emulateMedia({ reducedMotion: 'no-preference' });
  // The message off: the timer alone on the screen.
  await win.getByTestId('messages').getByRole('button', { name: 'Take off' }).click();
  const timers = await openToolPanel(win, 'timers');
  await timers.getByRole('button', { name: 'Countdown to the start…' }).click();
  const start = timers.getByRole('button', { name: 'Countdown to the start…' });
  await typeTime(timers.getByTestId('start-countdown').getByLabel('The sabha’s time'), '18:30');
  await part(win, 'countdown-to-start', [start, timers.getByTestId('start-countdown')], 3);
  await start.click();
  const row = timers.getByTestId('timer-row').first();
  await row.getByRole('button', { name: 'How it looks for the audience…' }).click();
  const look = win.getByTestId('timer-look');
  await look.getByTestId('timer-digits-elephant').click();
  await look.getByTestId('timer-digits-elephant').scrollIntoViewIfNeeded();
  await expect(look.getByText('For children', { exact: true })).toBeInViewport();
  await expect(look.getByTestId('timer-look-end')).toBeVisible();
  await win.mouse.move(700, 2);
  await timersDrawn(look);
  await letTimePass(win, 2000, 'the docs’ picture: the preview’s animation has come in');
  await shot(win, 'timer-style', false, true);
  await look.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(look).toBeHidden();
  await row.getByRole('button', { name: 'Show for the audience' }).click();
  await expect(hall.locator('[data-layer="timer"] canvas[data-timer-show]')).toBeVisible({ timeout: 20_000 });
  await letTimePass(hall, 4000, 'the docs’ picture: the animation is well under way');
  await shot(hall, 'timer-on-screens', false, true);
  await app.close();
});

test('Combine videos…: three in the order they will play; and a video’s frames, browsed in Media (alpha.31)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 800 });
  await operatorReady(win);
  await placeholderShow(win);
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-combine-'));
  const names = ['Film 1', 'Film 2', 'Film 3'];
  await importAndGetIds(
    win,
    names.map((name, i) =>
      makeScene(join(dir, `${name}.mp4`), (['sunrise', 'garden', 'evening'] as const)[i] ?? 'lamps', {
        seconds: 8 + i * 5,
        size: '640x360',
      }),
    ),
  );
  await openLibrary(win);
  await win.getByTestId('library-tab-media').click();
  const media = (name: string) => win.getByTestId('media-item').filter({ hasText: name }).first();
  // Their frames are prepared while the show is idle; the first one's are browsed.
  for (const name of [...names].reverse()) {
    const frames = win.getByRole('slider', { name: `Browse frames of ${name}` });
    await expect(frames).toBeVisible({ timeout: 40_000 });
    await frames.focus();
    await expect(frames).toHaveAttribute('aria-valuetext', /^Approximate frame at/u, { timeout: 40_000 });
  }
  for (let i = 0; i < 6; i++) await win.keyboard.press('ArrowRight');
  await part(
    win,
    'media-frames',
    [win.getByTestId('media-row').first(), win.getByTestId('media-row').nth(2)],
    2,
  );
  for (const [i, name] of names.entries())
    await media(name).click(
      i === 0 ? {} : { modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] },
    );
  await media(names[2] ?? '').click({ button: 'right' });
  await win.getByRole('menuitem', { name: 'Combine videos…', exact: true }).click();
  await expect(win.getByTestId('combine-videos-row')).toHaveCount(3);
  await letTimePass(win, 1500, 'the docs’ picture: the three videos’ own pictures');
  await shot(win, 'combine-videos');
  await app.close();
});

test('stage timer layouts: New from a Template…, a timer box’s settings, the Stage screen panel’s timer, and the stage screen over the audience (Session 54)', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1600, height: 900 });
  await operatorReady(win);
  await running(win);
  // The hall's screen (the kirtan's verse over a colour) and a stage screen, each a window of its own.
  await setUpScreen(win, 'Placeholder hall', 0);
  const stageId = await setUpScreen(win, 'Placeholder stage', 1);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const stage = (await d.screens.get()).groups.find((g) => g.name === 'Placeholder stage');
    const set = await d.screens.setGroupRole(stage?.id ?? '', 'stage');
    if (!set.ok) throw new Error(set.message);
    await d.engine.dispatch({ type: 'setBackground', background: { kind: 'color', color: '#1f3a5f' } });
  });
  const stage = await outputShowing(app, stageId);

  // New from a Template…, from the Stage screen panel's Edit layout…: Countdown chosen, its length and its
  // timer's name as it offers them.
  await openSection(win, 'stage');
  await win.getByTestId('stage-edit-layout').click();
  const editor = win.getByTestId('stage-layout-editor');
  await expect(editor).toBeVisible();
  await editor.getByTestId('stage-layout-from-template').click();
  const dialog = win.getByTestId('stage-template-dialog');
  await dialog.getByRole('radio', { name: 'Countdown', exact: true }).click();
  await expect(dialog.getByTestId('stage-template-length')).toHaveValue('5:00');
  await expect(dialog.getByTestId('stage-template-name')).toHaveValue('Stage countdown');
  await shot(win, 'stage-template-dialog');

  // Timer and clock over the audience made instead, with a new countdown of 5:00, chosen for the stage at once.
  await dialog.getByRole('radio', { name: 'Timer and clock over the audience', exact: true }).click();
  await dialog.getByTestId('stage-template-make').click();
  await expect(dialog).toHaveCount(0);
  await expect(editor.getByTestId('stage-layout-name')).toHaveValue('Timer and clock over the audience');
  // Its timer box chosen: its place and look, and its timer's own settings.
  await editor.getByTestId('stage-box-list').getByRole('button', { name: 'Timer', exact: true }).click();
  const timerLook = editor.getByTestId('stage-box-timer-look');
  await expect(timerLook).toBeVisible();
  await timerLook.scrollIntoViewIfNeeded();
  await shot(win, 'stage-timer-box');
  await editor.getByRole('button', { name: 'Close stage layouts' }).click();
  await expect(editor).toHaveCount(0);

  // The Stage screen panel: the layout's timer, with what it counts down from, started there.
  const panel = win.getByTestId('stage-message-control');
  const row = panel.getByTestId('stage-timer-row');
  await expect(row).toHaveCount(1);
  await row.getByRole('button', { name: 'Start' }).click();
  await expect(row).toHaveAttribute('data-running', 'true');
  // The whole panel, as the guides name it (its layout, the countdown and the stage message): since alpha.21 only what
  // is under the LIVE block scrolls, and at 900 high the panel's foot was cut off, the bars below in its picture. In a
  // window tall enough for all of it, seen whole before the picture.
  await win.setViewportSize({ width: 1600, height: 1400 });
  await panel.scrollIntoViewIfNeeded();
  await expect(panel, 'the Stage screen panel whole in its picture').toBeInViewport({ ratio: 1 });
  await panel.getByPlaceholder('Seen on stage screens only').fill('Placeholder: two minutes left');
  await part(win, 'stage-panel-timers', [panel]);

  // The stage screen: the hall's picture, live, with the countdown at the top left and the clock at the top right.
  await expect(stage.locator('[data-stage-box="audience"]')).toBeVisible();
  await expect(stage.locator('[data-stage-box="timer"]')).toContainText(/4:\d\d/u, { timeout: 10_000 });
  await shot(stage, 'output-stage-timer');
  await app.close();
});

test('the time bar: under LIVE in Pro Mode and in Simple Mode, Music’s own, and a slide video’s play bar on a screen (Session 54)', async () => {
  test.setTimeout(240_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-54-time-bar-'));
  // Two minutes of a sun coming up, and a placeholder tone.
  const clip = makeScene(join(dir, 'Placeholder opening video.mp4'), 'sunrise', {
    seconds: 120,
    size: '640x360',
  });
  const tone = makeTestTone(join(dir, 'Placeholder tone one.wav'), { seconds: 90, hz: 440 });
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await dressed(win);
  const [clipId = '', toneId = ''] = await importAndGetIds(win, [clip, tone]);
  await win.evaluate(
    async ({ clipId, toneId }) => {
      const d = (globalThis as PageGlobals).drashti;
      const list = await d.music.create('Placeholder before sabha');
      if (!list.ok || !list.id) throw new Error('not made');
      await d.music.addTracks(list.id, [toneId], null);
      await d.engine.dispatch({
        type: 'setBackground',
        background: { kind: 'media', mediaId: clipId, media: 'video', fit: 'fill', loop: true },
      });
    },
    { clipId, toneId },
  );
  await openSection(win, 'audio');
  const music = win.getByTestId('music-panel');
  await music.scrollIntoViewIfNeeded();
  await music.getByTestId('music-play').click();
  await expect(music.getByTestId('music-now')).toContainText('Placeholder tone one');

  // Each with Pause once Drashti knows how long it is: the background video's row under Back and Next, the music's
  // track's with the sound's controls at the column's foot (since alpha.29).
  for (const row of [
    win.getByTestId('time-bars').locator('[data-testid="time-bar-row"][data-playing="background"]'),
    win.locator('[data-arrangement-slot="desk"] [data-testid="time-bar-row"][data-playing="audio"]'),
  ])
    await expect(row.getByRole('button', { name: 'Pause' })).toBeEnabled({ timeout: 15_000 });
  await letTimePass(win, 4000, 'the docs’ picture: a few seconds of each played');
  // Music's own bar, in its panel: the whole panel, its last row too (alpha.26's picture run on the CI Mac cut it at
  // 287 x 164 and passed). In a window tall enough for all of it, the native window too, seen whole before the picture.
  // The panel scrolls in the tool drawer, under the LIVE block, which stands in windows from 741 px high (live-stand.ts),
  // its picture's height set by the column's width: there the drawer is as many pixels higher as the window is. At
  // 1280 x 1000 Windows still cut 3.6% of the panel (run 47007650205), so what is cut off there is measured, on each
  // system, and the window is made that much higher, and a pixel more, as the drawer's room is counted in whole pixels.
  await sizeOperatorWindow(app, win, { width: 1280, height: 1000 });
  // The time bar first, in this window too: at 1280 x 720 with a tool open its room shows a row's keys, and its line
  // and times only as it is scrolled. Since alpha.26 the bars share one 68 px row (time-bar-room), a second bar
  // scrolling inside it: clip to the row, as the operator sees it, never to the list of bars, which runs on below it.
  await liveColumnToTop(win.getByRole('complementary', { name: 'Live' }));
  const room = win.getByTestId('time-bar-room');
  await expect(room.getByTestId('time-bar-left'), 'the time left in its picture').toBeInViewport({
    ratio: 1,
  });
  await part(win, 'time-bar', [win.getByTestId('live-preview'), room]);
  // Measured until nothing is: a higher window also opens the player's own picture (alpha.31), and the panel with it.
  for (let height = 1000, turn = 0; turn < 4; turn++) {
    await music.scrollIntoViewIfNeeded();
    const cut = await cutOff(music);
    console.log(`MUSIC_BAR_ROOM ${JSON.stringify({ platform: process.platform, cut, height })}`);
    if (cut.height <= 0) break;
    height += Math.ceil(cut.height) + 1;
    await sizeOperatorWindow(app, win, { width: 1280, height });
  }
  await expect(music, 'the Music panel whole in its picture').toBeInViewport({ ratio: 1 });
  await part(win, 'music-bar', [music], 4);
  await sizeOperatorWindow(app, win, { width: 1280, height: 720 });

  // A slide whose video shows its play bar on the screens (ticked for it in the slide editor), up on the hall's
  // screen; the background off.
  const words = join(dir, 'Placeholder Play Bar.txt');
  writeFileSync(words, '[Verse]\nPlaceholder words over a video\n');
  const [slidesId = ''] = await importAndGetIds(win, [words]);
  await win.evaluate(
    async ({ id, mediaId }) => {
      const d = (globalThis as PageGlobals).drashti;
      const opened = await d.library.slidesForEdit(id);
      if (!opened.ok) throw new Error(opened.message);
      const slide = opened.doc.groups[0]?.slides[0];
      if (!slide) throw new Error('The presentation has no slide.');
      const video = {
        id: 'placeholder-slide-video',
        kind: 'video' as const,
        mediaId,
        frame: { x: 0, y: 0, width: 1920, height: 1080 },
        fit: 'fit' as const,
        loop: true,
        playBar: true,
      };
      slide.elements = [video, ...slide.elements];
      const saved = await d.library.saveSlides(id, opened.doc, opened.stamp);
      if (!saved.ok) throw new Error(saved.message);
    },
    { id: slidesId, mediaId: clipId },
  );
  await setUpScreen(win, 'Placeholder hall', 0);
  const hall = await outputPage(app);
  await win.evaluate(async (id) => {
    const d = (globalThis as PageGlobals).drashti;
    await d.engine.dispatch({ type: 'clearLayer', layer: 'background' });
    await d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex: 0 });
  }, slidesId);
  await expect(hall.locator('[data-layer="slide"] [data-play-bar]')).toHaveAttribute(
    'data-state',
    'playing',
    {
      timeout: 15_000,
    },
  );
  await letTimePass(hall, 3000, 'the docs’ picture: the slide’s video a few seconds in');
  await shot(hall, 'output-play-bar');

  // Simple Mode: the bars under its LIVE picture, each with its time left, moving nothing.
  await simpleModeButton(win).dblclick();
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await expect(win.locator(`[data-testid="time-bar-row"][data-playing="slide:${clipId}"]`)).toBeVisible();
  await win.setViewportSize({ width: 1280, height: 1000 });
  await part(win, 'simple-mode-time-bar', [win.getByTestId('column-right')]);
  await app.close();
});

test('an imported animated deck, a click up in LIVE and its transitions in the slide editor', async () => {
  test.setTimeout(120_000);
  // A placeholder deck Drashti plays itself: a picture behind, and three lines that come in one click at a time.
  const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-54-deck-'));
  const picture = (scene: Scene) => readFileSync(makeScene(join(dir, `${scene}.png`), scene));
  const inch = 914_400;
  const slide = (media: 'pic1' | 'pic2', heading: string, lines: string[]): TestDeckSlide => ({
    key: heading,
    bg: '1B2A4A',
    transition: { kind: 'fade', dur: 700 },
    notes: 'Placeholder notes.',
    shapes: [
      { id: 2, type: 'pic', name: 'Placeholder picture', media, x: 0, y: 0, w: DECK_WIDTH, h: DECK_HEIGHT },
      {
        ...{ id: 3, type: 'text', name: 'Placeholder title', x: 0.8 * inch, y: 0.6 * inch, w: 11.7 * inch },
        ...{ h: 1.3 * inch, paras: [{ text: heading, size: 60, bold: true, color: 'FFFFFF' }] },
      },
      {
        ...{ id: 4, type: 'text', name: 'Placeholder lines', x: 0.8 * inch, y: 2.4 * inch, w: 11.7 * inch },
        ...{ h: 4 * inch, paras: lines.map((text) => ({ text, size: 48, bullet: true, color: 'FFFFFF' })) },
      },
    ],
    effects: lines.map((_, para) => ({ kind: 'fade', target: 4, para, dur: 500, start: 'click' })),
  });
  const deck = join(dir, 'Placeholder deck.pptx');
  writeFileSync(
    deck,
    makeTestDeck(
      [
        slide('pic1', 'Placeholder welcome', [
          'Placeholder first point',
          'Placeholder second point',
          'Placeholder third point',
        ]),
        slide('pic2', 'Placeholder programme', ['Placeholder gathering', 'Placeholder dinner']),
      ],
      { ...placeholderDeckMedia(), pic1: picture('sunrise'), pic2: picture('evening') },
    ),
  );
  const { app } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1' });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await openLibrary(win);
  await dropFiles(win, win.getByTestId('library-drop'), [deck]);
  const row = win.getByTestId('presentation-list').getByRole('button', { name: /^Placeholder deck/u });
  await row.click({ timeout: 60_000 });
  await expect(win.getByTestId('slide-thumb')).toHaveCount(2);

  // Its first slide up, then its first two clicks with Next: LIVE says which click is up.
  await win.getByTestId('slide-thumb').first().click();
  await expect(win.getByTestId('live-text')).toContainText('slide 1 of 2');
  await win.getByTestId('show-next').click();
  await win.getByTestId('show-next').click();
  await expect(win.getByTestId('live-text')).toContainText('slide 1 of 2 · click 2 of 3');
  // What the import said is put away.
  const dismiss = win.getByRole('button', { name: /^Dismiss/u });
  await expect(dismiss).toHaveCount(2);
  for (const left of [1, 0]) {
    await dismiss.first().click();
    await expect(dismiss).toHaveCount(left);
  }
  await letTimePass(win, 1500, 'the docs’ picture: the click has played to its last frame');
  await shot(win, 'deck-live-click');

  // The slide editor on the deck's first slide: its own transition and each click's, with Drashti's own beside.
  await win.getByTestId('edit-slides').click();
  const { ed, editor } = await slideEditorWindow(app);
  await sizeSlideEditor(app, ed, { width: 1280, height: 720 });
  await editor.getByTestId('editor-slide-thumb').first().click();
  const transitions = editor.getByTestId('deck-transitions');
  await expect(transitions.getByTestId('deck-own-transition')).toBeVisible();
  await transitions.scrollIntoViewIfNeeded();
  await shot(ed, 'deck-transitions');
  await app.close();
});

test('phones and tablets: a playlist’s menu, Look closer zoomed on the device alone, and what a phone no longer has: Show this zoom on the screens, the clears, Shared from Drashti, a file on its way and More (Session 54; alpha.23)', async () => {
  test.setTimeout(300_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-54-phones-'));
  // A generated picture with something in it to zoom into.
  const picture = makeScene(join(dir, 'Placeholder darshan.png'), 'lamps', { size: '1920x1080' });
  const { app } = await launchApp({ ...NETWORK_ENV, DRASHTI_WINDOWED_OUTPUTS: '1' });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  const show = await placeholderShow(win, { video: true });
  const [pictureId = ''] = await importAndGetIds(win, [picture]);
  const { base } = await networkOn(win);
  const phone = await device('webkit');
  const tablet = await device('webkit', 'iPad (gen 7) landscape');
  try {
    const p = phone.page;
    const t = tablet.page;
    await pairByQr(p, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    await pairByQr(t, base, await pairingCode(win, 'remote', 'Placeholder iPad'), '/remote');
    await expect(p.getByTestId('connection')).toHaveText('Connected');
    await expect(t.getByTestId('connection')).toHaveText('Connected');

    // A playlist's right-click menu (Files from phones in the Phones panel, and sharing in this menu, went in alpha.31).
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click({ button: 'right' });
    await expect(win.getByRole('menuitem', { name: 'Practise this playlist' })).toBeVisible();
    await part(
      win,
      'playlist-menu',
      [win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }), win.getByRole('menu')],
      52,
    );
    await win.keyboard.press('Escape');

    // Look closer: the picture on the screens alone, zoomed on the device only (the owner's Q8: a view; no Show this
    // zoom on the screens since alpha.23, and the zoom on the screens refused); on a phone, and on an iPad held
    // sideways.
    await win.evaluate(
      (id) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'setBackground',
          background: { kind: 'media', mediaId: id, media: 'image', fit: 'fit', loop: false },
        }),
      pictureId,
    );
    for (const [page, name] of [
      [p, 'phone-viewer-zoom'],
      [t, 'tablet-viewer-zoom'],
    ] as const) {
      await page.getByTestId('remote-look-closer').click();
      const viewer = page.getByTestId('viewer');
      await expect(viewer).toHaveAttribute('data-live', 'true');
      await page.getByTestId('viewer-zoom-in').click();
      await expect(page.getByTestId('viewer-zoom-level')).toHaveText('150%');
      await expect(page.getByTestId('viewer-show-zoom')).toHaveCount(0);
      await expect(
        viewer.locator(`img[data-preview="shown"][data-media-id="${pictureId}"]`).first(),
      ).toBeVisible({
        timeout: 60_000,
      });
      await shot(page, name);
      await page.getByTestId('viewer-close').click();
      await expect(viewer).toHaveCount(0);
    }
    await expectPhoneRefuses(
      { win, page: p },
      'POST',
      '/api/v1/zoom',
      { zoom: 1.5, x: 0.5, y: 0.5 },
      'media',
    );

    // The clears: none on a phone any more (Clear slide alone, while a PowerPoint or a PDF is up), and refused, the
    // kirtan's verse over the picture, a message and the stage message staying up (phone-remote-clears was taken
    // here before alpha.23).
    await win.evaluate(async (kirtanId) => {
      const d = (globalThis as PageGlobals).drashti;
      await d.engine.dispatch({ type: 'goLive', presentationId: kirtanId, slideIndex: 1 });
      await d.engine.dispatch({
        type: 'showMessage',
        message: { id: 'message:placeholder', text: 'Placeholder: car 12 please move' },
      });
      await d.engine.dispatch({ type: 'setStageMessage', text: 'Placeholder: two minutes' });
    }, show.kirtanId);
    for (const id of [
      'remote-clear-all',
      'remote-clear-messages',
      'remote-clear-background',
      'remote-clear-slide',
    ])
      await expect(p.getByTestId(id), id).toHaveCount(0);
    await expectPhoneRefuses({ win, page: p }, 'POST', '/api/v1/clear/all', {}, 'computer');
    await expectPhoneRefuses({ win, page: p }, 'POST', '/api/v1/clear/messages', {}, 'computer');

    // Shared from Drashti and Add from this Phone…: no library on a phone, and both refused in the files' words
    // (phone-shared and phone-add-files were taken here before alpha.23).
    await expect(p.getByTestId('remote-tab-library')).toHaveCount(0);
    await expectPhoneRefuses({ win, page: p }, 'GET', '/api/v1/shared', undefined, 'files');
    await expectPhoneRefuses(
      { win, page: p },
      'POST',
      '/api/v1/uploads',
      { name: 'Placeholder tone.wav', size: 1000 },
      'files',
    );

    // An iPad held sideways: the live picture with Show, Playlist and Chat beside it, no More (tablet-remote-more was
    // taken here before alpha.23).
    await expect(t.getByTestId('remote-panel-more')).toHaveCount(0);
    for (const tab of ['show', 'playlist', 'chat'])
      await expect(t.getByTestId(`remote-panel-${tab}`), tab).toBeVisible();
  } finally {
    await phone.close();
    await tablet.close();
  }
  await app.close();
});

test('access by Gmail, the lock screen: Request Access with a placeholder Gmail, then I Have a Token once it is approved (Session 54)', async () => {
  test.setTimeout(120_000);
  const { app, access: list } = await launchApp({}, undefined, { as: 'locked' });
  try {
    const lock = await lockPage(app);
    await expect(lock.getByTestId('access-lock')).toHaveAttribute('data-phase', 'locked');
    // Taller than its window opens, so the answer under the form shows too.
    await lock.setViewportSize({ width: 760, height: 760 });
    await lock.getByTestId('access-gmail').fill(PLACEHOLDER_PERSON);
    await lock.getByTestId('access-name').fill('Placeholder Person');
    await lock.getByTestId('access-request').click();
    await expect(lock.getByTestId('access-message')).toContainText(
      'The person who approves access has been emailed',
    );
    await shot(lock, 'lock-request');
    // Approved with the owner's emailed link (its page's one button), heard with Check Again: the token is next.
    expect(await pressLink(list.list.linksFor(PLACEHOLDER_PERSON)?.approve ?? '')).toMatchObject({
      kind: 'done',
    });
    await lock.getByTestId('access-check-request').click();
    await expect(lock.getByTestId('access-message')).toContainText('Approved');
    // A made-up token in a token's shape: the real one went by email, and is never in a picture.
    await lock.getByTestId('access-token').fill('ABCD-EFGH-JKMN-PQRS-TVWX-YZ23-4567');
    await shot(lock, 'lock-token');
  } finally {
    await app.close();
  }
});

test('access by Gmail, live: the bar saying when access ends, the bar with no internet while the show goes on, then the stop once access is removed (Session 54)', async () => {
  test.setTimeout(180_000);
  // A check every 6 s with 2 s to answer (test switches), the stop 15 days after the last answer, as it is (the line
  // says "14 days 23 hours"), and the line once three checks in a row have had no answer (Session 55: about 2
  // minutes, a few seconds here).
  const { app, access: list } = await launchApp({
    DRASHTI_TEST_ACCESS_CHECK_MS: '6000',
    DRASHTI_TEST_ACCESS_TIMEOUT_MS: '2000',
    DRASHTI_TEST_ACCESS_STOP_MS: String(15 * 24 * 3_600_000),
    DRASHTI_TEST_ACCESS_BAR_MS: '12000',
  });
  const watch = closedWatch(app);
  try {
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1280, height: 720 });
    await operatorReady(win);
    await running(win);
    // A length of a day from the owner (an operator's own computer, never a mandir one): the bar saying when access
    // ends, at once, under the header; Unlimited again takes it away.
    expect(ownerCall(list, 'length', { target: PLACEHOLDER_PERSON, length: 1 })).toMatchObject({ ok: true });
    await expect(win.getByTestId('access-ends-notice')).toBeVisible({ timeout: 30_000 });
    await part(win, 'access-ends', [win.getByTestId('access-ends-notice')], 56);
    expect(ownerCall(list, 'length', { target: PLACEHOLDER_PERSON, length: 'unlimited' })).toMatchObject({
      ok: true,
    });
    await expect(win.getByTestId('access-ends-notice')).toHaveCount(0, { timeout: 30_000 });
    // No answer from the list (as with no internet): the line in the status bar, in place of the version (alpha.24),
    // while the show goes on.
    stopAnswering(list);
    await expect(win.getByTestId('access-offline-notice')).toBeVisible({ timeout: 45_000 });
    await win.mouse.move(640, 640);
    await part(win, 'access-offline', [win.getByTestId('access-offline-notice'), simpleModeButton(win)], 12);
    // An answer again takes it away; then this Gmail revoked: everything stops at the next check.
    answerAgain(list);
    await expect(win.getByTestId('access-offline-notice')).toHaveCount(0, { timeout: 30_000 });
    revoke(list, PLACEHOLDER_PERSON);
    await expect(win.getByTestId('access-stopped')).toHaveAttribute('data-reason', 'revoked', {
      timeout: 30_000,
    });
    await shot(win, 'access-stopped');
    await win.getByTestId('access-quit').click();
    await watch.whenClosed;
  } finally {
    if (!watch.closed()) await app.close();
  }
});

test('access by Gmail, the owner’s Access List: placeholder Gmails with their computers, counts and when access ends, and Revoke asking first (Session 54)', async () => {
  test.setTimeout(150_000);
  // Let in as the owner; its own checks every 10 minutes here, so the list never writes this computer's own name.
  const { app, access: s } = await launchApp(
    { DRASHTI_TEST_ACCESS_CHECK_MS: String(10 * 60_000) },
    undefined,
    {
      as: 'owner',
    },
  );
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // This computer was let in under its own name: in the picture, a placeholder's, typed in the list's Sheet.
    s.list.sheet.type(COMPUTERS, 'Gmail', s.approver, 'Computer', 'Placeholder office Mac');
    // Placeholder people: one on a Mac with 2 h 5 min of use (counts only), one on a Windows PC, one revoked in the
    // Sheet, and one asking.
    const computer = (id: string, name: string, version = VERSION) => ({
      ...placeholderComputer(id, name),
      version,
    });
    const hall = computer('shots-access-hall', 'Placeholder Hall Mac');
    const person = s.grant(PLACEHOLDER_PERSON, hall);
    s.grant('side.placeholder@example.com', {
      ...computer('shots-access-side', 'Placeholder Side PC', VERSION_BEFORE),
      platform: 'win32',
    });
    // An operator's own computer given 30 days (Session 54, a length of access): the Access ends column says when.
    expect(ownerCall(s, 'length', { target: 'side.placeholder@example.com', length: 30 })).toMatchObject({
      ok: true,
    });
    s.grant(
      'former.placeholder@example.com',
      computer('shots-access-former', 'Placeholder Lobby Mac', VERSION_BEFORE),
    );
    s.list.sheet.type(PEOPLE, 'Gmail', 'former.placeholder@example.com', 'Status', 'revoked');
    // The list writes a computer's totals a minute after its token was used at the soonest: its clock moved on.
    moveListClock(s, 61_000);
    const activity = { minutes: 125, shows: 3, streams: 2, recordings: 1, imports: 4 };
    s.list.handle(JSON.stringify(callBody('check', hall, { at: s.list.t, activity }, person).body));
    s.list.handle(
      JSON.stringify(
        callBody('request', computer('shots-access-asker', 'Placeholder Kitchen Mac'), {
          gmail: 'asker.placeholder@example.com',
          name: 'Placeholder Asker',
        }).body,
      ),
    );

    await chooseMenuItem(app, 'access-list');
    const list = await windowShowing(app, (p) => p.url().includes('access-list.html'), 'the Access List');
    await expect(list.getByTestId('access-table')).toBeVisible({ timeout: 30_000 });
    const size = { width: 1280, height: 720 };
    await app.evaluate(({ BrowserWindow }, want) => {
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().includes('access-list.html'))
        ?.setContentSize(want.width, want.height);
    }, size);
    await list.setViewportSize(size);
    const row = (gmail: string) => list.locator(`[data-testid="access-row"][data-gmail="${gmail}"]`);
    await expect(list.getByTestId('access-summary')).toHaveText('5 Gmails · 1 request waiting');
    await expect(row(s.approver)).toContainText('Placeholder office Mac');
    await expect(row(PLACEHOLDER_PERSON)).toContainText('2 h 5 min');
    await expect(row('former.placeholder@example.com')).toHaveAttribute('data-status', 'revoked');
    await expect(row('side.placeholder@example.com').getByTestId('access-ends')).toContainText('In 29 days');
    // The stand-in's own computer says a version of its own: the others' here.
    await says(
      row(s.approver).getByText(/^Placeholder owner computer/u),
      `Placeholder owner computer · ${VERSION} · Mac`,
    );
    await shot(list, 'access-list');

    // Revoke… on a chosen Gmail asks first, in the owner's words, Cancel ready.
    await row(PLACEHOLDER_PERSON).locator('th button').click();
    await expect(list.getByTestId('access-chosen-gmail')).toHaveText(PLACEHOLDER_PERSON);
    await list.getByTestId('access-revoke').click();
    const question = list.getByTestId('access-revoke-question');
    // Within one check, 15 seconds (Session 55, Parts 3 and 19); one with no internet once it is back, within 15 days.
    await expect(question).toContainText(
      'Their Drashti stops within 15 seconds, screens and stream included.',
    );
    await expect(question).toContainText(
      'One with no internet stops the moment it is back online, and within 15 days in any case.',
    );
    await shot(list, 'access-revoke');
    await question.getByRole('button', { name: 'Cancel' }).click();
  } finally {
    await app.close();
  }
});

test('Ready?: the dialog open before the sabha, its lines green and amber (Session 55, Part 8)', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1280, height: 720 });
  // The placeholder sabha with a clip at its end, its playlist open, and the hall's screen showing.
  const show = await placeholderShow(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-ready-'));
  const [clipId = ''] = await importAndGetIds(win, [
    makeScene(join(dir, 'Placeholder closing clip.webm'), 'evening', { seconds: 1, size: '640x360' }),
  ]);
  await win.evaluate(
    async ({ playlistId, mediaId }) => {
      const d = (globalThis as PageGlobals).drashti;
      const added = await d.playlists.addItems(playlistId, null, [{ kind: 'media', mediaId }]);
      if (!added.ok) throw new Error(added.message);
    },
    { playlistId: show.playlistId, mediaId: clipId },
  );
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await expect(win.getByTestId('playlist-title')).toHaveText(PLAYLIST);
  await setUpScreen(win);
  await outputReady(await outputPage(app));
  // The clip's own copy taken from the disk behind Drashti's back (the one video in its Media folder, kept by its
  // sha256 in a folder of its first two letters), so a line is amber with what to do, as ready.spec.ts does.
  const mediaDir = join(userData, 'Media');
  const copies = readdirSync(mediaDir, { recursive: true, encoding: 'utf8' }).filter((f) =>
    f.endsWith('.webm'),
  );
  expect(copies).toHaveLength(1);
  rmSync(join(mediaDir, copies[0] ?? ''));
  // From the Tools menu since alpha.27 (its top-bar button went: the owner's review of 8 Dec, item 10).
  await chooseMenuItem(app, 'tools-ready');
  const dialog = win.getByTestId('ready-dialog');
  await expect(dialog.getByTestId('ready-again')).toHaveText('Check again');
  await expect(dialog.getByTestId('ready-lines').getByRole('listitem')).toHaveCount(8);
  // Green where all is well (the hall's screen showing), amber with what to do (the clip missing, Find missing media…).
  await expect(dialog.getByTestId('ready-screens')).toHaveAttribute('data-ready', 'green');
  await expect(dialog.getByTestId('ready-files')).toHaveAttribute('data-ready', 'amber');
  await expect(dialog.getByTestId('ready-files-said')).toContainText('Placeholder closing clip');
  await expect(dialog.getByTestId('ready-find-missing')).toBeVisible();
  await shot(win, 'ready');
  await app.close();
});

test('the quick bar: four pins just above the bar of clears in a sabha, a press each (Session 55, Part 8)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1280, height: 720 });
  const show = await running(win);
  // Two slides' rows of the open playlist, the picture from Media and the message, as their right-clicks and
  // Messages' pin button pin them (each named as the row or the library names it).
  await win.evaluate(
    async ({ s, names }) => {
      const d = (globalThis as PageGlobals).drashti;
      const items = await d.playlists.items(s.playlistId);
      const rowOf = (presentationId: string) =>
        items.find((i) => i.kind === 'presentation' && i.presentationId === presentationId)?.id ?? null;
      const welcome = await d.library.getPresentation(s.welcomeId);
      const message = (await d.messages.list()).find((m) => m.name === names.message);
      const set = await d.quickBar.set([
        {
          kind: 'slide',
          presentationId: s.welcomeId,
          slideId: welcome?.groups[0]?.slides[0]?.id ?? '',
          playlistId: s.playlistId,
          itemId: rowOf(s.welcomeId),
          label: `${names.welcome}_1`,
        },
        {
          kind: 'slide',
          presentationId: s.kirtanId,
          slideId: s.kirtanOrder[1] ?? '',
          playlistId: s.playlistId,
          itemId: rowOf(s.kirtanId),
          label: `${names.kirtan}_2`,
        },
        { kind: 'media', mediaId: s.pictureMediaId, media: 'image', label: names.picture },
        { kind: 'message', templateId: message?.id ?? '', label: names.message },
      ]);
      if (!set.ok) throw new Error(set.message);
    },
    { s: show, names: { welcome: WELCOME, kirtan: KIRTAN, picture: PICTURE, message: 'Car parking' } },
  );
  const pins = win.getByTestId('quick-bar').getByTestId('quick-pin');
  await expect(pins).toHaveCount(4);
  await expect(pins).toContainText([`${WELCOME}_1`, `${KIRTAN}_2`, PICTURE, 'Car parking']);
  // The live column from its top (starting the timer and showing the message scrolled it).
  await liveColumnToTop(win.getByRole('complementary', { name: 'Live' }));
  // In the smallest window: a bar as wide as the page reads larger in it.
  await win.setViewportSize({ width: 1024, height: 645 });
  const bar = win.getByTestId('layer-bar');
  await part(win, 'quick-bar', [win.getByTestId('quick-bar'), bar]);
  // Each with its key: Help shows them. (Alt held does too, until the picture's own move of the pointer without it.)
  await win.getByTestId('help-toggle').click();
  await expect(win.locator('html')).not.toHaveAttribute('data-keys-hidden');
  await win.mouse.move(640, 300);
  await part(win, 'show-controls', [bar]);
  await app.close();
});

test('the wallpapers: three in the Playlists panel, one chosen to show whenever nothing is up (Session 55, Part 6)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1280, height: 720 });
  await placeholderShow(win);
  // Three generated pictures, each a wallpaper named as its file is; the second chosen.
  const dir = mkdtempSync(join(tmpdir(), 'drashti-wallpapers-'));
  const pictures = (
    [
      ['Placeholder morning', 'garden'],
      ['Placeholder night', 'evening'],
      ['Placeholder festival', 'lamps'],
    ] as const
  ).map(([name, scene]) => makeScene(join(dir, `${name}.png`), scene));
  const mediaIds = await importAndGetIds(win, pictures);
  await win.evaluate(async (ids) => {
    const d = (globalThis as PageGlobals).drashti;
    const added = await d.wallpapers.add(ids, null);
    if (!added.ok) throw new Error(added.message);
    const chosen = await d.wallpapers.choose(added.ids[1] ?? null);
    if (!chosen.ok) throw new Error(chosen.message);
  }, mediaIds);
  // In the picker that the Wallpaper row's ▾ opens (since alpha.29).
  const slot = win.locator('[data-arrangement-slot="wallpaper"]');
  await slot.getByTestId('wallpaper-choose').click();
  const tiles = win.getByTestId('wallpaper-picker').getByTestId('wallpapers').getByTestId('wallpaper-tile');
  await expect(tiles).toHaveCount(3);
  await expect(tiles).toHaveText([/Placeholder morning/u, /Placeholder night/u, /Placeholder festival/u]);
  await expect(tiles.filter({ hasText: 'Placeholder night' })).toHaveAttribute('aria-pressed', 'true');
  await part(win, 'wallpapers', [win.getByTestId('wallpaper-picker'), slot], 8);
  await app.close();
});

test('the slide editor’s six groups in its smallest window (alpha.14)', async () => {
  const guideSize = { width: 1024, height: 645 };
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = join(
      mkdtempSync(join(tmpdir(), 'drashti-shots-14-editor-')),
      'Placeholder editor guide.txt',
    );
    writeFileSync(
      file,
      '[Placeholder group]\nPlaceholder welcome\nPrepared for the next programme\n\nPlaceholder second slide\n\nPlaceholder closing slide\n',
    );
    const imported = await importAndGetIds(win, [file]);
    expect(imported).toHaveLength(1);
    await dressed(win);
    await openLibrary(win);
    await win
      .getByTestId('presentation-list')
      .getByRole('button', { name: /^Placeholder editor guide/ })
      .click();
    await win.getByTestId('edit-slides').click();
    const { ed, editor } = await slideEditorWindow(app);
    await sizeSlideEditor(app, ed, guideSize);
    await expect(editor.getByTestId('editor-slide-thumb')).toHaveCount(3);
    await expect(editor.getByTestId('editor-slide').locator(':scope > [data-element]')).toHaveCount(1);
    await expect(editor.getByTestId('editor-slide')).toContainText(
      'Placeholder welcome\nPrepared for the next programme',
    );
    await expect(editor.getByRole('tab')).toHaveText([
      'Words',
      'Insert',
      'Arrange',
      'Design',
      'Motion',
      'Slides',
    ]);
    const ribbon = editor.getByTestId('editor-ribbon');
    const selectSlideContents = async () => {
      await editor.getByTestId('editor-canvas').focus();
      await ed.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    };

    // This is an ordinary generated words presentation, not an imported PDF/deck source edit.
    await editorGroup(ed, 'Design');
    await editor.getByTestId('design-background-kind').selectOption('gradient');
    await editor.getByTestId('design-gradient-from').fill('#14324e');
    await editor.getByTestId('design-gradient-to').fill('#36576e');
    await editor.getByTestId('design-master').click();
    await expect(editor.getByTestId('editor-master-banner')).toBeVisible();
    await editorGroup(ed, 'Insert');
    await editor.getByTestId('add-text').click();
    await editor.locator('[data-editing="true"] .ProseMirror').fill('Placeholder programme');
    await ed.keyboard.press('Escape');
    await editorGroup(ed, 'Words');
    await ribbon.getByTestId('field-font').selectOption('Mukta');
    await ribbon.getByTestId('field-size').fill('40');
    await editor.getByTestId('field-x').fill('80');
    await editor.getByTestId('field-y').fill('920');
    await editor.getByTestId('field-width').fill('1760');
    await editor.getByTestId('field-height').fill('80');
    await editor.getByTestId('master-done').click();
    await expect(editor.getByTestId('editor-master-banner')).toHaveCount(0);
    await expect(editor.getByTestId('editor-slide')).toContainText('Placeholder programme');

    await selectSlideContents();
    await editorGroup(ed, 'Words');
    await expect(editor.getByTestId('inspector-text')).toBeVisible();
    await ribbon.getByTestId('field-font').selectOption('Mukta');
    await ribbon.getByTestId('field-size').fill('84');
    await ribbon.getByTestId('field-color').fill('#fff4d9');
    await ribbon.getByTestId('words-align-left').click();
    await editor.getByTestId('field-x').fill('80');
    await editor.getByTestId('field-y').fill('80');
    await editor.getByTestId('field-width').fill('1760');
    await editor.getByTestId('field-height').fill('240');
    await expect(ribbon.getByTestId('field-font')).toHaveValue('Mukta');
    await expect(ribbon.getByTestId('field-size')).toHaveValue('84');
    await shot(ed, 'editor-words-1024x645');

    await ed.keyboard.press('Escape');
    await editorGroup(ed, 'Design');
    await expect(editor.getByTestId('design-background-kind')).toHaveValue('gradient');
    await expect(editor.getByTestId('design-master')).toBeEnabled();
    await shot(ed, 'editor-design-1024x645');

    await editorGroup(ed, 'Insert');
    await editor.getByTestId('add-table').click();
    await ed.getByTestId('table-rows').fill('2');
    await ed.getByTestId('table-columns').fill('3');
    await ed.getByRole('button', { name: 'Add table', exact: true }).click();
    await expect(editor.getByTestId('editor-slide').locator(':scope > [data-element]')).toHaveCount(13);
    // Place the generated table below the title, leaving room for the master footer.
    const slideFrame = await editor.getByTestId('editor-slide').boundingBox();
    const handle = await editor.getByTestId('group-handle-s').boundingBox();
    if (!slideFrame || !handle) throw new Error('the table resize handle has a visible frame');
    const x = handle.x + handle.width / 2;
    const y = handle.y + handle.height / 2;
    await ed.mouse.move(x, y);
    await ed.mouse.down();
    await ed.mouse.move(x, y - (108 * slideFrame.width) / 1920, { steps: 6 });
    await ed.mouse.up();
    await editor.getByTestId('editor-canvas').focus();
    for (let step = 0; step < 13; step++) await ed.keyboard.press('Shift+ArrowDown');
    await expect(editor.getByTestId('add-table')).toBeVisible();
    await expect(editor.getByTestId('add-sound')).toBeVisible();
    const wordsFrame = await editor
      .getByTestId('editor-slide')
      .locator(':scope > [data-element]')
      .first()
      .boundingBox();
    const tableFrame = await editor.getByTestId('group-box').boundingBox();
    if (!wordsFrame || !tableFrame) throw new Error('the generated title and table have visible frames');
    expect(tableFrame.y, 'the guide table leaves the generated title readable').toBeGreaterThanOrEqual(
      wordsFrame.y + wordsFrame.height + 4,
    );
    // Something in every cell.
    await ed.keyboard.press('Escape');
    const cells = ['Time', 'Programme', 'Place', '5:30 pm', 'Placeholder', 'Main hall'];
    for (const [i, words] of cells.entries()) {
      await ed.mouse.dblclick(
        tableFrame.x + (tableFrame.width * ((i % 3) + 0.5)) / 3,
        tableFrame.y + (tableFrame.height * (Math.floor(i / 3) + 0.5)) / 2,
      );
      await editor.locator('[data-editing="true"] .ProseMirror').fill(words);
      await ed.keyboard.press('Escape');
    }
    await expect(editor.getByTestId('editor-slide')).toContainText('Main hall');
    await ed.keyboard.press('Escape');
    await shot(ed, 'editor-insert-1024x645');

    await selectSlideContents();
    await editorGroup(ed, 'Arrange');
    await expect(editor.getByTestId('arrange-group-elements')).toBeEnabled();
    await editor.getByTestId('arrange-group-elements').click();
    await expect(editor.getByTestId('arrange-ungroup')).toBeEnabled();
    await editor.getByTestId('arrange-rulers').check();
    await editor.getByTestId('arrange-grid').check();
    await editor.getByTestId('arrange-snap').check();
    await editor.getByTestId('arrange-guides').check();
    await expect(editor.getByTestId('editor-rulers')).toBeVisible();
    await expect(editor.getByTestId('editor-grid')).toBeVisible();
    await expect(editor.getByTestId('editor-guides')).toBeVisible();
    await shot(ed, 'editor-arrange-1024x645');
    // The helps for placing are put away again; of the slide's things, the title alone.
    for (const help of ['rulers', 'grid', 'guides']) await editor.getByTestId(`arrange-${help}`).uncheck();
    await editor.getByTestId('arrange-ungroup').click();
    await ed.keyboard.press('Escape');
    await editor
      .getByTestId('editor-slide')
      .locator('[data-element]')
      .filter({ hasText: 'Placeholder welcome' })
      .first()
      .click();

    await editorGroup(ed, 'Motion');
    await editor.getByTestId('motion-element-in').selectOption('fade');
    await editor.getByTestId('motion-in-duration').fill('1');
    await editor.getByTestId('motion-element-emphasis').selectOption('pulse');
    await editor.getByTestId('motion-emphasis-delay').fill('1.5');
    await editor.getByTestId('motion-element-out').selectOption('fade');
    await editor.getByTestId('motion-out-delay').fill('4');
    await editor.getByTestId('motion-transition').selectOption('dissolve');
    await editor.getByTestId('motion-transition-seconds').fill('0.4');
    await editor.getByTestId('motion-auto').check();
    await editor.getByTestId('motion-auto-seconds').fill('6');
    await expect(editor.getByTestId('motion-auto')).toBeChecked();
    await expect(editor.getByTestId('motion-element-in')).toHaveValue('fade');
    // No preview is played: the authored motion stays still in a guide picture.
    await shot(ed, 'editor-motion-1024x645');

    await editorGroup(ed, 'Slides');
    await editor.getByTestId('slides-strip').check();
    await expect(editor.getByTestId('editor-slides')).toHaveAttribute('data-direction', 'across');
    await expect(editor.getByTestId('editor-slide-thumb')).toHaveCount(3);
    await editor.getByTestId('slides-notes').click();
    await ed.getByTestId('slides-notes-text').fill('Placeholder cue for the presenter.');
    await ed.getByRole('button', { name: 'Keep notes', exact: true }).click();
    await expect(ed.getByTestId('slides-notes-dialog')).toHaveCount(0);
    await expect(editor.getByTestId('slides-notes')).toBeEnabled();
    await editor.getByTestId('editor-canvas').focus();
    await ed.keyboard.press('Escape');
    await ed.mouse.move(guideSize.width / 2, 4);
    await shot(ed, 'editor-slides-1024x645');
  } finally {
    await app.close();
  }
});

test('alpha.14’s phone playlist rows at 375 by 812 as alpha.23 has them: a PDF’s pages to put up and no row menu; Simple Mode’s phone a view (rows, menus and the time bar refused)', async () => {
  const { app } = await launchApp({ ...NETWORK_ENV, ...PDF_ENV });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const show = await placeholderShow(win, { video: true });
    // A PDF in the playlist: a Pro phone's Playlist tab lists its PowerPoints and PDFs only (QA23-PHONE-1).
    const pdfId = await placeholderPdf(win, 'Placeholder rows PDF');
    await win.evaluate(
      async ({ playlistId, presentationId }) => {
        const added = await (globalThis as PageGlobals).drashti.playlists.addItems(playlistId, null, [
          { kind: 'presentation', presentationId },
        ]);
        if (!added.ok) throw new Error(added.message);
      },
      { playlistId: show.playlistId, presentationId: pdfId },
    );
    const items = () =>
      win.evaluate(async (id) => (globalThis as PageGlobals).drashti.playlists.items(id), show.playlistId);
    const { base } = await networkOn(win);
    const code = await pairingCode(win, 'remote', 'Placeholder phone');
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await expect(win.getByTestId('playlist-title')).toHaveText(PLAYLIST);
    const phone = await device('chromium');
    try {
      const p = phone.page;
      const asks = { win, page: p };
      await p.setViewportSize({ width: 375, height: 812 });
      await pairByQr(p, base, code, '/remote');
      await expect(p.getByTestId('connection')).toHaveText('Connected');
      await p.getByTestId('remote-tab-playlist').click();
      await p.getByTestId('remote-playlist').selectOption(show.playlistId);
      const rows = p.getByTestId('remote-items');
      // The PDF's pages are rows under its name; the kirtan's, the picture's and the video's are not a phone's.
      await expect(
        rows
          .locator('[data-testid="remote-item"][data-kind="group"]')
          .filter({ hasText: 'Placeholder rows PDF' }),
      ).toHaveAttribute('aria-expanded', 'true');
      const pages = rows.getByTestId('remote-row').filter({ hasText: 'Placeholder rows PDF_' });
      await expect(pages).toHaveCount(3);
      await expect(rows.getByTestId('remote-row').filter({ hasText: KIRTAN + '_' })).toHaveCount(0);
      await expect(rows.locator('[data-testid="remote-item"][data-kind="media"]')).toHaveCount(0);
      const second = pages.filter({ hasText: 'Placeholder rows PDF_2' });
      await second.click();
      await expect
        .poll(async () => {
          const { state } = await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
          return { presentationId: state.live.presentationId, slideIndex: state.layers.slide?.slideIndex };
        })
        .toEqual({ presentationId: pdfId, slideIndex: 1 });
      await expect(second).toHaveAttribute('data-live', 'true');
      await expect(second).toBeInViewport();

      // Hold and lift without the old longPress helper: that helper waits for a menu that alpha.23 removed.
      const finger = await second.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return {
          pointerId: 41,
          pointerType: 'touch',
          isPrimary: true,
          clientX: r.left + r.width / 2,
          clientY: r.top + r.height / 2,
        };
      });
      await second.dispatchEvent('pointerdown', finger);
      await letTimePass(p, 800, 'a finger stays on the PDF row: no row menu on a phone');
      await expect(p.getByTestId('remote-row-menu')).toHaveCount(0);
      await second.dispatchEvent('pointerup', finger);
      await expect(p.getByTestId('remote-row-menu')).toHaveCount(0);
      await expect(second).toHaveAttribute('data-live', 'true');
      await shot(p, 'phone-playlist-rows-375x812');

      // What the old menu did is still refused (phone-row-menu-375x812 was taken here before alpha.23): the
      // picture's look, Save picture, the quick bar, Rename and Remove.
      const pictureRow = (await items()).find((i) => i.kind === 'media' && i.mediaId === show.pictureMediaId);
      await expectPhoneRefuses(asks, 'GET', `/api/v1/media/${show.pictureMediaId}/look`, undefined, 'media');
      await expectPhoneRefuses(asks, 'POST', '/api/v1/quick-bar', { pins: [] }, 'computer');
      await expectPhoneRefuses(
        asks,
        'POST',
        `/api/v1/media/${show.pictureMediaId}/rename`,
        { name: 'Placeholder renamed' },
        'media',
      );
      await expectPhoneRefuses(
        asks,
        'POST',
        '/api/v1/playlist-items/delete',
        { ids: [pictureRow?.id ?? ''] },
        'computer',
        items,
      );

      // The video's When it ends and its row: refused from the phone; Loop set and the video put up in the window.
      const videoRow = (await items()).find((i) => i.kind === 'media' && i.mediaId === show.videoMediaId);
      await expectPhoneRefuses(
        asks,
        'POST',
        `/api/v1/playlist-items/${videoRow?.id ?? ''}/when-ends`,
        { whenEnds: 'loop' },
        'computer',
        items,
      );
      const looped = await win.evaluate(
        (id) => (globalThis as PageGlobals).drashti.playlists.setWhenEnds(id, 'loop'),
        videoRow?.id ?? '',
      );
      expect(looped.ok).toBe(true);
      await expectPhoneRefuses(
        asks,
        'POST',
        '/api/v1/trigger/item',
        { playlistId: show.playlistId, itemId: videoRow?.id ?? '' },
        'notDeck',
      );
      const played = await win.evaluate(
        ({ playlistId, itemId }) =>
          (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'playItem', playlistId, itemId }),
        { playlistId: show.playlistId, itemId: videoRow?.id ?? '' },
      );
      expect(played.ok).toBe(true);
      await expect
        .poll(async () => {
          const background = (
            await win.evaluate(
              async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state,
            )
          ).layers.background;
          return background?.kind === 'media' ? { mediaId: background.mediaId, loop: background.loop } : null;
        })
        .toEqual({ mediaId: show.videoMediaId, loop: true });

      // Simple Mode: the phone a view of what is live (its Show and the Chat); no time bar, Playlist tab or row menu,
      // and the time bar refused in Simple Mode's words.
      await p.getByTestId('remote-tab-show').click();
      await expect(p.getByTestId('remote-time-bars')).toHaveCount(0);
      await win
        .getByTestId('app-header')
        .getByRole('button', { name: 'Simple Mode', exact: true })
        .dblclick();
      await expect(win.getByTestId('simple-mode')).toBeVisible();
      const simple = p.getByTestId('remote-simple');
      await expect(simple).toBeInViewport();
      await expect(p.getByTestId('remote-live')).toBeVisible();
      await expect(p.getByTestId('remote-time-bars')).toHaveCount(0);
      await expect(p.getByTestId('remote-quick-bar')).toHaveCount(0);
      await expect(p.getByTestId('remote-tab-playlist')).toHaveCount(0);
      await expect(p.getByTestId('remote-tab-show')).toHaveAttribute('aria-selected', 'true');
      await expect(p.getByTestId('remote-tab-chat')).toBeVisible();
      await expect(p.getByTestId('remote-flow')).toBeVisible();
      for (const id of [
        'remote-row',
        'remote-row-menu',
        'remote-back',
        'remote-next-button',
        'remote-slides',
      ])
        await expect(p.getByTestId(id)).toHaveCount(0);
      await expectPhoneRefuses(
        asks,
        'POST',
        '/api/v1/playing/pause',
        { playing: { layer: 'background' } },
        'simple',
      );
      await p.getByRole('tabpanel', { name: 'Show', exact: true }).evaluate((el) => {
        el.scrollTop = 0;
      });
      await shot(p, 'phone-simple-controls-375x812');
      // (phone-simple-row-menu-375x812 was taken here before alpha.23: a Simple Mode phone has no rows.)
    } finally {
      await phone.close();
    }
  } finally {
    await app.close();
  }
});

/** The system's open dialog, asked next, answers with this drawn file or this folder: none of the computer's own. */
const answerOpen = (app: ElectronApplication, path: string) =>
  app.evaluate(({ dialog }, file) => {
    const original = dialog.showOpenDialog.bind(dialog);
    dialog.showOpenDialog = () => {
      dialog.showOpenDialog = original;
      return Promise.resolve({ canceled: false, filePaths: [file] });
    };
  }, path);

test('the Drashti Manual’s pictures: the manual, the guides, the levels, a timer’s and a message’s look, the tools’ sections and their tools, the File menu’s settings and a kirtan bundle (x37)', async () => {
  test.setTimeout(240_000);
  // A placeholder computer name: Report a Problem's review names the computer (alpha.21's picture run showed this
  // Mac's own name there; the OCR read-back caught it).
  const { app, userData } = await launchApp({ DRASHTI_TEST_COMPUTER_NAME: 'Placeholder Mandir Mac' });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await running(win);
  const live = win.getByRole('complementary', { name: 'Live' });
  const toTop = () => liveColumnToTop(live);
  await toTop();
  /** A dialog by its test id, open, its picture taken, then closed with Esc. */
  const dialogShot = async (testId: string, name: string) => {
    const dialog = win.getByTestId(testId);
    await expect(dialog).toBeVisible();
    await shot(win, name);
    await win.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  };

  // Help › Drashti Manual…, at its start, every picture in sight in (the rest wait until they are near); then Help › Guides….
  await chooseMenuItem(app, 'manual');
  const manual = win.getByTestId('manual');
  await expect(manual.getByRole('heading', { level: 1 })).toHaveText('Start here');
  await expect
    .poll(() =>
      manual
        .locator('img')
        .evaluateAll((imgs) =>
          imgs.every(
            (i) => (i as HTMLImageElement).complete || i.getBoundingClientRect().top >= window.innerHeight,
          ),
        ),
    )
    .toBe(true);
  await dialogShot('manual', 'manual-window');
  await chooseMenuItem(app, 'guides');
  await expect(win.getByTestId('guides').getByRole('heading', { level: 1 })).toContainText('The operator');
  await dialogShot('guides', 'manual-guides');

  // How loud: Video muted (red, Muted), then back on.
  const levels = win.getByTestId('sound-levels');
  await levels.scrollIntoViewIfNeeded();
  await win.getByTestId('sound-mute-video').click();
  await expect(win.getByTestId('sound-mute-video')).toHaveText('Muted');
  await part(win, 'manual-levels', [levels], 6);
  await win.getByTestId('sound-mute-video').click();
  await expect(win.getByTestId('sound-mute-video')).not.toHaveText('Muted');

  // A timer's look for the audience: from the Timers tool's body, one body open at a time under the rail.
  await openToolPanel(win, 'timers');
  const timerRow = win.getByTestId('timers').getByTestId('timer-row').first();
  await timerRow.scrollIntoViewIfNeeded();
  await timerRow.getByRole('button', { name: 'How it looks for the audience…' }).click();
  const timerLook = win.getByTestId('timer-look');
  await expect(timerLook).toBeVisible();
  await win.mouse.move(700, 2);
  await timersDrawn(timerLook);
  await shot(win, 'manual-timers');
  await win.keyboard.press('Escape');
  await expect(timerLook).toBeHidden();

  // A new message's look, in its form: then Cancel. From the Messages tool's body, chosen again after Timers.
  // New message opens its own small window (alpha.28, P11): the form is its picture.
  const messages = await openToolPanel(win, 'messages');
  await messages.scrollIntoViewIfNeeded();
  const editor = await openEditor(app, messages.getByRole('button', { name: 'New message' }), 'messages');
  const form = editor.getByTestId('message-form');
  await form.getByRole('textbox', { name: 'Message name' }).fill('Placeholder notice');
  await form.getByRole('textbox', { name: 'Message words' }).fill('Placeholder notice words');
  await expect(form.getByTestId('message-look')).toBeVisible();
  // Its look, from its first choices, in a window as large as a volunteer has it.
  await editor.setViewportSize({ width: 600, height: 900 });
  await form.getByTestId('message-look').evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
  });
  await shot(editor, 'manual-messages');
  await form.getByRole('button', { name: 'Cancel' }).click();
  await editorClosed(app, 'messages');

  // The full named rail and one real selected body replace the old multi-open stack in the manual picture.
  for (const section of LIVE_SECTIONS) {
    const trigger = win.getByTestId(`tool-rail-${section}`);
    if ((await trigger.getAttribute('aria-expanded')) === 'true') await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  }
  await openSection(win, 'video-inputs');
  await win.setViewportSize({ width: 1280, height: 1100 });
  const dock = win.getByTestId('tool-dock');
  const rail = dock.getByRole('toolbar', { name: 'Tools', exact: true });
  const firstTool = rail.getByTestId('tool-rail-audio');
  const lastTool = rail.getByTestId('tool-rail-osc');
  await lastTool.scrollIntoViewIfNeeded();
  await expect(firstTool).toBeInViewport({ ratio: 1 });
  await expect(lastTool).toBeInViewport({ ratio: 1 });
  expect(await rail.locator('[data-testid^="tool-rail-"]').count()).toBe(LIVE_SECTIONS.length);
  await expect(dock.locator('[data-tool-slot]:not([hidden])')).toHaveCount(1);
  await expect(dock.getByTestId('add-video-input')).toBeVisible();
  // The tool buttons and the open tool: the dock is round Pro Mode's whole window since alpha.29 (d10581c36).
  // The pointer off the buttons, whose tip would cover Oops.
  await win.mouse.move(640, 500);
  await part(win, 'manual-more-tools', [rail, dock.locator('[data-arrangement-slot="tool"]')]);
  await win.setViewportSize({ width: 1280, height: 720 });

  // Picture in Picture's own window (alpha.28, P8), as a newcomer meets it: opened from the button at the top, with a
  // picture chosen under What to show small, the preview, Where and how big, and Go live. Nothing is put up, so the hall
  // is never touched and the first-time hint shows.
  const pip = await openPipWindow(app, win);
  await pip.getByTestId('pip-window-kind-media').click();
  await expect(pip.getByTestId('pip-window-go-live')).toBeEnabled();
  await pip.mouse.move(2, 2);
  await part(pip, 'manual-pip', [pip.getByRole('main', { name: 'Picture in Picture window', exact: true })]);
  await closePipWindow(app);
  await openSection(win, 'qr-code');
  await win.getByTestId('qr-code-open').click();
  const qr = win.getByTestId('qr-dialog');
  await qr.getByRole('textbox', { name: 'Link or words' }).fill('https://example.org/placeholder');
  await expect(qr.getByTestId('qr-code')).toBeVisible();
  const logo = makeScene(join(userData, 'Placeholder logo.png'), 'lamp', { size: '320x180' });
  await answerOpen(app, logo);
  await qr.getByRole('button', { name: 'Choose a Picture…' }).click();
  await expect(qr.getByTestId('qr-logo')).toContainText('Placeholder logo.png');
  await expect(qr.getByTestId('qr-code')).toHaveAttribute('data-logo', 'true');
  await qr.getByRole('checkbox', { name: 'Words under the code' }).uncheck();
  await expect(qr.getByRole('button', { name: 'Download…', exact: true })).toBeVisible();
  await dialogShot('qr-dialog', 'manual-qr');
  await chooseMenuItem(app, 'tools-osc');
  await dialogShot('osc-dialog', 'manual-osc');

  // The File menu's settings, each as it opens.
  // Not in Drashti's own folder, which it refuses.
  const drop = mkdtempSync(join(tmpdir(), 'Placeholder drop folder-'));
  writeFileSync(join(drop, 'Placeholder letter.odt'), 'placeholder');
  await answerOpen(app, drop);
  await chooseMenuItem(app, 'drop-folder');
  await win.getByTestId('drop-choose').click();
  await expect(win.getByTestId('drop-state')).toHaveAttribute('data-state', 'watching');
  makeScene(join(drop, 'Placeholder welcome picture.png'), 'garden', { size: '1600x900' });
  await expect(win.getByTestId('drop-not-taken')).toContainText('Placeholder letter.odt', {
    timeout: 40_000,
  });
  await expect(win.getByTestId('drop-state')).toContainText('1 file taken', { timeout: 40_000 });
  await says(win.getByTestId('drop-folder-path'), 'Desktop/Placeholder drop folder');
  await dialogShot('drop-dialog', 'manual-drop-folder');
  await chooseMenuItem(app, 'events-out');
  const events = win.getByTestId('events-dialog');
  // The tests send to this computer alone; the picture names a lights computer's address in the hall.
  await events.getByTestId('events-url').fill('http://127.0.0.1:9/placeholder-lights');
  await events.getByTestId('events-add').click();
  await says(events.getByTestId('events-host-0'), '192.168.1.30:8080');
  for (const kind of ['slide.changed', 'blackout.changed'])
    await events.getByTestId(`events-kind-${kind}-0`).click();
  await events.getByTestId('events-address-0').scrollIntoViewIfNeeded();
  await says(events.getByTestId('events-secret-value'), 'placeholder-secret');
  await dialogShot('events-dialog', 'manual-events-out');

  // The library's Export kirtan bundle….
  await openLibrary(win);
  await win.getByTestId('kirtan-bundle-export').click();
  await dialogShot('kirtan-bundle-export-dialog', 'manual-kirtan-bundle');
  await closeLibrary(win);

  // Help › Report a Problem… (x49): a feature found and ticked, and its words, for the Manual's Help chapter.
  await chooseMenuItem(app, 'report-problem');
  const report = win.getByTestId('report-problem');
  await expect(report).toBeVisible();
  await report.getByLabel('Find a feature').fill('time bar');
  await report.getByRole('checkbox', { name: 'The time bar', exact: true }).click();
  await report
    .getByLabel('What went wrong with The time bar?')
    .fill('Placeholder: the time bar stops at a marker.');
  await report.getByLabel('Find a feature').fill('markers');
  await report.getByRole('checkbox', { name: 'Markers', exact: true }).click();
  await report.getByLabel('What went wrong with Markers?').fill('Placeholder: a marker is missing.');
  await report.getByRole('checkbox', { name: /^Diagnostics/u }).check();
  await report.getByRole('button', { name: 'Review…', exact: true }).click();
  await expect(report.getByTestId('report-review-text')).toContainText('The time bar');
  await expect(report.getByTestId('report-review-text')).toContainText('Markers');
  await expect(report.getByTestId('report-review-file')).toHaveCount(1);
  // Review only: no Send press, attachment picture or real identity (the computer named by the placeholder).
  await expect(report.getByTestId('report-review-text')).toContainText('Computer: Placeholder Mandir Mac');
  await dialogShot('report-problem', 'manual-report-problem');
  await app.close();
});

/*
 * More of the manual's pictures (x37): a hall screen's Adjust the picture… with a corner moved and the grid on the
 * screen; a placeholder video's CC menu beside its time bar, with its two caption languages (SRT files beside it); and
 * Stream settings' YouTube and Send to other software, each with the tests' stand-in on this computer.
 */
test('the Drashti Manual’s pictures: Adjust the picture…, a video’s captions, and Stream settings’ YouTube and Send to other software (x37)', async () => {
  test.setTimeout(240_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-manual-'));
  const google = await googleStandIn({ ingestion: 'rtmp://127.0.0.1:1935/live2' });
  const { app } = await launchApp({
    DRASHTI_TEST_FAKE_DEVICES: '1',
    DRASHTI_TEST_GOOGLE_STANDIN: google.base,
    DRASHTI_TEST_VIDEO_OUT_STAND_IN: join(dir, 'seen.json'),
  });
  try {
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1280, height: 720 });
    await operatorReady(win);
    const screenId = await setUpScreen(win, 'Placeholder hall', 0);
    const out = await outputPage(app);
    await outputReady(out);

    // Adjust the picture…: the top left corner moved in, the grid on the screen while it is open.
    await win.getByRole('button', { name: 'Screens', exact: true }).click();
    await win.getByTestId('screen-row').first().getByTestId('adjust-picture-open').click();
    const adjust = win.getByTestId('adjust-picture');
    await expect(adjust).toBeVisible();
    await expect(out.getByTestId('geometry-grid')).toHaveCount(1);
    await adjust.getByTestId('adjust-corner-0-x').fill('40');
    await adjust.getByTestId('adjust-corner-0-x').press('Enter');
    await adjust.getByTestId('adjust-corner-0-y').fill('24');
    await adjust.getByTestId('adjust-corner-0-y').press('Enter');
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-geometry', /.+/u);
    await shot(win, 'manual-adjust-picture');
    await adjust.getByTestId('adjust-reset').click();
    await adjust.getByTestId('adjust-done').click();
    await expect(adjust).toHaveCount(0);
    await win.getByRole('button', { name: 'Close screens' }).click();
    expect(screenId).not.toBe('');

    // A video with two caption languages beside it, as the background, and its CC menu open.
    const srt =
      '1\n00:00:00,000 --> 00:00:09,000\nFirst placeholder\n\n2\n00:00:09,000 --> 00:00:15,000\nSecond placeholder\n';
    const file = makeScene(join(dir, 'Placeholder captions.webm'), 'sunrise', {
      seconds: 15,
      size: '640x360',
    });
    writeFileSync(join(dir, 'Placeholder captions.en.srt'), srt);
    writeFileSync(join(dir, 'Placeholder captions.gu.auto.srt'), srt);
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    const set = await win.evaluate(
      (id) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'setBackground',
          background: { kind: 'media', mediaId: id, media: 'video', fit: 'fit', loop: true },
        }),
      mediaId,
    );
    expect(set.ok).toBe(true);
    const bars = win.getByTestId('time-bars');
    await expect(bars.locator('[data-playing="background"]')).toBeVisible();
    await win.getByTestId('video-cc').click();
    const menu = win.getByRole('menu', { name: 'Video captions', exact: true });
    await expect(menu.getByRole('menuitemradio')).toHaveCount(3);
    await part(win, 'manual-captions', [win.getByRole('complementary', { name: 'Live' }), menu]);
    await win.keyboard.press('Escape');
    await expect(menu).toBeHidden();

    // Stream settings: YouTube, signed in on the tests' stand-in for Google with a broadcast coming up (as
    // youtube-schedule.spec.ts does), then Send to other software, sending to the stand-in receiver.
    await win.getByTestId('open-stream').click();
    await win.getByTestId('open-stream-settings').click();
    const youtube = win.getByTestId('youtube-settings');
    await app.evaluate(({ shell }) => {
      shell.openExternal = (url: string) => {
        (globalThis as { openedAddress?: string }).openedAddress = url;
        return Promise.resolve();
      };
    });
    await youtube.getByTestId('youtube-set-up').click();
    await youtube.getByTestId('youtube-client-id').fill(STANDIN_CLIENT_ID);
    await youtube.getByTestId('youtube-client-secret').fill(STANDIN_CLIENT_SECRET);
    await youtube.getByTestId('youtube-client-save').click();
    await youtube.getByTestId('youtube-sign-in').click();
    const address = () => app.evaluate(() => (globalThis as { openedAddress?: string }).openedAddress ?? '');
    await expect.poll(address).not.toBe('');
    await google.browse(await address());
    await expect(youtube.getByTestId('youtube-signed-in')).toBeVisible();
    await youtube.getByTestId('youtube-schedule-open').click();
    const schedule = win.getByTestId('youtube-schedule');
    await schedule.getByTestId('youtube-title').fill('Placeholder sabha');
    await schedule.getByTestId('youtube-description').fill('Placeholder words.');
    await schedule.getByTestId('youtube-date').click();
    await schedule.getByRole('button', { name: 'Tomorrow', exact: true }).click();
    await typeTime(schedule.getByTestId('youtube-time'), '18:30');
    await schedule.getByTestId('youtube-schedule-save').click();
    await expect(youtube.getByTestId('youtube-broadcast')).toHaveCount(1);
    await youtube.scrollIntoViewIfNeeded();
    await part(win, 'manual-youtube', [youtube], 12);
    const videoOut = win.getByTestId('video-out');
    await videoOut.getByTestId('video-out-switch').click();
    await expect(videoOut.getByTestId('video-out-state')).toHaveAttribute('data-state', 'sending', {
      timeout: 30_000,
    });
    await videoOut.scrollIntoViewIfNeeded();
    // The words of a Mac's own way, in place of the tests' stand-in's.
    const about = videoOut.getByText('stand-in receiver');
    const words = await about.innerText();
    await says(
      about,
      words.replace('to the tests’ stand-in receiver', 'by Syphon, to other apps on this Mac'),
    );
    await part(win, 'manual-video-out', [videoOut], 12);
    await win.getByRole('button', { name: 'Close stream settings' }).click();
    await win.getByRole('button', { name: 'Close stream' }).click();
  } finally {
    await app.close();
    await google.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

/*
 * The Manual's new video pictures (x66): two drawn scenes and a synthetic tone only. Nothing is put on
 * the screens, streamed or exported. Preparation can finish while idle, and source playback stays private and muted.
 * The lead takes these locally with the rest of this file; x66 does not run the picture spec.
 */
test('the Drashti Manual’s pictures: Edit Video, its Picture and export choices, Media information and Sound and picture with Shape (x66)', async () => {
  test.setTimeout(240_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-video-'));
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1280, height: 1000 });
    await operatorReady(win);
    const file = join(dir, 'Placeholder video editing.mp4');
    // A morning, then an evening: a cut for the scenes to find; a tone under both.
    makeScene(file, 'garden', { seconds: 8, size: '640x360', tone: 120, then: 'evening' });
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    expect(mediaId).not.toBe('');
    await openLibrary(win);
    await win.getByTestId('library-tab-media').click();
    const row = win.getByTestId('media-item').filter({ hasText: 'Placeholder video editing' });
    const openFileTool = async (name: string) => {
      await row.click({ button: 'right' });
      if (name !== 'Edit video…') await openMore(win);
      await win.getByRole('menuitem', { name, exact: true }).click();
    };
    /** One open dialog, pictured with its title and buttons, then closed as x37's captures do. */
    const dialogShot = async (testId: string, name: string) => {
      const dialog = win.getByTestId(testId);
      await expect(dialog).toBeVisible();
      await part(win, name, [dialog]);
      await win.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    };

    await openFileTool('Edit video…');
    const editor = win.getByTestId('edit-video');
    await expect(editor.getByTestId('timeline').locator('img[data-still]')).toHaveCount(10);
    await editor.getByRole('button', { name: 'More', exact: true }).click();
    await expect(
      editor.getByRole('button', { name: 'Add a marker at each scene change', exact: true }),
    ).toBeVisible();
    await editor.getByLabel('Go to time').fill('0:02');
    await editor.getByRole('button', { name: 'Jump', exact: true }).click();
    await expect
      .poll(() => editor.getByTestId('edit-video-preview').evaluate((v: HTMLVideoElement) => v.currentTime))
      .toBeCloseTo(2, 1);
    await editor.getByRole('button', { name: 'Trim', exact: true }).click();
    await win.mouse.move(2, 2);
    await part(win, 'manual-edit-video', [editor]);

    // Default Original shape, crop/colour and blurred fill. No draft edits or saved recipe are invented.
    await editor.getByRole('button', { name: 'Picture', exact: true }).click();
    await expect(editor.getByLabel('Frame shape')).toHaveValue('source');
    await editor.getByRole('region', { name: 'Picture', exact: true }).scrollIntoViewIfNeeded();
    await part(win, 'manual-edit-video-picture', [editor]);

    await editor.getByRole('button', { name: 'Export', exact: true }).click();
    const clip = editor.getByTestId('video-clip-export');
    await clip.getByLabel('Picture and sound').selectOption('original');
    await clip.getByLabel('Clip shape').selectOption('vertical');
    await clip.getByRole('checkbox', { name: 'Also add the clip to Media' }).check();
    await clip.scrollIntoViewIfNeeded();
    await expect(clip.getByRole('button', { name: 'Export clip…', exact: true })).toBeEnabled();
    await part(win, 'manual-edit-video-export', [clip], 12);
    // Export choices are private UI state; never press Export or open a system Save as dialog here.
    await win.keyboard.press('Escape');
    await expect(editor).toBeHidden();

    await openFileTool('Media information…');
    const info = win.getByTestId('media-info');
    await expect(info.getByRole('button', { name: 'Copy', exact: true })).toBeEnabled();
    await info.getByTestId('video-proxy-info').scrollIntoViewIfNeeded();
    await expect(info.getByTestId('video-proxy-info')).toContainText('Next showing uses the original video');
    await says(info.locator('[data-label="From"] dd'), 'Movies/Placeholder video editing.mp4');
    await dialogShot('media-info', 'manual-media-information');

    await openFileTool('Sound and picture…');
    const sound = win.getByTestId('sound-picture');
    await expect(sound.getByLabel('Shape')).toBeEnabled();
    await sound.getByLabel('Shape').selectOption('16:9');
    await expect
      .poll(
        async () =>
          (await win.evaluate((id) => (globalThis as PageGlobals).drashti.media.playback(id), mediaId))
            ?.shape,
      )
      .toBe('16:9');
    await dialogShot('sound-picture', 'manual-sound-picture');
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the audio Trim pictures: an ordinary audio row’s Trim and Pro audio Save as M4A controls', async () => {
  test.setTimeout(180_000);
  const directory = mkdtempSync(join(tmpdir(), 'drashti-audio-trim-pictures-'));
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.setViewportSize({ width: 1280, height: 720 });
    const filename = 'Placeholder audio Trim.wav';
    const source = makeTestTone(join(directory, filename), { seconds: 12, hz: 440 });
    const [mediaId = ''] = await importAndGetIds(win, [source]);
    expect(mediaId).not.toBe('');
    const before = await win.evaluate((id) => (globalThis as PageGlobals).drashti.media.markers(id), mediaId);
    const name = 'Placeholder audio Trim pictures';
    const ordinary = await win.evaluate(
      async ({ mediaId, name }) => {
        const d = (globalThis as PageGlobals).drashti;
        const made = await d.playlists.create(name, null, false);
        if (!made.ok || !made.ids[0]) throw new Error('The ordinary playlist was not created.');
        const playlistId = made.ids[0];
        const added = await d.playlists.addItems(playlistId, null, [{ kind: 'media', mediaId }]);
        if (!added.ok || !added.ids[0]) throw new Error('The ordinary audio row was not added.');
        return { playlistId, itemId: added.ids[0] };
      },
      { mediaId, name },
    );
    await win.getByTestId('playlist-node').filter({ hasText: name }).click();
    const row = win.getByTestId('playlist-item').and(win.locator(`[data-item-id="${ordinary.itemId}"]`));
    await row.click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Trim (start, end and markers)…', exact: true }).click();
    const dialog = win.getByTestId('markers-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('audio')).toHaveCount(1);
    await expect(dialog.locator('video')).toHaveCount(0);
    await expect(dialog.getByTestId('markers-keyframe')).toHaveCount(0);
    await expect
      .poll(() => dialog.locator('audio').evaluate((audio: HTMLAudioElement) => audio.readyState))
      .toBeGreaterThanOrEqual(1);
    await expect(dialog.locator('audio')).toHaveJSProperty('muted', true);
    await dialog.getByTestId('markers-start').fill('0:03.500');
    await dialog.getByTestId('markers-end').fill('0:08.250');
    await expect(dialog.getByTestId('markers-save')).toHaveText('Save trimmed audio');
    await expect(dialog.getByTestId('markers-save')).toBeEnabled();
    await shot(win, 'audio-trim-dialog');

    // Closing real draft edits uses the same discard flow as the existing video pictures.
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await win.getByTestId('keep-changes').getByRole('button', { name: 'Throw them away' }).click();
    await expect(dialog).toHaveCount(0);
    expect(
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.media.rowTrim(id), ordinary.itemId),
    ).toMatchObject({ kind: 'audio', mediaId });

    // Pro's file-level copy controls are a distinct entry point from the ordinary row's Trim.
    await openLibrary(win);
    await win.getByRole('tab', { name: 'Media' }).click();
    await win.getByTestId('media-row').filter({ hasText: filename }).getByTestId('media-markers').click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('audio')).toHaveCount(1);
    await expect(dialog.locator('video')).toHaveCount(0);
    await expect(dialog.getByTestId('markers-keyframe')).toHaveCount(0);
    await expect
      .poll(() => dialog.locator('audio').evaluate((audio: HTMLAudioElement) => audio.readyState))
      .toBeGreaterThanOrEqual(1);
    await expect(dialog.locator('audio')).toHaveJSProperty('muted', true);
    await dialog.getByTestId('markers-start').fill('0:03.500');
    await dialog.getByTestId('markers-end').fill('0:08.250');
    await expect(dialog.getByTestId('markers-save')).toHaveText('Save');
    await expect(dialog).toContainText('Save the selected part as a new AAC audio copy in M4A.');
    await dialog.getByTestId('markers-add-to-library').check();
    await expect(dialog.getByTestId('markers-save-m4a')).toHaveText('Save as M4A…');
    await expect(dialog.getByTestId('markers-save-m4a')).toBeEnabled();
    await shot(win, 'audio-save-m4a');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await win.getByTestId('keep-changes').getByRole('button', { name: 'Throw them away' }).click();
    await expect(dialog).toHaveCount(0);
    expect(
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.media.markers(id), mediaId),
    ).toEqual(before);
    expect(
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.media.rowTrim(id), ordinary.itemId),
    ).toMatchObject({ kind: 'audio', mediaId });
  } finally {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

// Outside-only append proposal for screenshots.spec.ts; no app or screenshot has been run.
test('From a Link: explicit MP3 format and quality in an ordinary playlist (alpha.27 pictures)', async () => {
  test.setTimeout(180_000);
  const work = mkdtempSync(join(tmpdir(), 'drashti-shots-explicit-mp3-'));
  const log = join(work, 'fake.log');
  const { app } = await launchApp({
    DRASHTI_TEST_FAKE_YT_DLP: join(__dirname, '../helpers/shows/fake-yt-dlp.cjs'),
    DRASHTI_TEST_FAKE_YT_DLP_CONFIG: JSON.stringify({
      title: 'Placeholder sabha sound',
      duration: 3725,
      log,
    }),
    DRASHTI_TEST_DOWNLOADS_DIR: join(work, 'Videos'),
  });
  try {
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1600, height: 1000 });
    await operatorReady(win);
    await placeholderShow(win);
    const ordinary = win.getByTestId('playlist-node').filter({ hasText: PLAYLIST });
    await ordinary.click();
    await expect(win.getByTestId('playlist-title')).toHaveText(PLAYLIST);
    await chooseMenuItem(app, 'import-from-link');
    await pasteLink(win, 'https://youtu.be/AAAAAAAAAAA?si=placeholderShare', false);
    const field = win.getByTestId('link-paste');
    const format = field.getByRole('combobox', { name: 'Format', exact: true });
    const quality = field.getByRole('combobox', { name: 'Quality', exact: true });
    await expect(format).toHaveValue('mp4');
    await expect(quality).toHaveValue('1080', { timeout: 60_000 });
    await format.selectOption('mp3');
    await expect(format.locator('option:checked')).toHaveText('MP3 audio');
    await expect(quality).toHaveValue('0');
    await expect(quality.locator('option')).toHaveText([
      /^Best(?:,|$)/u,
      /^192 kbps(?:,|$)/u,
      /^128 kbps(?:,|$)/u,
    ]);
    await field.getByTestId('link-name').fill('Placeholder sabha sound');
    await expect(field.getByText('.mp3', { exact: true })).toBeVisible();
    await expect.poll(async () => (await linkView(win)).phase).toBe('looked');

    // Native select popups are not a page image. Capture each real selected quality instead of
    // inventing a dropdown or claiming a screenshot contains options that its browser did not show.
    for (const [value, label, name] of [
      ['0', 'Best', 'import-link-youtube-explicit-mp3-best'],
      ['192', '192 kbps', 'import-link-youtube-explicit-mp3-192'],
      ['128', '128 kbps', 'import-link-youtube-explicit-mp3-128'],
    ] as const) {
      await quality.selectOption(value);
      await expect(quality).toHaveValue(value);
      await expect(quality.locator('option:checked')).toContainText(label);
      await expect(field.getByTestId('link-name')).toHaveValue('Placeholder sabha sound');
      await expect(field.getByText('.mp3', { exact: true })).toBeVisible();
      await expect(field.getByTestId('link-download')).toBeEnabled();
      await expect(win.getByTestId('playlist-title')).toHaveText(PLAYLIST);
      await expect(ordinary).toBeVisible();
      await savedIn(win);
      await shot(win, name);
    }
    expect(await linkView(win)).toMatchObject({ phase: 'looked', progress: null, saved: null });
    expect(readFileSync(log, 'utf8')).toMatch(/^start look /mu);
    expect(readFileSync(log, 'utf8')).not.toMatch(/^start download /mu);
    // This case pictures configuration only. Download/import/destination outcomes use the real
    // component acceptance cases; no completion or status actor is used to manufacture a picture.
  } finally {
    await app.close();
    rmSync(work, { recursive: true, force: true });
  }
});

/*
 * alpha.27's new layout for the manual (shots10, 9 Dec 2026; the release gate's "fresh screenshots"). The existing cases
 * retake the operator window whole, so its new top bar and bottom strip come with them; these show close up what the
 * manual names but no picture shows yet. In the placeholder sabha running (`running`), at 1280 x 720:
 *   - playlist-view-menu: View, the small icon beside the open playlist's name, its menu open on a thumbnail grid (the
 *     views, then the preview sizes, which only the grid and cards have);
 *   - playlist-view-grid: the open playlist as a thumbnail grid at Medium;
 *   - add-video-dialog: Add a video…, from the end of the playlist, a Library video ticked;
 *   - messages-panel and timers-panel: a message up and a timer going.
 * Nothing is added, saved or taken off for a picture: View goes back to List, and Add a video… is cancelled.
 */
test('alpha.27’s layout: the playlist’s View menu and grid, Add a video…, and the Messages and Timers panels (shots10)', async () => {
  test.setTimeout(240_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-shots-a27-layout-'));
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.setViewportSize({ width: 1280, height: 720 });
    // A video in the Library only, for Add a video… to offer (the Library's own import: no playlist takes it).
    const clip = makeScene(join(dir, 'Placeholder opening video.mp4'), 'sunrise', { seconds: 8 });
    const [clipId = ''] = await importAndGetIds(win, [clip]);
    expect(clipId).not.toBe('');
    await running(win);
    await liveColumnToTop(win.getByRole('complementary', { name: 'Live' }));

    // View beside the open playlist's name: a thumbnail grid at Medium, its menu open (views and sizes), then the grid.
    const open = win.getByTestId('open-playlist');
    await expect(win.getByTestId('playlist-title')).toHaveText(PLAYLIST);
    await chooseView(open, 'grid');
    await choosePreviewSize(open, 208);
    await expect(open).toHaveAttribute('data-playlist-layout', 'grid');
    const view = open.getByTestId('playlist-view');
    await view.click();
    const menu = win.getByRole('menu', { name: 'View', exact: true });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitemradio', { name: 'Thumbnail grid', exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(
      menu.getByRole('menuitemradio', { name: 'Preview size: Medium', exact: true }),
    ).toHaveAttribute('aria-checked', 'true');
    await centre(win, 'playlist-view-menu');
    await win.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await win.setViewportSize({ width: 1280, height: 1000 });
    await centre(win, 'playlist-view-grid');
    await win.setViewportSize({ width: 1280, height: 720 });
    await chooseView(open, 'list');
    await expect(open).toHaveAttribute('data-playlist-layout', 'list');

    // Add a video… at the end of the playlist: its two choices, the Library's video ticked; then Cancel.
    const addVideo = open.getByTestId('playlist-add-video');
    await addVideo.scrollIntoViewIfNeeded();
    await addVideo.click();
    const dialog = win.getByTestId('add-video-dialog');
    await expect(dialog).toContainText(`Add a video to “${PLAYLIST}”`);
    await expect(dialog.getByTestId('add-video-import')).toBeVisible();
    const tick = dialog
      .getByTestId('add-video-list')
      .getByRole('checkbox', { name: /Placeholder opening video\.mp4/u });
    await tick.click();
    await expect(tick).toBeChecked();
    await expect(dialog.getByTestId('add-video-add')).toBeEnabled();
    await shot(win, 'add-video-dialog');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(dialog).toHaveCount(0);

    // The two panels on the right, the window tall enough for all of each: the message from `running`, and its timer.
    await win.setViewportSize({ width: 1280, height: 1000 });
    for (const [kind, name] of [
      ['messages', 'messages-panel'],
      ['timers', 'timers-panel'],
    ] as const) {
      const panel = await openToolPanel(win, kind);
      if (kind === 'timers') {
        const keys = await panel
          .locator('[data-tool-keys] > button')
          .evaluateAll((all) => all.map((key) => Math.round(key.getBoundingClientRect().top)));
        expect(new Set(keys).size, 'a timer’s keys stand on one line').toBe(1);
      }
      await part(win, name, [panel], 8);
    }
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

/*
 * The operator's Chat (alpha.27, chatdel10 6a7d5cdc9, the owner's "we can delete chat in the chat option (for both)" and
 * "but save the logs"), for the manual's "The chat" (phones.md):
 *   - chat-section: the Chat section open under LIVE, a phone's two messages and the operator's reply, with Chat logs
 *     beside Clear chat in its heading (Pro Mode's);
 *   - chat-delete: a phone's message's Delete (the bin beside its time, faint until the pointer comes), asked first:
 *     "Delete this message for everyone?".
 * The phone is a placeholder remote paired at run time (its token never printed); Cancel keeps the message.
 */
test('Chat: the section with Chat logs beside Clear chat, and a message’s Delete asked first (alpha.27, chatdel10)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp(NETWORK_ENV);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // Tall enough for the open section whole under the LIVE block (the messages box is 30vh, at most 20rem).
    await win.setViewportSize({ width: 1280, height: 1400 });
    const { port } = await networkOn(win);
    const token = await pairToken(win, port, 'remote', 'Placeholder phone');
    const named = await apiCall(port, CHAT_API.name, {
      method: 'POST',
      token,
      body: { name: 'Placeholder Volunteer' },
    });
    expect(named.status).toBe(200);
    for (const text of ['Placeholder car 12 is at the gate', 'Placeholder second microphone is ready'])
      expect((await apiCall(port, CHAT_API.send, { method: 'POST', token, body: { text } })).status).toBe(
        200,
      );
    await liveColumnToTop(win.getByRole('complementary', { name: 'Live' }));
    const chat = await openChatSection(win);
    const box = chat.getByTestId('chat-text-box');
    await box.fill('Placeholder thank you, on it');
    await box.press('Enter');
    const messages = chat.getByTestId('chat-message');
    await expect(messages).toHaveCount(3);
    await expect(box).toHaveValue('');
    await expect(chat.getByTestId('chat-open-logs')).toHaveText('Chat logs');
    await expect(chat.getByTestId('chat-clear')).toBeEnabled();
    await chat.scrollIntoViewIfNeeded();
    await expect(chat, 'the open Chat section whole in its picture').toBeInViewport({ ratio: 1 });
    await part(win, 'chat-section', [chat]);

    // A phone's message: the bin beside its time as the pointer comes, then the question (in a 1280 x 720 window).
    await win.setViewportSize({ width: 1280, height: 720 });
    const first = messages.filter({ hasText: 'Placeholder car 12' });
    await first.hover();
    await first.getByTestId('chat-delete').click();
    const confirm = win.getByTestId('chat-delete-confirm');
    await expect(confirm).toContainText('Delete this message for everyone?');
    await expect(confirm).toContainText('It stays in today’s chat log.');
    await shot(win, 'chat-delete');
    await confirm.getByRole('button', { name: 'Cancel' }).click();
    await expect(confirm).toHaveCount(0);
    await expect(messages).toHaveCount(3);
  } finally {
    await app.close();
  }
});

/*
 * Changing the Sabha flow's list (alpha.27, flowedit10 a24336fdf, the owner's "in sabha flow, i can edit, remove or add
 * new stuff in the list (not in pdf off course)"), for the manual's Sabha flow steps (playlists.md):
 *   - sabha-flow-menu: the read list with Now on item 2, item 3's right-click menu open (Edit…, Add item above…, Add
 *     item below…, Remove);
 *   - sabha-flow-item: item 3's Edit: its No. and the PDF's own columns (Program, Details, Duration, Presenter).
 * The placeholder PDF is the flow specs' English one; Escape and Cancel change nothing.
 */
test('Sabha flow: a row’s right-click menu, and its item dialog (alpha.27, flowedit10)', async () => {
  test.setTimeout(180_000);
  // The tests' own running order, its marked words said as placeholders.
  const order = JSON.parse(JSON.stringify(ENGLISH).replaceAll('Flowcheck', 'Placeholder')) as typeof ENGLISH;
  const { english } = await writeFlows({ english: order });
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // Room for the space's five rows, its title and total, under Library.
    await win.setViewportSize({ width: 1280, height: 900 });
    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, order.fileName);
    const rows = panel.getByTestId('flow-row');
    await expect(rows).toHaveCount(5, { timeout: 30_000 });
    await rows.nth(1).click();
    await expect(panel.getByTestId('flow-now')).toContainText('Placeholder clip');
    // B's rows (a14291ad0, 3a587b5a3, 7dbee2226) are taller than at the early run (16e6dc5d3, where 900 was room), so at
    // 900 the read list scrolled its total out of sight (run 48252893067). The window grows by what the space's scrolls
    // still hide, so the picture shows every row, Add item and the total with nothing scrolled.
    const hidden = await panel.getByTestId('flow-total').evaluate((el) => {
      let more = 0;
      for (let n = el.parentElement; n; n = n.parentElement) {
        const y = getComputedStyle(n).overflowY;
        if (y === 'auto' || y === 'scroll') more += n.scrollHeight - n.clientHeight;
      }
      return more;
    });
    if (hidden > 0) await win.setViewportSize({ width: 1280, height: 900 + Math.ceil(hidden) + 8 });

    await rows.nth(2).click({ button: 'right' });
    const menu = win.getByRole('menu', { name: 'Item 3', exact: true });
    for (const name of ['Edit…', 'Add item above…', 'Add item below…', 'Remove'])
      await expect(menu.getByRole('menuitem', { name })).toBeVisible();
    await expect(panel.getByTestId('flow-total')).toBeInViewport();
    await part(win, 'sabha-flow-menu', [panel, menu]);
    await win.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    // Its pencil (its ⋯'s Edit… where the list is narrow).
    await rowAction(win, panel, 2, 'edit');
    const dialog = win.getByTestId('flow-item-dialog');
    await expect(dialog).toContainText('Only Drashti’s list changes: the PDF stays as it is.');
    await expect(dialog.getByTestId('flow-item-no')).toHaveValue('3');
    await expect(dialog.getByTestId('flow-item-cell')).toHaveCount(4);
    await expect(dialog.getByTestId('flow-item-cell').nth(1)).toHaveValue('Placeholder words three');
    await part(win, 'sabha-flow-item', [dialog]);
    await dialog.getByTestId('flow-item-cancel').click();
    await expect(dialog).toHaveCount(0);
    await expect(rows).toHaveCount(5);
  } finally {
    await app.close();
  }
});

test('the sun switch open, the key for Slide changes, and Make a background (alpha.31)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1280, height: 720 });
    await placeholderShow(win);
    const header = win.getByTestId('app-header');
    await header.getByTestId('day-key').click();
    await expect(header.getByTestId('day-switch')).toBeVisible();
    await expect(header.locator('[data-day-moving]')).toHaveCount(0);
    // The mouse is on the glass knob, whose name shows under it: out of sight here, for a picture of the bar alone.
    const name = win.getByRole('tooltip');
    await expect(name).toBeVisible();
    await name.evaluate((el) => (el.style.visibility = 'hidden'));
    await part(win, 'sun-switch', [win.getByTestId('open-stream'), simpleModeButton(win)], 9);
    await win.keyboard.press('Escape');
    await win.setViewportSize({ width: 1600, height: 900 });

    await openLibrary(win);
    await win.getByTestId('presentation-row').filter({ hasText: KIRTAN }).first().click();
    await closeLibrary(win);
    await expect(win.getByTestId('slide-changes')).toBeVisible();
    await win.mouse.move(700, 2);
    await part(win, 'slide-changes-key', [win.getByTestId('slide-grid').locator('[data-strip]')]);
    await win.setViewportSize({ width: 1280, height: 720 });

    await win.locator('[data-arrangement-slot="wallpaper"]').getByTestId('wallpaper-choose').click();
    await win.getByTestId('wallpapers-make').click();
    const made = win.getByTestId('make-background');
    await expect(made.locator('[data-testid="background-tile"][data-painted]')).toHaveCount(22, {
      timeout: 60_000,
    });
    await expect(made.getByTestId('background-sample')).toHaveAttribute('data-painted', /\d/u);
    await shot(win, 'make-a-background');
  } finally {
    await app.close();
  }
});
