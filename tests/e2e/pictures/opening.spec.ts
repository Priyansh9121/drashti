import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  OPENING_DEFAULT_PHOTO_URL,
  type OpeningFilm,
  openingFilmUrl,
  OPENING_MS,
  OPENING_SOUND_VOLUME,
  OPENING_START_HOLD_MS,
} from '../../../src/shared/wallpapers/opening';
import { RECOVERY_MAX_AGE_MS } from '../../../src/shared/library/recovery';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import type { PageGlobals } from '../helpers/helpers';
import {
  chooseMenuItem,
  holdStill,
  importAndGetIds,
  killApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  QUIET,
  setUpScreen,
  testDisplays,
} from '../helpers/helpers';
import * as helpers from '../helpers/helpers';
import { launchApp, putFilm, relaunchApp } from './opening-folder';
import { logLines } from '../helpers/log-lines';
import { fromThePagesStart, holdOpeningFromItsStart, letOpeningGo } from './opening-hold';
import { PLACEHOLDER_OPENING_PHOTO } from './opening-photo';
import { pEvidenceWanted, pHostLine, pOpeningSoundRead, pWindowsLine } from '../helpers/p-evidence';
import {
  drawPicture,
  engineState,
  goLive,
  halves,
  makeSlides,
  plain,
} from '../helpers/shows/placeholder-slides';
import { makeTestTone } from '../helpers/shows/test-media';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The opening (Session 55; alpha.33, the owner's words of 29 Dec 2026: "no opening animations other than a photo"): one
 * photo for one second as Drashti starts, standing still, over the operator window only, while Drashti finishes starting
 * underneath; then the window is simply there. The opening pack's own sound, if it has one, plays gently with the
 * mandir's photo and stops as the second ends, in the operator window only; never a sound with Drashti's default photo.
 * Any key, click or tap ends it at once and reaches nothing beneath (Space never puts up the next slide); never after an
 * unexpected stop, at a new version's first start, when the window is loaded again, or with a library's first welcome;
 * in Simple Mode too; and File › Opening…, with its preview and Load the opening pack…. With nothing chosen, Drashti's
 * default photo alone (the owner's decision of 5 Nov 2026), no opening should its file be missing. One of the owner's
 * films only where its files lie in the data folder. A test sees it only when it asks (DRASHTI_TEST_OPENING=1). Generated
 * pictures, films and tones and placeholder words only: the mandir's own pack never comes near a test, and nor does
 * Drashti's default photo (every Drashti a test starts shows a placeholder made as the run starts instead:
 * tests/e2e/pictures/opening-photo.ts).
 */

const ASK = { DRASHTI_TEST_OPENING: '1' } as const;
/**
 * Windowed outputs (a test-only mode: a 944 × 540 window inside the operator window's area, never on top), as P8 and P9
 * use and every quiet local run already does. On a Mac a full-display output restored over the whole operator window
 * before that window was ever on screen makes the opening wait for it (alpha.28, a-openshown): that covered start has
 * its own test (the last here); the tests that set up a screen and start again start uncovered. Their checks are as
 * before.
 */
const WINDOWED = { DRASHTI_WINDOWED_OUTPUTS: '1' } as const;
/** Its sound was heard well into its file by then, and no farther than this (s). */
const [WELL_IN, STOPPED] = [OPENING_MS / 2000, OPENING_MS / 1000 + 0.6];
/** The most its sound plays at. */
const GENTLY = OPENING_SOUND_VOLUME;
/** makeTestTone's placeholder tone at full gain, as the meter reads it (dBFS): about -24. */
const TONE_DB = 20 * Math.log10(3000 / 32768 / Math.SQRT2);
/** That tone played gently (about -36 dBFS). */
const GENTLE_DB = TONE_DB + 20 * Math.log10(GENTLY);

/** The data folder's log lines that start "Opening:" (never its photo's or its sound's name: checked here too). */
function openingLog(userData: string): string[] {
  if (!existsSync(join(userData, 'logs'))) return [];
  return logLines(userData)
    .filter((l) => l.includes('Opening: '))
    .map((l) => l.slice(l.indexOf('Opening: ')));
}

/** Pictures drawn in the page and imported: their media ids. */
async function pictures(
  win: Page,
  colours: string[][],
  size = { width: 640, height: 360 },
): Promise<string[]> {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-opening-pictures-'));
  const files: string[] = [];
  for (const [i, [left = '0,0,0', right = left]] of colours.entries())
    files.push(
      await drawPicture(win, join(dir, `placeholder-${String(i + 1)}.png`), halves(left, right), size),
    );
  return importAndGetIds(win, files);
}

/** The opening's photo, from Media (null: Drashti's default photo). */
async function choose(win: Page, photo: string | null): Promise<void> {
  const result = await win.evaluate(
    (choice) => (globalThis as PageGlobals).drashti.opening.setChoice(choice),
    { photo },
  );
  expect(result.ok).toBe(true);
}

/**
 * A library started once and quit on purpose (so the next start is a person's start of the same version), set up by
 * `prepare` meanwhile; its data folder.
 */
async function startedOnce(
  prepare: (win: Page, app: ElectronApplication) => Promise<void> = () => Promise.resolve(),
  env: Record<string, string> = {},
  access: Parameters<typeof launchApp>[2] = {},
): Promise<string> {
  const { app, userData } = await launchApp(env, undefined, access);
  const win = await operatorPage(app);
  await operatorReady(win);
  await prepare(win, app);
  await app.close();
  return userData;
}

const opening = (win: Page) => win.getByTestId('opening-start');

/** The log's line for an opening a key or a click ended, with its figures (none if it ended while it held). */
const endedBy = (how: 'key' | 'click') =>
  new RegExp(
    `^Opening: ended by a ${how} after \\d+ ms(?:; its photo was (?:never up|up after \\d+ ms and stood \\d+ ms); the window was (?:not ready by its limit|ready))?$`,
    'u',
  );

/** How the opening's picture stands (or its preview's): from where, whole or filling its place, and where in it. */
const pictureOf = (player: ReturnType<Page['getByTestId']>) =>
  player.evaluate((at) => {
    const { backgroundImage, backgroundSize, backgroundPosition } = getComputedStyle(at);
    return { url: /^url\("(.*)"\)$/u.exec(backgroundImage)?.[1], backgroundSize, backgroundPosition };
  });
const WHOLE = { backgroundSize: 'contain', backgroundPosition: '50% 50%' } as const;

/** What the operator page noted of the opening from its first moments (noteOpeningFromItsStart). */
type StartNoteGlobals = typeof globalThis & {
  openingStartNote?: {
    /** When its cover was first there and visible (as toBeVisible reads it), ms since 1970. */
    coverAt: number | null;
    /** Every way its cover and what is in it looked, in every frame: one for each part where nothing moves. */
    looks: string[];
    /** The most animations under way in it, and films, at any frame; and any words it had. */
    animations: number;
    films: number;
    words: string;
  };
};

/** In the operator page from its first moments (noteOpeningFromItsStart puts it there), until the cover has come and gone. */
function noteOpeningStart(): void {
  const g = globalThis as StartNoteGlobals;
  if (g.openingStartNote) return;
  const note: NonNullable<StartNoteGlobals['openingStartNote']> = {
    coverAt: null,
    looks: [],
    animations: 0,
    films: 0,
    words: '',
  };
  g.openingStartNote = note;
  const until = Date.now() + 120_000;
  const look = () => {
    const cover = document.querySelector('[data-testid="opening-start"]');
    if (cover) {
      const box = cover.getBoundingClientRect();
      if (box.width > 0 && box.height > 0 && getComputedStyle(cover).visibility !== 'hidden')
        note.coverAt ??= Date.now();
      note.animations = Math.max(note.animations, cover.getAnimations({ subtree: true }).length);
      note.films = Math.max(note.films, cover.querySelectorAll('video').length);
      note.words += cover.textContent;
      for (const part of [cover, ...cover.querySelectorAll('*')]) {
        const { opacity, transform, translate, scale, filter, clipPath, backgroundImage } =
          getComputedStyle(part);
        const { x, y } = part.getBoundingClientRect();
        const is = [
          part.getAttribute('data-testid') ?? part.tagName,
          ...[opacity, transform, translate, scale, filter, clipPath, backgroundImage, x, y],
        ].join(' ');
        if (!note.looks.includes(is)) note.looks.push(is);
      }
    }
    if ((note.coverAt === null || cover) && Date.now() < until) requestAnimationFrame(look);
  };
  look();
}

/** Noted from the operator page's first moments, before its opening starts (opening-hold.ts). */
const noteOpeningFromItsStart = (app: ElectronApplication) => fromThePagesStart(app, noteOpeningStart);

/** What the page noted (noteOpeningFromItsStart), once its cover has been visible: as long as a look would wait. */
async function openingStartNoted(win: Page, timeout: number) {
  await expect
    .poll(() => win.evaluate(() => (globalThis as StartNoteGlobals).openingStartNote?.coverAt ?? null), {
      message: 'its cover, visible',
      timeout,
    })
    .not.toBeNull();
}

/** What the page noted of the opening, once it has come (noteOpeningFromItsStart). */
async function openingNoted(win: Page) {
  const note = await win.evaluate(() => (globalThis as StartNoteGlobals).openingStartNote);
  if (!note) throw new Error('The page noted nothing of the opening.');
  return note;
}

/** Nothing in it moved, faded or was said, in any frame from when it came until it had gone. */
async function stoodStill(win: Page, photo: string | RegExp): Promise<void> {
  const { looks, animations, films, words } = await openingNoted(win);
  expect({ animations, films, words }).toEqual({ animations: 0, films: 0, words: '' });
  expect(looks, 'its cover and its photo, each one look from its first frame to its last').toHaveLength(2);
  for (const look of looks) expect(look).toMatch(/^opening(?:-start)? 1 none none none none none /u);
  expect(looks.find((look) => look.startsWith('opening '))).toMatch(photo);
}

/** Drashti started again with its opening held until `letOpeningGo`, for a test that acts while it stands. */
async function relaunchHeld(...start: Parameters<typeof relaunchApp>): ReturnType<typeof relaunchApp> {
  const started = await relaunchApp(...start);
  await holdOpeningFromItsStart(started.app);
  return started;
}

test('stands as Drashti starts, over the operator window only, Drashti starting underneath: the mandir’s photo whole and still, no words, and after its second the window is simply there', async () => {
  test.setTimeout(120_000);
  const userData = await startedOnce(async (win) => {
    const [photo = ''] = await pictures(win, [['235,235,215', '40,60,110']]);
    await choose(win, photo);
    await setUpScreen(win);
  }, WINDOWED);
  // With everything that may move allowed to, and the hall's screens never drawn here (their warm-up kept): neither
  // moves it nor holds it up.
  const { app } = await relaunchApp(userData, {
    ...ASK,
    ...WINDOWED,
    DRASHTI_TEST_HOLD_WARM_UP: '1',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
  });
  // Its own end is judged here: read by its page as it stands, as it can be over before a first look.
  await noteOpeningFromItsStart(app);
  const win = await operatorPage(app);
  await openingStartNoted(win, 15_000);
  await operatorReady(win);
  // Never on a hall screen.
  const output = await outputPage(app);
  await expect(output.locator('#root')).toBeAttached();
  await expect(output.getByTestId('opening')).toHaveCount(0);
  await expect(output.getByTestId('opening-start')).toHaveCount(0);
  await expect(opening(win)).toHaveCount(0, { timeout: OPENING_START_HOLD_MS });
  await stoodStill(win, /url\("drashti-media:\/\/(?:opening|media)\//u);
  await expect.poll(() => openingLog(userData).join(' | ')).toContain('Opening: ended by itself after');
  const log = openingLog(userData);
  // The first start (a test not asking) said why it did not play; this one, that it did.
  expect(log).toContain('Opening: not played (in a test that does not ask for it)');
  expect(log).toContain('Opening: plays (its photo)');
  expect(log.at(-1)).toMatch(/; the window was ready$/u);
  const stood = Number(/ and stood (\d+) ms;/u.exec(log.at(-1) ?? '')?.[1]);
  expect(stood, 'its whole second').toBeGreaterThanOrEqual(OPENING_MS);
  expect(log.join(' ')).not.toContain('placeholder');
  await app.close();
});

for (const { how, motion } of [
  { how: 'with everything allowed to move', motion: 'lively' },
  { how: 'with Interface motion Off', motion: 'off' },
] as const)
  test(`with nothing chosen, the default photo alone, whole and still, ${how}, never with a sound; File › Opening… previews it`, async () => {
    test.setTimeout(120_000);
    const userData = await startedOnce(async (win) => {
      const set = await win.evaluate(
        (to) => (globalThis as PageGlobals).drashti.appearance.setMotion(to),
        motion,
      );
      expect(set.ok).toBe(true);
    });
    const { app } = await relaunchHeld(userData, ASK);
    await noteOpeningFromItsStart(app);
    const win = await operatorPage(app);
    await expect(opening(win)).toBeVisible({ timeout: 15_000 });
    const player = win.getByTestId('opening');
    await expect(player).toHaveAttribute('data-opening-up', 'true');
    expect(await pictureOf(player)).toEqual({ url: OPENING_DEFAULT_PHOTO_URL, ...WHOLE });
    // The tests' own placeholder, never Drashti's photo.
    expect(
      await win.evaluate(async (src) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return { width: image.naturalWidth, height: image.naturalHeight };
      }, OPENING_DEFAULT_PHOTO_URL),
    ).toEqual(PLACEHOLDER_OPENING_PHOTO);
    await expect(win.locator('[data-opening-sound]')).toHaveCount(0);
    await win.keyboard.press('Escape');
    await expect(opening(win)).toHaveCount(0);
    await stoodStill(win, /url\("drashti-media:\/\/opening-default\/photo"\)/u);
    await expect.poll(() => openingLog(userData)).toContain('Opening: plays (the default photo)');
    await operatorReady(win);
    await chooseMenuItem(app, 'opening');
    const dialog = win.getByTestId('opening-dialog');
    await expect(dialog.locator(`img[src="${OPENING_DEFAULT_PHOTO_URL}"]`)).toBeVisible();
    await dialog.getByTestId('opening-play').click();
    const preview = dialog.getByTestId('opening-preview');
    expect(await pictureOf(preview)).toEqual({ url: OPENING_DEFAULT_PHOTO_URL, ...WHOLE });
    await expect(preview).toHaveCount(0, { timeout: 10_000 });
    await app.close();
  });

test('the default photo’s file missing: no opening, the window is there as at any start, and the log says why', async () => {
  test.setTimeout(120_000);
  const userData = await startedOnce();
  rmSync(join(userData, 'openings', 'default.jpg'));
  const { app } = await helpers.relaunchApp(userData, ASK);
  const win = await operatorPage(app);
  await operatorReady(win);
  await expect(opening(win)).toHaveCount(0);
  await expect
    .poll(() => openingLog(userData).at(-1))
    .toBe('Opening: not played (the default photo’s file is missing)');
  await app.close();
});

test('without the folder there is no opening at all: straight into the window, no code of it read, nothing in the menu; and what was chosen is there again with the folder', async () => {
  test.setTimeout(150_000);
  const { app: once, userData } = await launchApp();
  const before = await operatorPage(once);
  await operatorReady(before);
  await putFilm(before, userData, 'doors');
  expect(await filmChosen(before, 'doors')).toMatchObject({ ok: true });
  await once.close();
  const played = () => openingLog(userData).filter((line) => line.startsWith('Opening: plays'));
  const folder = join(userData, 'openings');
  renameSync(folder, `${folder} away`);
  const { app } = await helpers.relaunchApp(userData, ASK);
  await noteOpeningFromItsStart(app);
  const win = await operatorPage(app);
  await operatorReady(win);
  expect(await win.evaluate(() => (globalThis as StartNoteGlobals).openingStartNote?.coverAt)).toBeNull();
  await letTimePass(win, 1500, 'what a window reads ahead once it is idle');
  const read = await win.evaluate(() => performance.getEntriesByType('resource').map(({ name }) => name));
  expect(read.filter((name) => /opening/iu.test(name))).toEqual([]);
  const inMenu = (id: string) =>
    app.evaluate(({ Menu }, item) => Menu.getApplicationMenu()?.getMenuItemById(item)?.label ?? null, id);
  expect(await inMenu('opening')).toBeNull();
  expect(await inMenu('sign-in-page')).toBe('Sign-In Page');
  expect(played()).toEqual([]);
  await app.close();
  expect(existsSync(folder)).toBe(false);

  renameSync(`${folder} away`, folder);
  const { app: back } = await relaunchApp(userData, ASK);
  await expect.poll(played).toEqual(['Opening: plays (its film, doors)']);
  await back.close();
});

/** A film chosen in File › Opening…, as alpha.32 kept it too. */
const filmChosen = (win: Page, film: OpeningFilm) =>
  win.evaluate((one) => (globalThis as PageGlobals).drashti.opening.setChoice({ film: one }), film);

test('one of the owner’s films, its files in the data folder: it fills the window out of its own dark and fades into it, the doors’ with their light, and no sound; a key ends it', async () => {
  test.setTimeout(150_000);
  const { app: once, userData } = await launchApp();
  const before = await operatorPage(once);
  await operatorReady(before);
  await putFilm(before, userData, 'doors');
  expect(await filmChosen(before, 'doors')).toMatchObject({ ok: true, view: { film: 'doors' } });
  await once.close();
  const { app } = await relaunchApp(userData, ASK);
  await noteOpeningFromItsStart(app);
  const win = await operatorPage(app);
  await openingStartNoted(win, 15_000);
  await expect(opening(win)).toHaveCount(0, { timeout: OPENING_START_HOLD_MS + 10_000 });
  const { films, animations, looks } = await openingNoted(win);
  expect({ films, animations }).toEqual({ films: 1, animations: 2 });
  expect(looks.some((look) => look.includes(openingFilmUrl('doors', 'dark')))).toBe(true);
  await expect.poll(() => openingLog(userData).at(-1) ?? '').toMatch(/^Opening: ended by itself/u);
  expect(openingLog(userData)).toContain('Opening: plays (its film, doors)');
  // Its 3.9 s and its fade.
  const stood = Number(/ and stood (\d+) ms;/u.exec(openingLog(userData).at(-1) ?? '')?.[1]);
  expect(stood).toBeGreaterThanOrEqual(4400);
  await app.close();

  const again = await relaunchHeld(userData, ASK);
  const page = await operatorPage(again.app);
  const player = page.getByTestId('opening');
  await expect(player).toHaveAttribute('data-opening-up', 'true', { timeout: 15_000 });
  const film = player.locator('video');
  await expect(film).toHaveAttribute('src', openingFilmUrl('doors', 'film'));
  expect(await film.evaluate((v: HTMLVideoElement) => [v.muted, getComputedStyle(v).objectFit])).toEqual([
    true,
    'cover',
  ]);
  await page.keyboard.press('Escape');
  await expect(opening(page)).toHaveCount(0);
  // With Interface motion Off, one lit picture of it, and the film is never asked for.
  await page.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off'));
  await again.app.close();
  const still = await relaunchHeld(userData, ASK);
  const quiet = await operatorPage(still.app);
  await expect(quiet.getByTestId('opening')).toHaveAttribute('data-opening-up', 'true', { timeout: 15_000 });
  expect(await pictureOf(quiet.getByTestId('opening'))).toMatchObject({
    url: openingFilmUrl('doors', 'lit'),
  });
  await expect(quiet.getByTestId('opening').locator('video')).toHaveCount(0);
  await still.app.close();
});

for (const { what, there } of [
  { what: 'whose files are not on this computer', there: () => Promise.resolve() },
  {
    what: 'whose file is too large',
    there: (win: Page, userData: string) =>
      putFilm(win, userData, 'doors', { film: new Uint8Array(3 * 1024 * 1024 + 1) }),
  },
  { what: 'with only files of another name there', there: putFilm },
])
  test(`a film chosen before, ${what}: the photo, without a word, and File › Opening… speaks of no film`, async () => {
    test.setTimeout(120_000);
    const { app: once, userData } = await launchApp();
    const before = await operatorPage(once);
    await operatorReady(before);
    await there(before, userData, 'another');
    // Kept as alpha.32 kept it.
    await filmChosen(before, 'doors');
    await once.close();
    const { app } = await relaunchApp(userData, ASK);
    await noteOpeningFromItsStart(app);
    const win = await operatorPage(app);
    await openingStartNoted(win, 15_000);
    await expect(opening(win)).toHaveCount(0, { timeout: OPENING_START_HOLD_MS });
    await stoodStill(win, /url\("drashti-media:\/\/opening-default\/photo"\)/u);
    expect(openingLog(userData)).toContain('Opening: plays (the default photo)');
    expect(openingLog(userData).join(' ')).not.toMatch(/film/u);
    await operatorReady(win);
    await chooseMenuItem(app, 'opening');
    const dialog = win.getByTestId('opening-dialog');
    await expect(dialog.getByTestId('opening-photo')).toBeVisible();
    await expect(dialog.getByTestId('opening-play')).toBeVisible();
    await expect(dialog.locator('[data-testid^="opening-plays-"]')).toHaveCount(0);
    await expect(dialog).not.toContainText(/film|What plays|sign-in/iu);
    await app.close();
  });

test('a film that is damaged: the photo stands in its place, and then the window is there', async () => {
  test.setTimeout(120_000);
  const { app: once, userData } = await launchApp();
  const before = await operatorPage(once);
  await operatorReady(before);
  await putFilm(before, userData, 'doors', { film: Buffer.from('not a film at all') });
  expect(await filmChosen(before, 'doors')).toMatchObject({ ok: true });
  await once.close();
  const { app } = await relaunchHeld(userData, ASK);
  const win = await operatorPage(app);
  const player = win.getByTestId('opening');
  await expect(player).toHaveAttribute('data-opening-shows', 'photo', { timeout: 15_000 });
  await expect(player).toHaveAttribute('data-opening-up', 'true');
  expect(await pictureOf(player)).toEqual({ url: OPENING_DEFAULT_PHOTO_URL, ...WHOLE });
  await expect(player.locator('video')).toHaveCount(0);
  await letOpeningGo(win);
  await expect(opening(win)).toHaveCount(0, { timeout: 5000 });
  await operatorReady(win);
  await app.close();
});

test('File › Opening… offers the films that lie in the data folder beside the photo, and goes back to it', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  await putFilm(win, userData, 'doors');
  await putFilm(win, userData, 'space');
  await chooseMenuItem(app, 'opening');
  const dialog = win.getByTestId('opening-dialog');
  const plays = (which: string) => dialog.getByTestId(`opening-plays-${which}`);
  await expect(plays('photo')).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('[data-testid^="opening-plays-"]')).toHaveText([
    'A photo',
    'The mandir’s doors',
    'Space flight',
  ]);
  for (const film of ['space', 'doors'] as const) {
    await plays(film).click();
    await expect(plays(film)).toHaveAttribute('aria-pressed', 'true');
    await expect(plays('photo')).toHaveAttribute('aria-pressed', 'false');
    await expect(dialog.locator(`img[src="${openingFilmUrl(film, 'lit')}"]`)).toBeVisible();
  }
  // Its photo and sound are kept, and are not spoken of while they do not play.
  for (const id of ['opening-photo', 'opening-sound']) await expect(dialog.getByTestId(id)).toHaveCount(0);
  await expectNoSeriousA11yIssues(win, 'File › Opening… with a film chosen');
  const kept = () => win.evaluate(() => (globalThis as PageGlobals).drashti.opening.view());
  expect(await kept()).toMatchObject({ film: 'doors', photo: null });
  await plays('photo').click();
  await expect(plays('photo')).toHaveAttribute('aria-pressed', 'true');
  expect(await kept()).not.toHaveProperty('film');
  await expect(dialog.getByTestId('opening-photo')).toBeVisible();
  await app.close();
});

test('any key ends it at once, and the show never hears that key: Space changes nothing on the screens, the next Space does', async () => {
  test.setTimeout(120_000);
  let id = '';
  const userData = await startedOnce(async (win) => {
    id = await makeSlides(
      win,
      'Placeholder opening keys',
      [{ words: 'Placeholder one' }, { words: 'Placeholder two' }],
      {
        kind: 'cut',
        durationMs: 0,
      },
    );
  });
  const { app } = await relaunchHeld(userData, ASK);
  const win = await operatorPage(app);
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  await operatorReady(win);
  // Something live underneath, so a Space the show heard would show: Next puts up its next slide, or (with no
  // playlist open) the first slide of the presentation chosen in the middle. Either way what is live changes.
  const live = async () => {
    const state = await engineState(win);
    return `${state.live.presentationId ?? '-'} · ${String(state.layers.slide?.slideIndex ?? '-')}`;
  };
  await goLive(win, id, 0);
  await expect.poll(live).toBe(`${id} · 0`);
  await expect(opening(win)).toBeVisible();
  await win.keyboard.press('Space');
  await expect(opening(win)).toHaveCount(0);
  await holdStill(
    async () => (await live()) === `${id} · 0`,
    500,
    'the Space that ended the opening never reached the show',
  );
  await win.keyboard.press('Space');
  await expect.poll(live).not.toBe(`${id} · 0`);
  await expect.poll(() => openingLog(userData).at(-1) ?? '').toMatch(endedBy('key'));
  await app.close();
});

test('a click ends it at once and lands on nothing beneath; a tap ends it too', async () => {
  test.setTimeout(120_000);
  const userData = await startedOnce();
  const first = await relaunchHeld(userData, ASK);
  const win = await operatorPage(first.app);
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  await operatorReady(win);
  // Black-out's own button, under the opening: the click that ends it must not turn it on.
  const blackout = win.getByTestId('blackout-button');
  const box = await blackout.boundingBox();
  if (!box) throw new Error('no Black-out button');
  await expect(opening(win)).toBeVisible();
  await win.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(opening(win)).toHaveCount(0);
  await holdStill(
    async () => !(await engineState(win)).blackout,
    500,
    'the click that ended the opening never reached Black-out',
  );
  // The next click is the show's.
  await blackout.click();
  await expect.poll(async () => (await engineState(win)).blackout).toBe(true);
  await first.app.close();
  await expect.poll(() => openingLog(userData).at(-1) ?? '').toMatch(endedBy('click'));

  // A tap (a touch screen's finger): the same.
  const second = await relaunchHeld(userData, ASK);
  const again = await operatorPage(second.app);
  await expect(opening(again)).toBeVisible({ timeout: 15_000 });
  const cdp = await again.context().newCDPSession(again);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const at = { x: 200, y: 200 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(opening(again)).toHaveCount(0);
  await second.app.close();
  await expect.poll(() => openingLog(userData).at(-1) ?? '').toMatch(endedBy('click'));
});

test('never after an unexpected stop: the show comes back first, as before', async () => {
  test.setTimeout(120_000);
  let id = '';
  const userData = await startedOnce(async (win) => {
    id = await makeSlides(win, 'Placeholder opening recovery', [{ words: 'Placeholder back' }], {
      kind: 'cut',
      durationMs: 0,
    });
    await setUpScreen(win);
  });
  // This first start keeps its full-display screen: on CI's one-display Mac it covers the operator window from its
  // start, so the opening holds, waiting for the window to be on screen (alpha.28, a-openshown), and the Escape
  // below ends it during that wait (the wait itself: the covered starts, the last tests here). Elsewhere it plays, held
  // from its first frame for the look.
  const covered = process.platform === 'darwin' && !QUIET;
  const first = await (covered ? relaunchApp : relaunchHeld)(userData, ASK);
  const win = await operatorPage(first.app);
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  await win.keyboard.press('Escape');
  await expect(opening(win)).toHaveCount(0);
  await expect.poll(() => openingLog(userData).at(-1) ?? '').toMatch(endedBy('key'));
  await operatorReady(win);
  await goLive(win, id, 0);
  await expect.poll(() => readFileSync(join(userData, 'live-state.json'), 'utf8')).toContain('slideIndex');
  await killApp(first.app);
  const second = await relaunchApp(userData, ASK);
  const back = await operatorPage(second.app);
  await operatorReady(back);
  const output = await outputPage(second.app);
  await expect(output.locator('[data-layer="slide"]')).toContainText('Placeholder back', { timeout: 30_000 });
  await expect(opening(back)).toHaveCount(0);
  expect(openingLog(userData).at(-1)).toBe('Opening: not played (after an unexpected stop)');
  await second.app.close();
});

/** The run named in the restart-recovery file, or null (as simple-mode.spec.ts reads it). */
function savedRun(userData: string): string | null {
  try {
    return (
      (JSON.parse(readFileSync(join(userData, 'live-state.json'), 'utf8')) as { session?: string }).session ??
      null
    );
  } catch {
    return null;
  }
}

test('after an unexpected stop more than three hours before, it plays again: that start is as after a quit on purpose', async () => {
  test.setTimeout(120_000);
  const userData = await startedOnce();
  const before = savedRun(userData);
  const first = await relaunchApp(userData);
  await operatorReady(await operatorPage(first.app));
  // Its own run saved, then stopped dead, as a computer switched off with Drashti open.
  await expect.poll(() => savedRun(userData)).not.toBe(before);
  await killApp(first.app);
  // ...the day before: the saved show's time moved back past the three hours (shared/library/recovery.ts).
  const file = join(userData, 'live-state.json');
  const saved = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  writeFileSync(
    file,
    JSON.stringify({ ...saved, savedAt: new Date(Date.now() - RECOVERY_MAX_AGE_MS - 60_000).toISOString() }),
  );
  const second = await relaunchApp(userData, ASK);
  await noteOpeningFromItsStart(second.app);
  const win = await operatorPage(second.app);
  await openingStartNoted(win, 15_000);
  await win.keyboard.press('Escape');
  await expect(opening(win)).toHaveCount(0);
  await second.app.close();
});

test('never at a new version’s first start (an update’s), nor when the window is loaded again; then as before', async () => {
  test.setTimeout(120_000);
  const userData = await startedOnce();
  const updated = await relaunchApp(userData, { ...ASK, DRASHTI_TEST_VERSION: '1.0.0-alpha.99' });
  const win = await operatorPage(updated.app);
  await operatorReady(win);
  await expect(opening(win)).toHaveCount(0);
  expect(openingLog(userData).at(-1)).toBe('Opening: not played (at the first start of 1.0.0-alpha.99)');
  await updated.app.close();
  // The same version again: it plays; the window loaded again (as the watchdog reloads it): it does not.
  const again = await relaunchApp(userData, { ...ASK, DRASHTI_TEST_VERSION: '1.0.0-alpha.99' });
  await noteOpeningFromItsStart(again.app);
  const page = await operatorPage(again.app);
  await openingStartNoted(page, 15_000);
  await page.keyboard.press('Shift');
  await expect(opening(page)).toHaveCount(0);
  await again.app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('index.html'))
      ?.webContents.reload();
  });
  await page.waitForLoadState('domcontentloaded');
  await operatorReady(page);
  await holdStill(
    async () => (await opening(page).count()) === 0,
    1500,
    'a window loaded again (as the watchdog reloads it) never plays the opening',
  );
  await again.app.close();
});

test('on a library’s first start the welcome comes instead, never both; once it is answered, the opening plays', async () => {
  test.setTimeout(120_000);
  // Started once without the welcome (the tests' usual start), so the version is known.
  const userData = await startedOnce();
  const WELCOME = { DRASHTI_TEST_NO_WIZARD: '0', ...ASK };
  const first = await relaunchApp(userData, WELCOME);
  const win = await operatorPage(first.app);
  await expect(win.getByTestId('welcome')).toBeVisible({ timeout: 15_000 });
  await expect(opening(win)).toHaveCount(0);
  expect(openingLog(userData).at(-1)).toBe('Opening: not played (the first start’s welcome comes instead)');
  await win.getByTestId('welcome-skip').click();
  await first.app.close();
  const second = await relaunchApp(userData, WELCOME);
  await noteOpeningFromItsStart(second.app);
  const next = await operatorPage(second.app);
  await openingStartNoted(next, 15_000);
  await expect(next.getByTestId('welcome')).toHaveCount(0);
  await second.app.close();
});

test('in Simple Mode too, ended by a key the same way', async () => {
  test.setTimeout(120_000);
  const userData = await startedOnce(() => Promise.resolve(), {}, { mode: 'simple' });
  const { app } = await relaunchHeld(userData, ASK, { mode: 'simple' });
  const win = await operatorPage(app);
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  await expect(win.getByTestId('simple-mode')).toBeAttached();
  await win.keyboard.press('Enter');
  await expect(opening(win)).toHaveCount(0);
  await expect.poll(() => openingLog(userData).at(-1) ?? '').toMatch(endedBy('key'));
  await app.close();
});

test('File › Opening… at 1024 × 645 and 1280 × 720: a photo from Media, a preview, its copy made, and turned off', async () => {
  test.setTimeout(180_000);
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await pictures(win, [['235,200,120'], ['40,90,160']], { width: 1600, height: 900 });
  for (const size of [CI_WINDOW, { width: 1280, height: 720 }]) {
    await sizeOperatorWindow(app, win, size);
    await chooseMenuItem(app, 'opening');
    const dialog = win.getByTestId('opening-dialog');
    await expect(dialog).toBeVisible();
    await expectNoSeriousA11yIssues(win, `File › Opening… at ${String(size.width)} × ${String(size.height)}`);
    for (const id of [
      'opening-on',
      'opening-play',
      'opening-choose-photo',
      'opening-sound',
      'opening-load-pack',
    ]) {
      await dialog.getByTestId(id).scrollIntoViewIfNeeded();
      await expect(dialog.getByTestId(id)).toBeInViewport();
    }
    // No sound loaded: it says so.
    await expect(dialog.getByTestId('opening-sound')).toContainText('No sound');
    await expect(dialog.getByTestId('opening-remove-sound')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }
  await chooseMenuItem(app, 'opening');
  const dialog = win.getByTestId('opening-dialog');
  await dialog.getByTestId('opening-choose-photo').click();
  await win
    .getByTestId('media-picker')
    .getByRole('button', { name: /placeholder-1/u })
    .click();
  // Its copy for the opening is made, at most the window's size, and kept in the media folder.
  await expect(dialog.getByTestId('opening-photo')).toContainText('placeholder-1', { timeout: 20_000 });
  expect(readdirSync(join(userData, 'Media', 'opening')).filter((f) => f.endsWith('.jpg'))).toHaveLength(1);
  const kept = await win.evaluate(() => (globalThis as PageGlobals).drashti.opening.view());
  expect(kept).toMatchObject({ photo: { ready: true, gone: false }, sound: null });
  // Another chosen replaces it: one photo.
  await dialog.getByTestId('opening-choose-photo').click();
  await win
    .getByTestId('media-picker')
    .getByRole('button', { name: /placeholder-2/u })
    .click();
  await expect(dialog.getByTestId('opening-photo')).toContainText('placeholder-2', { timeout: 20_000 });
  // The preview plays it in the dialog, and ends by itself.
  await dialog.getByTestId('opening-play').click();
  const preview = dialog.getByTestId('opening-preview');
  const pictured = await pictureOf(preview);
  expect(pictured).toMatchObject(WHOLE);
  expect(pictured.url).toMatch(/^drashti-media:\/\/opening\//u);
  await expect(preview).toHaveCount(0, { timeout: 10_000 });
  // Taken out: the default photo again.
  await dialog.getByTestId('opening-remove-photo').click();
  await expect(dialog.locator(`img[src="${OPENING_DEFAULT_PHOTO_URL}"]`)).toBeVisible();
  await expect
    .poll(() => win.evaluate(() => (globalThis as PageGlobals).drashti.opening.view().then((v) => v.photo)))
    .toBeNull();
  // Turned off: the next start does not play it.
  await dialog.getByTestId('opening-on').click();
  await expect
    .poll(() => win.evaluate(() => (globalThis as PageGlobals).drashti.opening.view().then((v) => v.on)))
    .toBe(false);
  await app.close();
  const again = await relaunchApp(userData, ASK);
  const page = await operatorPage(again.app);
  await operatorReady(page);
  await expect(opening(page)).toHaveCount(0);
  expect(openingLog(userData).at(-1)).toBe('Opening: not played (turned off in File › Opening…)');
  await again.app.close();
});

/** Each pack's photos a colour of their own, so no two packs' photos are the same file (an import would see one). */
let packs = 0;

/** An opening pack of its own: `photos` numbered photos, words.txt with `lines` lines if asked, and files at its top. */
async function packOf(
  win: Page,
  o: { photos: number[]; lines?: number; top?: Record<string, string | Uint8Array> },
): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), 'drashti-opening-pack-'));
  mkdirSync(join(root, 'photos'));
  const shade = 40 + 15 * (packs++ % 12);
  for (const n of o.photos)
    await drawPicture(
      win,
      join(root, 'photos', `${String(n)}.png`),
      plain(`${String(20 * n)},${String(shade)},120`),
    );
  if (o.lines !== undefined)
    writeFileSync(
      join(root, 'words.txt'),
      Array.from({ length: o.lines }, (_, i) => `Placeholder pack line ${String(i + 1)}`).join('\n'),
    );
  for (const [name, bytes] of Object.entries(o.top ?? {})) writeFileSync(join(root, name), bytes);
  return root;
}

/** Load the opening pack… with this folder chosen (the folder dialog answered by the test). */
async function loadPack(app: ElectronApplication, win: Page, root: string): Promise<void> {
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] });
  }, root);
  await win.getByTestId('opening-dialog').getByTestId('opening-load-pack').click();
}

const mediaCount = async (win: Page) =>
  (await win.evaluate(() => (globalThis as PageGlobals).drashti.library.listMedia())).length;

test('Load the opening pack…: its photo 1 is enough; an alpha.15 pack loads its photo 1 only; a pack without photo 1 says so, and nothing changes', async () => {
  test.setTimeout(150_000);
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const [before = ''] = await pictures(win, [['90,90,90']]);
  await choose(win, before);
  await chooseMenuItem(app, 'opening');
  const dialog = win.getByTestId('opening-dialog');
  await expect(dialog).toBeVisible();
  // No photo 1: said, and nothing changes.
  await loadPack(app, win, await packOf(win, { photos: [2, 3], lines: 5 }));
  await expect(dialog.getByTestId('opening-problem')).toHaveText(
    'The opening pack has no photo 1 (photos/1.jpg). Nothing was changed.',
  );
  expect((await win.evaluate(() => (globalThis as PageGlobals).drashti.opening.view())).photo?.mediaId).toBe(
    before,
  );
  // Photo 1 alone is a whole pack.
  const count = await mediaCount(win);
  await loadPack(app, win, await packOf(win, { photos: [1] }));
  await expect(dialog.getByTestId('opening-problem')).toHaveCount(0);
  await expect(dialog.getByTestId('opening-photo')).toHaveText('1.png', { timeout: 30_000 });
  expect(await mediaCount(win)).toBe(count + 1);
  // An alpha.15 pack: eight photos and five lines. Its photo 1 only comes into Media; its words are left alone.
  await loadPack(app, win, await packOf(win, { photos: [1, 2, 3, 4, 5, 6, 7, 8], lines: 5 }));
  await expect.poll(() => mediaCount(win), { timeout: 30_000 }).toBe(count + 2);
  await expect(dialog.getByTestId('opening-problem')).toHaveCount(0);
  const after = await win.evaluate(() => (globalThis as PageGlobals).drashti.opening.view());
  expect(after).toMatchObject({ photo: { name: '1.png', gone: false }, sound: null });
  await expect(dialog.getByTestId('opening-sound')).toContainText('No sound');
  expect(openingLog(userData).join(' ')).not.toContain('Placeholder');
  await app.close();
});

interface SoundNote {
  /** When (ms from the noting's start). */
  t: number;
  there: boolean;
  /** How loud its way out is (dBFS, -100 for silence), as the opening measures it. */
  level: number;
  paused: boolean;
  /** Where it is in its file (s). */
  at: number;
}

type SoundNotes = typeof globalThis & { openingSoundNotes?: SoundNote[] };

/** In the operator page: the opening's sound noted every 25 ms from now, or once it is there (`onceThere`), for 15 s. */
function noteSoundHere(onceThere: boolean): void {
  const g = globalThis as SoundNotes;
  if (onceThere && g.openingSoundNotes) return;
  const notes: SoundNote[] = [];
  g.openingSoundNotes = notes;
  const t0 = performance.now();
  const timer = setInterval(() => {
    // The opening's sound's mark (opening-sound.ts, alpha.28: Web Audio from its own bytes, no element playing it).
    const el = document.querySelector<HTMLElement>('[data-opening-sound]');
    if (onceThere && notes.length === 0 && el === null) return;
    notes.push({
      t: Math.round(performance.now() - t0),
      there: el !== null,
      level: Number(el?.dataset['level'] ?? '-100'),
      paused: el?.dataset['state'] !== 'playing',
      at: Number(el?.dataset['at'] ?? '0'),
    });
    if (notes.length >= 600) clearInterval(timer);
  }, 25);
}

/** What the page has noted of the opening's sound so far. */
const soundNotes = (win: Page): Promise<SoundNote[]> =>
  win.evaluate(() => (globalThis as SoundNotes).openingSoundNotes ?? []);

/** Note the opening's sound in the page every 25 ms from now (for 15 s); what was noted so far, from the function. */
async function noteSound(win: Page): Promise<() => Promise<SoundNote[]>> {
  await win.evaluate(noteSoundHere, false);
  return () => soundNotes(win);
}

/**
 * The notes from `from` ms on, as `t:level@at` (ms, dBFS, s; `-` once the mark has gone, `p` paused) for a failure's
 * message (O105: GA29u's Mac part 6 heard no quieter note after the loudest, once, and said nothing more): whether the
 * page's notes stopped through the fade, or the sound stopped before it.
 */
function notesFrom(notes: SoundNote[], from: number): string {
  return notes
    .filter((n) => n.t >= from - 100)
    .slice(0, 80)
    .map((n) =>
      n.there
        ? `${String(n.t)}:${String(n.level)}@${String(n.at)}${n.paused ? 'p' : ''}`
        : `${String(n.t)}:-`,
    )
    .join(' ');
}

/** It was heard, gently: never louder than the tone at OPENING_SOUND_VOLUME, and really sounding. */
function heardGently(notes: SoundNote[]): { heard: SoundNote[]; loudest: number } {
  const heard = notes.filter((n) => n.there && n.level > -90);
  expect(heard.length, 'the sound was heard').toBeGreaterThan(3);
  const loudest = Math.max(...heard.map((n) => n.level));
  expect(loudest, 'gently: the tone at the opening’s low volume').toBeLessThanOrEqual(GENTLE_DB + 2);
  expect(loudest, 'gently, but heard').toBeGreaterThanOrEqual(GENTLE_DB - 6);
  return { heard, loudest };
}

test('the pack’s sound (a generated tone, any case) plays gently with its photo in the preview and as Drashti starts, in the operator window only, and stops as its second ends; never with the default photo; taken out, none', async () => {
  test.setTimeout(240_000);
  pHostLine('P10'); // P_EVIDENCE_V1 host line (p-evidence.ts): the runner as this test starts.
  // Windowed outputs at each of its starts (P10, 9 Dec 2026, the owner's "Yes, windowed screen"), as P8 and P9 use and
  // every quiet local run already does: the restored output is a 944 × 540 window inside the operator window's area,
  // never on top. A full-display output restored as Drashti starts again covered the operator window before that window
  // had ever been on screen, and a Mac never counts a window covered from its start as shown (Electron's 'show' follows
  // the window's occlusion: it came only as the outputs closed at the quit), while the opening sound's element in it
  // stayed at readyState 0 although Main answered its request: CI's Mac late in a job, where the output was up first
  // (rc1, rc3, rc6 Mac part 2; a-p10open). Every check below, its 10 s poll and its P_EVIDENCE lines are unchanged.
  const toneDir = mkdtempSync(join(tmpdir(), 'drashti-opening-tone-'));
  // Six seconds of a placeholder tone: longer than the opening, so its fading out and stopping show.
  const tone = readFileSync(makeTestTone(join(toneDir, 'tone.wav'), { seconds: 6, hz: 440, rate: 48_000 }));
  let userData = '';
  {
    // A library started once and quit on purpose, the pack loaded and previewed meanwhile.
    const { app, userData: folder } = await launchApp(WINDOWED);
    userData = folder;
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    await chooseMenuItem(app, 'opening');
    const dialog = win.getByTestId('opening-dialog');
    await expect(dialog).toBeVisible();
    // Not a sound (a picture's bytes under a sound's name): refused in plain words, nothing changed.
    const picture = readFileSync(
      await drawPicture(win, join(toneDir, 'not-a-sound.png'), plain('200,100,50')),
    );
    await loadPack(app, win, await packOf(win, { photos: [1], top: { 'sound.mp3': picture } }));
    await expect(dialog.getByTestId('opening-problem')).toHaveText(
      'Drashti cannot play the opening pack’s sound.mp3 as it is: PNG picture. Its sound must be an MP3, an M4A (AAC) or a WAV. Nothing was changed.',
    );
    await expect(dialog.getByTestId('opening-sound')).toContainText('No sound');
    // The tone, its name in capitals.
    await loadPack(app, win, await packOf(win, { photos: [1], top: { 'SOUND.WAV': tone } }));
    await expect(dialog.getByTestId('opening-sound')).toContainText('SOUND.WAV', { timeout: 30_000 });
    await expect(dialog.getByTestId('opening-problem')).toHaveCount(0);
    await expect(dialog.getByTestId('opening-photo')).toHaveText('1.png', { timeout: 30_000 });
    const copies = readdirSync(join(userData, 'Media', 'opening'));
    expect(copies.filter((f) => f.endsWith('.wav'))).toHaveLength(1);
    // The preview: in gently with the photo, out by the end of its second, and stopped there.
    const notes = await noteSound(win);
    await dialog.getByTestId('opening-play').click();
    await expect(dialog.getByTestId('opening-preview')).toHaveAttribute('data-opening-up', 'true');
    await expect(dialog.getByTestId('opening-preview')).toHaveCount(0, { timeout: 15_000 });
    await expect.poll(async () => (await notes()).filter((n) => n.there).length).toBeGreaterThan(0);
    await expect(win.locator('[data-opening-sound]')).toHaveCount(0);
    const noted = await notes();
    const { heard, loudest } = heardGently(noted);
    // Faded in: its first sound well under its loudest; faded out: quieter again after it, before it stops.
    expect(heard[0]?.level ?? 0).toBeLessThanOrEqual(loudest - 3);
    const loudestAt = heard.find((n) => n.level === loudest)?.t ?? 0;
    expect(
      heard.some((n) => n.t > loudestAt && n.level <= loudest - 6),
      `faded out after its loudest (${String(loudest)} dB at ${String(loudestAt)} ms): ${notesFrom(noted, loudestAt)}`,
    ).toBe(true);
    // About a second, never the six of its file.
    expect((heard.at(-1)?.t ?? 0) - (heard[0]?.t ?? 0)).toBeLessThanOrEqual(OPENING_MS + 300);
    expect(Math.max(...noted.filter((n) => n.there).map((n) => n.at))).toBeLessThan(STOPPED);
    // P_EVIDENCE_V1 (P10, macp9): the same windows after the preview's sound played, to set beside the start's below.
    await pWindowsLine('P10', app, 'preview');
    await app.close();
  }
  expect(openingLog(userData).join(' ')).not.toMatch(/SOUND\.WAV|1\.png/u);

  // As Drashti starts: with its photo, in the operator window only.
  const first = await relaunchHeld(userData, { ...ASK, ...WINDOWED, DRASHTI_TEST_SKIP_WARM_UP: '1' });
  // Its sound plays from its first frame, held or not: noted from the page's own start, as the photo is held from it.
  await fromThePagesStart(first.app, noteSoundHere, true);
  const win = await operatorPage(first.app);
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  // The photo is held, so the sound's own end shows: it stops by itself as its second ends.
  await expect(win.locator('[data-opening-sound]')).toHaveCount(1);
  // Played (well into its file), then stopped by itself.
  // P_EVIDENCE_V1 (P10, native-fail8): this test only (p-evidence.ts), what each of these polls read too.
  const p10 = pEvidenceWanted() ? observeP10() : null;
  try {
    await expect
      .poll(
        () =>
          p10
            ? win
                .locator('[data-opening-sound]')
                .evaluate(
                  (el: HTMLElement, wellIn) => ({
                    done: el.dataset['state'] === 'done' && Number(el.dataset['at']) > wellIn,
                    paused: el.dataset['state'] !== 'playing',
                    t: Number(el.dataset['at'] ?? '0'),
                    // alpha.28: no element plays it (Web Audio from its bytes); its mark says what an element's fields said:
                    // decoded (4) or not yet (0), failed (4, as a media error), its file's seconds as buffered, its source.
                    readyState: Number(el.dataset['decoded'] ?? '0') > 0 ? 4 : 0,
                    error: el.dataset['state'] === 'failed' ? 4 : null,
                    ended: el.dataset['state'] === 'done',
                    level: el.dataset['level'] ?? null,
                    count: document.querySelectorAll('[data-opening-sound]').length,
                    // The opening's own player, inside the start cover (OpeningAtStart.tsx): its photo up or not, held or
                    // not. The cover itself carries neither (full native #1).
                    photos: document.querySelector('[data-testid="opening-start"] [data-opening-up="true"]')
                      ? '1'
                      : '0',
                    held:
                      document
                        .querySelector('[data-testid="opening-start"] [data-opening-held]')
                        ?.getAttribute('data-opening-held') ?? null,
                    // rc1's full native #1 read readyState 0 and no error throughout (Mac p2): whether its file was being
                    // fetched (networkState 2), any of it arrived (buffered to, s), and the scheme it was asked from.
                    net: el.dataset['state'] === 'loading' ? 2 : 1,
                    buffered: Number(el.dataset['decoded'] ?? '0'),
                    scheme: el.dataset['from'] ?? null,
                  }),
                  WELL_IN,
                )
                .then((read) => p10.read(read))
            : win
                .locator('[data-opening-sound]')
                .evaluate(
                  (el: HTMLElement, wellIn) =>
                    el.dataset['state'] === 'done' && Number(el.dataset['at']) > wellIn,
                  WELL_IN,
                ),
        { timeout: 10_000 },
      )
      .toBe(true);
  } finally {
    // P_EVIDENCE_V1 (P10, macp9): whether Chromium asked Main for the sound's file, and how Main answered (a count Main
    // keeps in tests only), then whether each window counts as seen as Drashti started; both once the poll has decided.
    if (p10) {
      p10.finish(await pOpeningSoundRead(first.app));
      await pWindowsLine('P10', first.app, 'start');
    }
  }
  heardGently(await soundNotes(win));
  const stopped = await win
    .locator('[data-opening-sound]')
    .evaluate((el: HTMLElement) => ({ at: Number(el.dataset['at']), level: el.dataset['level'] }));
  expect(stopped.at).toBeLessThan(STOPPED);
  expect(stopped.level).toBe('-100');
  // Never the hall's screens or the show's own sound.
  const output = await outputPage(first.app);
  await expect(output.locator('#root')).toBeAttached();
  await expect(output.locator('[data-opening-sound]')).toHaveCount(0);
  // Started again as set up above: the restored output is never on top and never over the whole operator window.
  const restored = await (
    await first.app.browserWindow(output)
  ).evaluate((w: BrowserWindow) => ({
    ...w.getBounds(),
    onTop: w.isAlwaysOnTop(),
  }));
  const controls = await (await first.app.browserWindow(win)).evaluate((w: BrowserWindow) => w.getBounds());
  expect(restored.onTop).toBe(false);
  expect(
    restored.x <= controls.x &&
      restored.y <= controls.y &&
      restored.x + restored.width >= controls.x + controls.width &&
      restored.y + restored.height >= controls.y + controls.height,
    'the restored output covers the whole operator window',
  ).toBe(false);
  expect((await engineState(win)).layers.audio).toBeNull();
  await win.keyboard.press('Escape');
  await expect(opening(win)).toHaveCount(0);
  await expect(win.locator('[data-opening-sound]')).toHaveCount(0);
  expect(openingLog(userData)).toContain('Opening: plays (its photo and sound)');
  // Its photo taken out: Drashti's default photo, and no sound with it.
  await operatorReady(win);
  await choose(win, null);
  await first.app.close();
  const second = await relaunchApp(userData, { ...ASK, ...WINDOWED });
  // Its cover and photo read from its page's own note, from its first moments: a look from here can come after it has
  // gone (CI's Mac, both tries, 12 Dec: noteSound's page.evaluate was held until the opening ended).
  await noteOpeningFromItsStart(second.app);
  const page = await operatorPage(second.app);
  const quiet = await noteSound(page);
  await openingStartNoted(page, 15_000);
  await expect(opening(page)).toHaveCount(0, { timeout: OPENING_START_HOLD_MS + 15_000 });
  await stoodStill(page, /url\("drashti-media:\/\/opening-default\/photo"\)/u);
  expect((await quiet()).filter((n) => n.there)).toEqual([]);
  await expect.poll(() => openingLog(userData)).toContain('Opening: plays (the default photo)');
  // Taken out: no sound, and its copy gone.
  await operatorReady(page);
  await chooseMenuItem(second.app, 'opening');
  const dialog = page.getByTestId('opening-dialog');
  await expect(dialog.getByTestId('opening-sound')).toContainText('SOUND.WAV');
  await dialog.getByTestId('opening-remove-sound').click();
  await expect(dialog.getByTestId('opening-sound')).toContainText('No sound');
  expect(readdirSync(join(userData, 'Media', 'opening')).filter((f) => f.endsWith('.wav'))).toEqual([]);
  await expect.poll(() => openingLog(userData).at(-1)).toBe('Opening: its sound was taken out');
  await second.app.close();
});

/*
 * A show screen restored over the whole operator window as Drashti starts (alpha.28, a-openshown, the owner's "select
 * the recommended"; one display, CI's). On a Mac, a window covered from its start never counts as shown (Electron's
 * 'show' follows its occlusion) and the opening's sound made in it stayed silent (P10: rc1, rc3, rc6), so the opening
 * holds, its photo and sound not made, until the window is on screen. On Windows, a start as any other.
 * In a quiet run on a Mac no screen covers anything (windows/quiet.ts), so the window is not shown at all until the test
 * shows it, and its display is named to Drashti (DRASHTI_TEST_CONTROLS_DISPLAY, which a real screen's run ignores): the
 * same start to it, a show screen on the window's display and the window never yet on screen.
 */
const WAITS = 'Opening: waits for the operator window to be on screen (a screen covers it)';
const ON_SCREEN = 'Opening: the operator window is on screen';

/** When the log first said this (ms since 1970, the line's own UTC time), or NaN. */
function loggedAt(userData: string, text: string): number {
  const line = logLines(userData).find((l) => l.includes(text));
  return line === undefined ? Number.NaN : Date.parse(line.slice(0, line.indexOf(' ')));
}

/** A show screen on the operator window's own display; that display's id. */
async function screenOverTheWindow(win: Page): Promise<string> {
  await setUpScreen(win);
  return String((await testDisplays(win))[0]?.id ?? 'no display');
}

/**
 * Drashti started again with its show screen restored over the whole operator window (`over`: its display). On the Mac the test shows the
 * operator window itself once that screen is up over it (a test switch), so the window is covered from its start: the
 * opening holds, nothing of it made, and never on that screen; then the screen
 * over it is turned off (Uncover the controls) and the window is on screen; in a quiet run, the window itself is shown
 * then, and not before. `before` runs just before the window could first prepare the opening (to start noting what
 * follows). On Windows: never a wait.
 */
async function coveredStart(
  userData: string,
  over: string,
  env: Record<string, string>,
  before: (win: Page) => Promise<void> = () => Promise.resolve(),
): Promise<{ app: ElectronApplication; win: Page }> {
  const mac = process.platform === 'darwin';
  const { app } = await relaunchApp(userData, {
    ...ASK,
    ...env,
    ...(mac ? { DRASHTI_TEST_SHOW_OPERATOR: 'test', DRASHTI_TEST_CONTROLS_DISPLAY: over } : {}),
  });
  const win = await operatorPage(app);
  if (!mac) {
    // Windows counts a covered window as shown, and its sound plays there (P10 passed there): never a wait.
    await before(win);
    await expect(opening(win)).toBeVisible({ timeout: 15_000 });
    expect(openingLog(userData)).not.toContain(WAITS);
    return { app, win };
  }
  const output = await outputPage(app);
  const screen = await app.browserWindow(output);
  await expect
    .poll(
      () =>
        screen.evaluate((w: BrowserWindow, quiet) => w.isVisible() && (quiet || w.isAlwaysOnTop()), QUIET),
      {
        timeout: 30_000,
      },
    )
    .toBe(true);
  const operator = await app.browserWindow(win);
  const show = () =>
    operator.evaluate((w: BrowserWindow) => {
      w.show();
    });
  if (!QUIET) await show();
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => openingLog(userData)).toContain(WAITS);
  const player = win.getByTestId('opening');
  await holdStill(
    async () =>
      (await player.getAttribute('data-opening-held')) === 'true' &&
      (await player.getAttribute('data-opening-up')) === 'false' &&
      (await win.locator('[data-opening-sound]').count()) === 0,
    3000,
    'held, its photo and sound not made, while the screen covers the window',
  );
  // Never on the hall's screen over it.
  await expect(output.locator('#root')).toBeAttached();
  await expect(output.getByTestId('opening')).toHaveCount(0);
  await expect(output.getByTestId('opening-start')).toHaveCount(0);
  await expect(output.locator('[data-opening-sound]')).toHaveCount(0);
  expect(openingLog(userData), 'nobody can see it yet').not.toContain(ON_SCREEN);
  await before(win);
  if (QUIET) await show();
  else await win.evaluate(() => (globalThis as PageGlobals).drashti.screens.uncoverOperator());
  await expect.poll(() => openingLog(userData)).toContain(ON_SCREEN);
  return { app, win };
}

test('on a Mac with one display, a show screen restored over the whole operator window: it holds, nothing made, until the window is on screen, then as any start: one photo, still, its sound heard gently, ended by itself after its second; on Windows at once', async () => {
  test.setTimeout(240_000);
  const toneDir = mkdtempSync(join(tmpdir(), 'drashti-opening-tone-'));
  // Six seconds of a placeholder tone: longer than the opening, so its stopping with its second shows.
  const tone = readFileSync(makeTestTone(join(toneDir, 'tone.wav'), { seconds: 6, hz: 440, rate: 48_000 }));
  // The pack's photo and sound, and a show screen over the whole operator window.
  let over = '';
  const userData = await startedOnce(async (win, app) => {
    over = await screenOverTheWindow(win);
    await chooseMenuItem(app, 'opening');
    const dialog = win.getByTestId('opening-dialog');
    await expect(dialog).toBeVisible();
    await loadPack(app, win, await packOf(win, { photos: [1], top: { 'sound.wav': tone } }));
    await expect(dialog.getByTestId('opening-sound')).toContainText('sound.wav', { timeout: 30_000 });
    await expect(dialog.getByTestId('opening-photo')).toHaveText('1.png', { timeout: 30_000 });
  });
  // The screens draw at once (no warm-up, a test switch), so nothing holds it but the window.
  let notes: () => Promise<SoundNote[]> = () => Promise.resolve([]);
  const { app, win } = await coveredStart(
    userData,
    over,
    { DRASHTI_TEST_SKIP_WARM_UP: '1' },
    async (page) => {
      notes = await noteSound(page);
    },
  );
  // Underneath, the window has started: its controls are there and listening.
  await operatorReady(win);
  // Never on a hall screen, while it is there (on the Mac, checked while it held: Uncover the controls turned that
  // screen off).
  if (process.platform !== 'darwin') {
    const output = await outputPage(app);
    await expect(output.locator('#root')).toBeAttached();
    await expect(output.getByTestId('opening')).toHaveCount(0);
    await expect(output.getByTestId('opening-start')).toHaveCount(0);
    await expect(output.locator('[data-opening-sound]')).toHaveCount(0);
  }
  // Gone by itself once its second is over.
  await expect(opening(win)).toHaveCount(0, { timeout: 10_000 });
  await expect.poll(() => openingLog(userData).join(' | ')).toContain('Opening: ended by itself after');
  const log = openingLog(userData);
  expect(log).toContain('Opening: not played (in a test that does not ask for it)');
  expect(log).toContain('Opening: plays (its photo and sound)');
  // Its second from when it could begin (asked for, or, covered, once the window was on screen), with the time it waited
  // for its photo.
  const after =
    process.platform === 'darwin'
      ? loggedAt(userData, 'Opening: ended by itself after') - loggedAt(userData, ON_SCREEN)
      : Number(/after (\d+) ms/u.exec(log.at(-1) ?? '')?.[1]);
  expect(after).toBeGreaterThanOrEqual(OPENING_MS);
  expect(after).toBeLessThan(5000);
  expect(log.join(' ')).not.toContain('placeholder');
  // Its sound (the pack test's checks, as it ends by itself here): heard gently, well into its file, and stopped with
  // its second, its file not played on.
  const { heard } = heardGently(await notes());
  expect(Math.max(...heard.map((n) => n.at)), 'played well into its file').toBeGreaterThan(WELL_IN);
  expect(Math.max(...heard.map((n) => n.at)), 'stopped as its second ended').toBeLessThan(STOPPED);
  await app.close();
});

// ---- P_EVIDENCE_V1 (native-fail8, 8 Dec 2026): passive evidence for a held P group, never a verdict ----
// On CI, for the asking test only, in a full run or a selection naming it (p-evidence.ts): one line an attempt, of
// values only (no paths, no names), under 2 KB, kept by the bounded reader's P_EVIDENCE_V1 token. It notes what the
// poll reads anyway, with the same check: no Main call, page action, timer or wait; nothing here throws into the test
// or changes its verdict. The exceptions are P10's windows lines (p-evidence.ts pWindowsLine, macp9) and its read of
// the opening sound's requests (pOpeningSoundRead, macp9): capped reads in Main, made only once the preview's checks,
// and the start's poll, have decided.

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

interface OpeningSoundRead {
  done: boolean;
  paused: boolean;
  t: number;
  readyState: number;
  error: number | null;
  ended: boolean;
  level: string | null;
  count: number;
  photos: string | null;
  held: string | null;
  net: number;
  buffered: number;
  scheme: string | null;
}

/**
 * P10 (opening:882, its sound never reading paused past 1 s as Drashti starts): the poll's readings, the last 16,
 * each [ms since the poll began, paused, currentTime, readyState, error code, ended, data-level, how many opening
 * sounds, its photo up (1) or not (0), data-opening-held, networkState,
 * buffered to (s)]; the last read's source scheme; and how many polls read. read() gives back the poll's own check
 * unchanged. finish(sound) adds Main's count of the opening sound's requests (macp9, p-evidence.ts pOpeningSoundRead),
 * with soundAt, ms since the poll began as it was read: a request `now - at` ms before the read came about
 * `soundAt - (now - at)` ms into the poll (negative: before it).
 */
function observeP10(): { read(r: OpeningSoundRead): boolean; finish(sound?: unknown): void } {
  const started = Date.now();
  const reads: (number | string | null)[][] = [];
  let polls = 0;
  let errors = 0;
  let scheme: string | null = null;
  return {
    read(r) {
      try {
        polls++;
        scheme = typeof r.scheme === 'string' ? r.scheme.slice(0, 24) : null;
        if (reads.length === 16) reads.shift();
        reads.push([
          Date.now() - started,
          r.paused ? 1 : 0,
          Math.round(r.t * 1000) / 1000,
          r.readyState,
          r.error,
          r.ended ? 1 : 0,
          typeof r.level === 'string' ? r.level.slice(0, 8) : null,
          r.count,
          r.photos === null ? null : Number(r.photos),
          r.held === null ? null : r.held === 'true' ? 1 : 0,
          r.net,
          Math.round(r.buffered * 1000) / 1000,
        ]);
      } catch {
        errors++;
      }
      return r.done;
    },
    finish(sound) {
      const soundAt = Date.now() - started;
      pEvidenceLine('P10', {
        polls,
        reads,
        scheme,
        errors,
        ...(sound === undefined ? {} : { sound, soundAt }),
      });
    },
  };
}
