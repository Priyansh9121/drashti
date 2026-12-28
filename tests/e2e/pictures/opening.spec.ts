import { DEFAULT_DARK, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ProbeRead } from '../../../src/renderer/src/render/transition/big-moments/motion-probe';
import { redSwings, redWatch, swings } from '../../../src/shared/stream/flash';
import {
  OPENING_DEFAULT_MOTION_URL,
  openingFilmUrl,
  type OpeningFilm,
  OPENING_DEFAULT_PHOTO_URL,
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
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  OWN_APPEARANCE,
  QUIET,
  relaunchApp,
  setUpScreen,
  testDisplays,
} from '../helpers/helpers';
import { logLines } from '../helpers/log-lines';
import { fromThePagesStart, holdOpeningFromItsStart } from './opening-hold';
import { PLACEHOLDER_OPENING_PHOTO, writePlaceholderOpeningPhoto } from './opening-photo';
import { pEvidenceWanted, pHostLine, pOpeningSoundRead, pWindowsLine } from '../helpers/p-evidence';
import { lightOf } from '../helpers/seeing/pixels';
import {
  drawPicture,
  engineState,
  goLive,
  halves,
  makeSlides,
  plain,
} from '../helpers/shows/placeholder-slides';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { makeTestTone } from '../helpers/shows/test-media';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The opening (Session 55; alpha.16, the owner's words of 11 Nov 2026): two seconds as Drashti starts, one photo and
 * no words, over the operator window only, while Drashti finishes starting underneath; the photo comes in smoothly
 * and the whole goes smoothly into the window; the opening pack's own sound, if it has one, plays gently with the
 * mandir's photo and stops as the two seconds end, in the operator window only; never a sound with Drashti's default
 * photo. Any key, click or tap ends it at once and reaches nothing beneath (Space never puts up the next slide); never
 * after an unexpected stop, at a new version's first start, when the window is loaded again, or with a library's first
 * welcome; in Simple Mode too; still with reduced motion or Interface motion Off; never more than three swings of light
 * a second; and File › Opening…, with its preview and Load the opening pack…. With nothing chosen, Drashti's default
 * photo alone (the owner's decision of 5 Nov 2026), the lamp should its file be missing. A test sees it only when it
 * asks (DRASHTI_TEST_OPENING=1). Generated pictures, generated tones and placeholder words only: the mandir's own pack
 * never comes near a test, and nor does Drashti's default photo (every Drashti a test starts shows a placeholder made
 * as the run starts instead: tests/e2e/pictures/opening-photo.ts).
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
/** The whole opening: two seconds until alpha.32, one since. */
const TWO_SECONDS = OPENING_MS;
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

/**
 * The log's line for an opening a key or a click ended, with the figures it had got to (Session 58: none if it ended
 * while it held black; never a length if it was ended, or held, before its end).
 */
const endedBy = (how: 'key' | 'click') =>
  new RegExp(
    `^Opening: ended by a ${how} after \\d+ ms(?:; held \\d+ ms \\((?:all ready|its limit)\\); (?:never moved|first moved \\d+ ms after, at \\d+ ms of its ${String(OPENING_MS)}(?:; ran \\d+ ms)?(?:; longest frame \\d+ ms)?))?$`,
    'u',
  );

/** Its parts that would be words, a name, the light or the sparkles (none now). */
const WORDS_AND_SPARKLES =
  '[data-opening-line], [data-opening-word], [data-opening-sweep], [data-opening-sparkle]';

/**
 * How many of these the opening (or its preview) holds now, asked once of it while it is there: never true of one
 * already gone (a check that waited could pass once it had ended).
 */
const countIn = (player: Locator, selector: string) =>
  player.evaluate((root, within) => root.querySelectorAll(within).length, selector);

/** The opening's going still and its release, noted by the page as they happen (latchOpening). */
type LatchGlobals = typeof globalThis & {
  openingLatch?: {
    /** When it first went still (`data-opening-motion` "still"), ms on the page's clock. */
    stillAt: number | null;
    /** When it let go of its hold (`data-opening-held` "false"), and what it held then. */
    releasedAt: number | null;
    photosAtRelease: number | null;
    wordsAndSparklesAtRelease: number | null;
    /** How many frames the motion probe had looked at as it let go (null without the probe): recordAfterRelease. */
    framesAtRelease: number | null;
  };
};

/**
 * Note in the page, as they happen, when the opening goes still and when it lets go of its hold, with its photos and
 * its words and sparkles as it lets go. Once let go it is gone within its 450 ms hand-off, shorter than Playwright's
 * 500 ms between two looks, so a look from the test can miss it (rehearsal 2's Mac p3, 12 Dec: the screens' test,
 * both tries: held "true" at 29 looks, then gone). Read with `latched`; as opening-timing's window-limit test
 * (c21ccef51). Called before it could let go: the screens' warm-up held, it holds at least their two seconds.
 */
const latchOpening = (win: Page) =>
  win.evaluate((wordsAndSparkles) => {
    const latch: NonNullable<LatchGlobals['openingLatch']> = {
      stillAt: null,
      releasedAt: null,
      photosAtRelease: null,
      wordsAndSparklesAtRelease: null,
      framesAtRelease: null,
    };
    (globalThis as LatchGlobals).openingLatch = latch;
    const sample = (observed?: Element) => {
      const player = observed ?? document.querySelector('[data-testid="opening"]');
      if (!player) return;
      if (latch.stillAt === null && player.getAttribute('data-opening-motion') === 'still')
        latch.stillAt = performance.now();
      if (latch.releasedAt === null && player.getAttribute('data-opening-held') === 'false') {
        latch.releasedAt = performance.now();
        latch.photosAtRelease = player.querySelectorAll('[data-opening-photo]').length;
        latch.wordsAndSparklesAtRelease = player.querySelectorAll(wordsAndSparkles).length;
        const record = window.drashtiMotionProbe?.read(0, Number.MAX_SAFE_INTEGER);
        latch.framesAtRelease = record ? record.frames.length : null;
        observer.disconnect();
      }
    };
    const observer = new MutationObserver((changes) => {
      // A release and removal can commit before this microtask. Read the actual attribute
      // mutation's player, not just the current document; removal alone never counts as release.
      for (const change of changes)
        if (
          change.type === 'attributes' &&
          change.target instanceof Element &&
          change.target.matches('[data-testid="opening"]') &&
          ((change.attributeName === 'data-opening-held' && change.oldValue === 'true') ||
            change.attributeName === 'data-opening-motion')
        )
          sample(change.target);
      sample();
    });
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['data-opening-held', 'data-opening-motion'],
    });
    sample();
  }, WORDS_AND_SPARKLES);

/** What the operator page noted of the opening from its first moments (noteOpeningFromItsStart). */
type StartNoteGlobals = typeof globalThis & {
  openingStartNote?: {
    /** When its cover was first there and visible (as toBeVisible reads it), ms since 1970. */
    coverAt: number | null;
    /** The sources its photo 0 had. */
    photoSources: string[];
  };
};

/**
 * In the operator page from its first moments (noteOpeningFromItsStart puts it there): its cover visible and its photo
 * 0's source as they come, noted until the cover has come and gone.
 */
function noteOpeningStart(): void {
  const g = globalThis as StartNoteGlobals;
  if (g.openingStartNote) return;
  const note: NonNullable<StartNoteGlobals['openingStartNote']> = { coverAt: null, photoSources: [] };
  g.openingStartNote = note;
  const until = Date.now() + 120_000;
  const look = () => {
    const cover = document.querySelector('[data-testid="opening-start"]');
    if (cover && note.coverAt === null) {
      const box = cover.getBoundingClientRect();
      if (box.width > 0 && box.height > 0 && getComputedStyle(cover).visibility !== 'hidden')
        note.coverAt = Date.now();
    }
    for (const photo of document.querySelectorAll('[data-testid="opening"] img[data-opening-photo="0"]')) {
      const source = photo.getAttribute('src');
      if (source !== null && !note.photoSources.includes(source)) note.photoSources.push(source);
    }
    if ((note.coverAt !== null && !cover) || Date.now() > until) observer.disconnect();
  };
  const observer = new MutationObserver(look);
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['src', 'class', 'style'],
  });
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

/** The sources the page noted for its photo 0 (noteOpeningFromItsStart). */
const photoSourcesNoted = (win: Page) =>
  win.evaluate(() => (globalThis as StartNoteGlobals).openingStartNote?.photoSources ?? []);

/** The opening as it plays, read by the page itself as its parts have started: its whole two seconds are to come. */
interface AsItPlays {
  motion: string | null;
  photos: string | null;
  /** Its photo 0's source. */
  source: string | null;
  /** The most words, lights passing and sparkles there have been in it at once, to its end. */
  words: number;
  /** When its last part ends (ms from its start). */
  ends: number;
}
type PlaysGlobals = typeof globalThis & { openingAsItPlays?: AsItPlays | null };

/** In the operator page from its first moments: what a look at the opening as it plays would read, noted once. */
function noteOpeningAsItPlays(words: string): void {
  const g = globalThis as PlaysGlobals;
  if (g.openingAsItPlays !== undefined) return;
  g.openingAsItPlays = null;
  const until = Date.now() + 120_000;
  const look = () => {
    const player = document.querySelector('[data-testid="opening-start"] [data-testid="opening"]');
    const parts = player?.getAnimations({ subtree: true }) ?? [];
    const noted = g.openingAsItPlays;
    const inIt = player?.querySelectorAll(words).length ?? 0;
    if (noted) noted.words = Math.max(noted.words, inIt);
    else if (player && parts.length > 0)
      g.openingAsItPlays = {
        motion: player.getAttribute('data-opening-motion'),
        photos: player.getAttribute('data-photos'),
        source: player.querySelector('img[data-opening-photo="0"]')?.getAttribute('src') ?? null,
        words: inIt,
        ends: Math.max(0, ...parts.map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0))),
      };
    if ((player || !noted) && Date.now() < until) requestAnimationFrame(look);
  };
  look();
}

/** What the page noted of it as it played (noteOpeningAsItPlays): as long as a look would wait. */
async function openingAsItPlayed(win: Page): Promise<AsItPlays> {
  const noted = () => win.evaluate(() => (globalThis as PlaysGlobals).openingAsItPlays ?? null);
  await expect.poll(noted, { message: 'the opening, playing', timeout: 15_000 }).not.toBeNull();
  const played = await noted();
  if (!played) throw new Error('The page noted nothing of the opening.');
  return played;
}

/**
 * Wait, as long as a look at the attribute would have, until the page has noted this moment (latchOpening), and give
 * what it noted.
 */
async function latched(win: Page, moment: 'stillAt' | 'releasedAt', message: string, timeout?: number) {
  await expect
    .poll(() => win.evaluate((m) => (globalThis as LatchGlobals).openingLatch?.[m] ?? null, moment), {
      message,
      ...(timeout === undefined ? {} : { timeout }),
    })
    .not.toBeNull();
  const latch = await win.evaluate(() => (globalThis as LatchGlobals).openingLatch);
  if (!latch) throw new Error('The page noted nothing of the opening.');
  return latch;
}

/**
 * The motion probe's record from its start, read once the probe has looked at a frame drawn after the opening let go
 * (latchOpening counted its frames as it let go). The latch comes in the release's own task, before the next frame,
 * and the probe notes a state only at a frame it looks at: read at once, on a computer whose frames came far apart
 * (12 by the screens' limit), the record had no frame showing the release yet (GA28b's Windows Black p2, 12 Dec, job
 * 150778389381: "its hand-off waited until then", -1). That frame is the hand-off's first: it lets go in that frame
 * and goes into the window from there (OpeningPlayer.tsx), so the opening is still there to be seen in it.
 */
async function recordAfterRelease(
  win: Page,
  release: NonNullable<LatchGlobals['openingLatch']>,
): Promise<ProbeRead> {
  const framesAtRelease = release.framesAtRelease;
  if (framesAtRelease === null) throw new Error('The motion probe kept no record.');
  await expect
    .poll(
      () =>
        win.evaluate(() => window.drashtiMotionProbe?.read(0, Number.MAX_SAFE_INTEGER).frames.length ?? 0),
      { message: 'the motion probe looked at a frame drawn after the opening let go' },
    )
    .toBeGreaterThan(framesAtRelease);
  const record: ProbeRead | undefined = await win.evaluate(() =>
    window.drashtiMotionProbe?.read(0, Number.MAX_SAFE_INTEGER),
  );
  if (!record) throw new Error('The motion probe kept no record.');
  return record;
}

/**
 * Hold the opening where it is (every part paused as soon as they have started), so a test can act while it plays:
 * the two seconds are over sooner than a slow computer readies the window under it. Held, a part cannot be played
 * on: a hold that comes after the opening has stopped itself at its hand-off (held there while the window underneath
 * starts) was played on with every part as it let go (OpeningPlayer.tsx: once the window is ready, or at its limit),
 * and the opening went (GA28e's Mac p3, 13 Dec, :659 both tries: gone between :674 and :675). A hold before its
 * hand-off was never played on.
 */
async function holdOpening(win: Page): Promise<void> {
  const player = win.getByTestId('opening');
  await expect
    .poll(
      () =>
        player.evaluate((root) => {
          const all = root.getAnimations({ subtree: true });
          for (const a of all) {
            a.pause();
            a.play = () => undefined;
          }
          return all.length;
        }),
      { intervals: [50], timeout: 15_000 },
    )
    .toBeGreaterThan(0);
}

/**
 * Drashti started again with its opening held from its first frame, for a test that holds it and never judges its own
 * timing or end: with a hall screen it no longer waits for LIVE's warm-up (alpha.31), so a busy computer's first look can
 * come after it has gone.
 */
async function relaunchHeld(...start: Parameters<typeof relaunchApp>): ReturnType<typeof relaunchApp> {
  const started = await relaunchApp(...start);
  await holdOpeningFromItsStart(started.app);
  return started;
}

/** What the lamp-light's glow animates (alpha.28: its bloom and wash, transform and opacity; still, opacity only). */
const glowMoves = (player: Locator) =>
  player.locator('[data-opening-glow]').evaluate((glow) =>
    [
      ...new Set(
        glow
          .getAnimations()
          .flatMap((a) => (a.effect as KeyframeEffect).getKeyframes())
          .flatMap((k) => Object.keys(k))
          .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)),
      ),
    ].sort(),
  );

/** The glow's sizes along its track: from its ember at the centre, bloomed, receded, washing out past the edges. */
const glowScales = (player: Locator) =>
  player.locator('[data-opening-glow]').evaluate((glow) =>
    glow
      .getAnimations()
      .flatMap((a) => (a.effect as KeyframeEffect).getKeyframes())
      .map((k) => k['transform'])
      .filter((value): value is string => typeof value === 'string'),
  );
const GLOW_SCALES = ['scale(0.4)', 'scale(2.6)', 'scale(3)', 'scale(3.6)', 'scale(4.2)', 'scale(5)'];

/** When each part of the opening ends (ms from its start). */
const endTimes = (win: Page) =>
  win
    .getByTestId('opening')
    .evaluate((root) =>
      root.getAnimations({ subtree: true }).map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0)),
    );

test('plays as Drashti starts, over the operator window only, once the hall’s screens have drawn, Drashti starting underneath; one photo, no words; it ends by itself after two seconds', async () => {
  test.setTimeout(120_000);
  const userData = await startedOnce(async (win) => {
    const [photo = ''] = await pictures(win, [['235,235,215', '40,60,110']]);
    await choose(win, photo);
    await setUpScreen(win);
  }, WINDOWED);
  // The screens draw at once (no warm-up, a test switch), so it moves as soon as they have.
  const { app } = await relaunchApp(userData, { ...ASK, ...WINDOWED, DRASHTI_TEST_SKIP_WARM_UP: '1' });
  // Never held, since its own end is judged here: read by its page as it plays, as it can be over before a first look.
  await noteOpeningFromItsStart(app);
  await fromThePagesStart(app, noteOpeningAsItPlays, WORDS_AND_SPARKLES);
  const win = await operatorPage(app);
  await openingStartNoted(win, 15_000);
  const played = await openingAsItPlayed(win);
  expect(played.motion).toBe('full');
  expect(played.photos).toBe('1');
  expect(played.source).toMatch(/^drashti-media:\/\/(opening|media)\//u);
  // Two seconds, every part: the whole has gone into the window by then.
  expect(played.ends).toBe(TWO_SECONDS);
  // Underneath, the window has started: its controls are there and listening.
  await operatorReady(win);
  // Never on a hall screen.
  const output = await outputPage(app);
  await expect(output.locator('#root')).toBeAttached();
  await expect(output.getByTestId('opening')).toHaveCount(0);
  await expect(output.getByTestId('opening-start')).toHaveCount(0);
  // Gone by itself once its two seconds are.
  await expect(opening(win)).toHaveCount(0, { timeout: 10_000 });
  // No words, no light passing, no sparkles, from its start to its end.
  expect((await openingAsItPlayed(win)).words).toBe(0);
  await expect.poll(() => openingLog(userData).join(' | ')).toContain('Opening: ended by itself after');
  const log = openingLog(userData);
  // The first start (a test not asking) said why it did not play; this one, that it did.
  expect(log).toContain('Opening: not played (in a test that does not ask for it)');
  expect(log).toContain('Opening: plays (its photo)');
  // Two seconds from when it was asked for, and the time it waited for its photo: never the five it was.
  const after = Number(/after (\d+) ms/u.exec(log.at(-1) ?? '')?.[1]);
  expect(after).toBeGreaterThanOrEqual(TWO_SECONDS);
  expect(after).toBeLessThan(5000);
  expect(log.join(' ')).not.toContain('placeholder');
  await app.close();
});

test('with nothing chosen, the default photo: the photo alone, coming in and slowly zooming for two seconds, no words, name, lamp, light or sparkles; File › Opening… previews it', async () => {
  test.setTimeout(120_000);
  const userData = await startedOnce();
  const { app } = await relaunchHeld(userData, ASK);
  const win = await operatorPage(app);
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  const player = win.getByTestId('opening');
  await expect(player).toHaveAttribute('data-opening-motion', 'full');
  await expect(player).toHaveAttribute('data-photos', '1');
  const photo = player.locator('img[data-opening-photo="0"]');
  await expect(photo).toHaveAttribute('src', OPENING_DEFAULT_PHOTO_URL);
  await holdOpening(win);
  // The tests' own placeholder, never Drashti's photo.
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]))
    .toEqual([PLACEHOLDER_OPENING_PHOTO.width, PLACEHOLDER_OPENING_PHOTO.height]);
  expect(await countIn(player, `[data-opening-lamp], ${WORDS_AND_SPARKLES}`)).toBe(0);
  // The lamp-light reveal (alpha.28, the owner's pick of 11 Dec 2026): the glow blooms and washes out (its one track)
  // over the photo, up at once (the owner, 11 Dec ~23:54: "coulnt see the photo") and slowly zooming (its zoom), and
  // the whole goes at its end: nothing else.
  expect(await player.evaluate((root) => root.getAnimations({ subtree: true }).length)).toBe(3);
  expect(await photo.evaluate((img) => getComputedStyle(img).opacity)).toBe('1');
  expect(await glowMoves(player)).toEqual(['opacity', 'transform']);
  expect(await glowScales(player)).toEqual(GLOW_SCALES);
  const moves = await photo.evaluate((img) =>
    img
      .getAnimations()
      .flatMap((a) => (a.effect as KeyframeEffect).getKeyframes())
      .flatMap((k) => Object.keys(k))
      .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)),
  );
  expect([...new Set(moves)].sort()).toEqual(['transform']);
  // Its zoom starts on the whole photo the window painted first (the owner, 11 Dec ~23:54), comes 1.05 closer under the
  // reveal's bloom (1.08 before it), and settles at 1, so it ends on the whole photo (the owner, 5 Nov 2026), in two
  // seconds.
  const scales = await photo.evaluate((img) =>
    img
      .getAnimations()
      .flatMap((a) => (a.effect as KeyframeEffect).getKeyframes())
      .map((k) => k['transform'])
      .filter((value): value is string => typeof value === 'string'),
  );
  expect(scales).toEqual(['scale(1)', 'scale(1.05)', 'scale(1)']);
  expect(Math.max(...(await endTimes(win)))).toBe(TWO_SECONDS);
  // No sound with the default photo.
  await expect(win.locator('[data-opening-sound]')).toHaveCount(0);
  await win.keyboard.press('Escape');
  await expect(opening(win)).toHaveCount(0);
  await expect
    .poll(() => openingLog(userData))
    .toContain('Opening: plays (the lamp-light reveal over the default photo)');
  // File › Opening… with nothing chosen: its preview is the default photo, and it plays it alone.
  await operatorReady(win);
  await chooseMenuItem(app, 'opening');
  const dialog = win.getByTestId('opening-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(`img[src="${OPENING_DEFAULT_PHOTO_URL}"]`)).toBeVisible();
  await dialog.getByTestId('opening-play').click();
  const preview = dialog.getByTestId('opening-preview');
  await expect(preview).toHaveAttribute('data-photos', '1');
  await expect(preview.locator('img[data-opening-photo]')).toHaveAttribute('src', OPENING_DEFAULT_PHOTO_URL);
  expect(await countIn(preview, `[data-opening-lamp], ${WORDS_AND_SPARKLES}`)).toBe(0);
  await app.close();
});

test('with Interface motion Off, the default photo is still: it comes in and goes with a plain fade, nothing moving', async () => {
  test.setTimeout(120_000);
  const userData = await startedOnce(async (win) => {
    const off = await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off'));
    expect(off.ok).toBe(true);
  });
  const { app } = await relaunchHeld(userData, ASK);
  const win = await operatorPage(app);
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  const player = win.getByTestId('opening');
  await expect(player).toHaveAttribute('data-opening-motion', 'still');
  await expect(player).toHaveAttribute('data-photos', '1');
  const photo = player.locator('img[data-opening-photo="0"]');
  await expect(photo).toHaveAttribute('src', OPENING_DEFAULT_PHOTO_URL);
  await holdOpening(win);
  expect(await countIn(player, `[data-opening-lamp], ${WORDS_AND_SPARKLES}`)).toBe(0);
  // The photo up at once under the glow (the owner, 11 Dec ~23:54), and the whole's plain fade out: opacity only, the
  // photo never moving.
  const changed = await player.evaluate((root) =>
    root
      .getAnimations({ subtree: true })
      .flatMap((a) => (a.effect as KeyframeEffect).getKeyframes())
      .flatMap((k) => Object.keys(k))
      .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)),
  );
  expect([...new Set(changed)]).toEqual(['opacity']);
  expect(await photo.evaluate((img) => img.getAnimations().length)).toBe(0);
  expect(await photo.evaluate((img) => getComputedStyle(img).opacity)).toBe('1');
  expect(await player.evaluate((root) => root.getAnimations().length)).toBe(1);
  // The lamp-light there whole, crossfaded to the photo: no bloom (alpha.28).
  expect(await glowMoves(player)).toEqual(['opacity']);
  expect(Math.max(...(await endTimes(win)))).toBe(TWO_SECONDS);
  await win.keyboard.press('Space');
  await expect(opening(win)).toHaveCount(0);
  await app.close();
});

/**
 * A test's own default photo with a push-in clip beside it (alpha.28): the placeholder photo, and a short clip of its
 * size made by the bundled FFmpeg (or bytes no player can read, `broken`). Never Drashti's own photo or clip.
 */
function photoWithClip(broken = false): string {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-opening-motion-'));
  const photo = writePlaceholderOpeningPhoto(join(dir, 'placeholder.png'));
  const clip = join(dir, 'default-motion.webm');
  if (broken) writeFileSync(clip, 'not a video at all');
  else {
    const ffmpeg = testFfmpeg();
    if (!ffmpeg) throw new Error('The test clip needs the bundled FFmpeg (node scripts/fetch-ffmpeg.mjs).');
    const { width, height } = PLACEHOLDER_OPENING_PHOTO;
    execFileSync(ffmpeg, [
      ...[
        '-v',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        `testsrc2=size=${String(width)}x${String(height)}:rate=30:duration=2`,
      ],
      ...['-c:v', 'libvpx-vp9', '-b:v', '200k', '-an', clip],
    ]);
  }
  return photo;
}

/** The opening's way (data-opening-path) once it plays: the push-in, today's zoom, still or the lamp. */
const pathOf = (win: Page) => win.getByTestId('opening').getAttribute('data-opening-path');

test('the default photo with its push-in clip (alpha.28): the clip plays in the photo’s place for the two seconds, fading in and out as before, nothing else moving', async () => {
  test.setTimeout(120_000);
  const photo = photoWithClip();
  const userData = await startedOnce();
  const { app } = await relaunchHeld(userData, { ...ASK, DRASHTI_TEST_OPENING_PHOTO: photo });
  const win = await operatorPage(app);
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  const player = win.getByTestId('opening');
  const clip = player.locator('video[data-opening-clip]');
  await expect(clip).toHaveAttribute('src', OPENING_DEFAULT_MOTION_URL);
  await holdOpening(win);
  await expect.poll(() => pathOf(win)).toBe('motion');
  expect(await clip.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true);
  // It plays: its own frames move it, so the photo's zoom is gone; it is up at once under the lamp-light's bloom
  // (alpha.28; the owner, 11 Dec ~23:54), and beside that glow only the whole's fade is animated.
  await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
  expect(await glowMoves(player)).toEqual(['opacity', 'transform']);
  const changed = await player.evaluate((root) =>
    root
      .getAnimations({ subtree: true })
      .filter((a) => !(a.effect as KeyframeEffect).target?.hasAttribute('data-opening-glow'))
      .flatMap((a) => (a.effect as KeyframeEffect).getKeyframes())
      .flatMap((k) => Object.keys(k))
      .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)),
  );
  expect([...new Set(changed)]).toEqual(['opacity']);
  expect(await clip.evaluate((v) => v.getAnimations().length)).toBe(0);
  expect(await clip.evaluate((v) => getComputedStyle(v).opacity)).toBe('1');
  expect(await player.evaluate((root) => root.getAnimations().length)).toBe(1);
  expect(await player.locator('img[data-opening-photo]').evaluate((img) => img.getAnimations().length)).toBe(
    0,
  );
  expect(Math.max(...(await endTimes(win)))).toBe(TWO_SECONDS);
  expect(await countIn(player, `[data-opening-lamp], ${WORDS_AND_SPARKLES}`)).toBe(0);
  await win.keyboard.press('Escape');
  await expect(opening(win)).toHaveCount(0);
  await expect
    .poll(() => openingLog(userData))
    .toContain('Opening: plays (the lamp-light reveal over the default photo and its push-in)');
  await app.close();
});

test('the push-in clip with Interface motion Off: today’s still photo, and the clip is never asked for', async () => {
  test.setTimeout(120_000);
  const photo = photoWithClip();
  const userData = await startedOnce(async (win) => {
    const off = await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off'));
    expect(off.ok).toBe(true);
  });
  const { app } = await relaunchHeld(userData, { ...ASK, DRASHTI_TEST_OPENING_PHOTO: photo });
  const win = await operatorPage(app);
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  const player = win.getByTestId('opening');
  // Held first, as the test below: on a busy computer it was over before the checks that came before this were done.
  await holdOpening(win);
  await expect(player).toHaveAttribute('data-opening-motion', 'still');
  expect(await pathOf(win)).toBe('still');
  await expect(player.locator('video')).toHaveCount(0);
  // Today's still photo, up at once (the owner, 11 Dec ~23:54): no fade of its own.
  const stillPhoto = player.locator('img[data-opening-photo="0"]');
  expect(await stillPhoto.evaluate((img) => img.getAnimations().length)).toBe(0);
  expect(await stillPhoto.evaluate((img) => getComputedStyle(img).opacity)).toBe('1');
  await win.keyboard.press('Space');
  await expect(opening(win)).toHaveCount(0);
  await app.close();
});

test('a push-in clip that cannot be read: today’s still photo takes over, up at once', async () => {
  test.setTimeout(120_000);
  const photo = photoWithClip(true);
  const userData = await startedOnce();
  const { app } = await relaunchHeld(userData, { ...ASK, DRASHTI_TEST_OPENING_PHOTO: photo });
  const win = await operatorPage(app);
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  const player = win.getByTestId('opening');
  await holdOpening(win);
  expect(await pathOf(win)).toBe('still');
  await expect(player.locator('video')).toHaveCount(0);
  const photoEl = player.locator('img[data-opening-photo="0"]');
  await expect(photoEl).toHaveAttribute('src', OPENING_DEFAULT_PHOTO_URL);
  const moves = await photoEl.evaluate((img) =>
    img
      .getAnimations()
      .flatMap((a) => (a.effect as KeyframeEffect).getKeyframes())
      .flatMap((k) => Object.keys(k))
      .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)),
  );
  // Up at once (the owner, 11 Dec ~23:54), the photo has no animation of its own; the whole still fades at its end.
  expect([...new Set(moves)]).toEqual([]);
  expect(await photoEl.evaluate((img) => getComputedStyle(img).opacity)).toBe('1');
  expect(Math.max(...(await endTimes(win)))).toBe(TWO_SECONDS);
  await win.keyboard.press('Escape');
  await expect(opening(win)).toHaveCount(0);
  await app.close();
});

/** A film chosen in File › Opening… (alpha.32). */
const chooseFilm =
  (film: OpeningFilm) =>
  async (win: Page): Promise<void> => {
    const chosen = await win.evaluate(
      (one) => (globalThis as PageGlobals).drashti.opening.setChoice({ film: one }),
      film,
    );
    expect(chosen).toMatchObject({ ok: true, view: { film } });
  };

test('the mandir’s doors (alpha.32): the film fills the window out of its own dark, and the light its doors let out goes over the whole into the window; a key ends it', async () => {
  test.setTimeout(120_000);
  const userData = await startedOnce(chooseFilm('doors'));
  const { app } = await relaunchHeld(userData, ASK);
  const win = await operatorPage(app);
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  const player = win.getByTestId('opening');
  await holdOpening(win);
  await expect.poll(() => pathOf(win)).toBe('motion');
  const film = player.locator('video[data-opening-clip]');
  await expect(film).toHaveAttribute('src', openingFilmUrl('doors', 'film'));
  expect(await film.evaluate((v: HTMLVideoElement) => [v.muted, getComputedStyle(v).objectFit])).toEqual([
    true,
    'cover',
  ]);
  await expect.poll(() => film.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
  // Its own dark; the light its doors let out comes only as it goes into the window, and only that and the whole move.
  expect(await player.evaluate((root) => getComputedStyle(root).backgroundColor)).toBe('rgb(2, 2, 4)');
  expect(await countIn(player, `[data-opening-lamp], ${WORDS_AND_SPARKLES}`)).toBe(0);
  expect(await glowMoves(player)).toEqual(['opacity', 'transform']);
  const times = await player.evaluate((root) =>
    root.getAnimations({ subtree: true }).map((a) => {
      const effect = a.effect as KeyframeEffect;
      const { delay, endTime } = effect.getComputedTiming();
      return { whole: effect.target === root, delay, endTime };
    }),
  );
  expect(times).toHaveLength(2);
  expect(times).toContainEqual({ whole: true, delay: 3900, endTime: 4500 });
  expect(times).toContainEqual({ whole: false, delay: 3400, endTime: 4500 });
  await win.keyboard.press('Escape');
  await expect(opening(win)).toHaveCount(0);
  await expect.poll(() => openingLog(userData)).toContain('Opening: plays (its film, doors)');
  await app.close();
});

for (const [one, name] of [
  ['hole', 'black hole'],
  ['two', 'two worlds'],
  ['space', 'space flight'],
] as const)
  test(`the ${name} (alpha.32): its film plays out of its own dark and goes into the window as it is, with no light laid over it`, async () => {
    test.setTimeout(120_000);
    const userData = await startedOnce(chooseFilm(one));
    const { app } = await relaunchHeld(userData, ASK);
    const win = await operatorPage(app);
    await expect(opening(win)).toBeVisible({ timeout: 15_000 });
    const player = win.getByTestId('opening');
    await holdOpening(win);
    await expect.poll(() => pathOf(win)).toBe('motion');
    const film = player.locator('video[data-opening-clip]');
    await expect(film).toHaveAttribute('src', openingFilmUrl(one, 'film'));
    await expect.poll(() => film.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
    expect(await film.evaluate((v: HTMLVideoElement) => v.duration)).toBeCloseTo(4.5, 1);
    // Only the whole moves, as it goes into the window.
    expect(
      await player.evaluate((root) =>
        root.getAnimations({ subtree: true }).map((a) => (a.effect as KeyframeEffect).target === root),
      ),
    ).toEqual([true]);
    await win.keyboard.press('Escape');
    await expect(opening(win)).toHaveCount(0);
    await expect.poll(() => openingLog(userData)).toContain(`Opening: plays (its film, ${one})`);
    await app.close();
  });

test('the mandir’s doors with Interface motion Off: one picture of them, lit, and the film is never asked for', async () => {
  test.setTimeout(120_000);
  const userData = await startedOnce(async (win) => {
    await chooseFilm('doors')(win);
    const off = await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off'));
    expect(off.ok).toBe(true);
  });
  const { app } = await relaunchHeld(userData, ASK);
  const win = await operatorPage(app);
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  const player = win.getByTestId('opening');
  await holdOpening(win);
  expect(await pathOf(win)).toBe('still');
  await expect(player.locator('video')).toHaveCount(0);
  await expect(player.locator('img[data-opening-photo]')).toHaveAttribute(
    'src',
    openingFilmUrl('doors', 'lit'),
  );
  const moves = await player.evaluate((root) =>
    root
      .getAnimations({ subtree: true })
      .flatMap((a) => (a.effect as KeyframeEffect).getKeyframes())
      .flatMap((k) => ['transform'].filter((name) => name in k)),
  );
  expect(moves).toEqual([]);
  await win.keyboard.press('Escape');
  await expect(opening(win)).toHaveCount(0);
  await app.close();
});

test('File › Opening… plays the mandir’s doors or another film instead of the photo, and goes back to it', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  await chooseMenuItem(app, 'opening');
  const dialog = win.getByTestId('opening-dialog');
  const doors = dialog.getByTestId('opening-film-doors');
  const photo = dialog.getByTestId('opening-plays-photo');
  await expect(photo).toHaveAttribute('aria-pressed', 'true');
  await doors.click();
  await expect(doors).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator(`img[src="${openingFilmUrl('doors', 'lit')}"]`)).toBeVisible();
  for (const other of ['hole', 'two', 'space'] as const) {
    await dialog.getByTestId(`opening-film-${other}`).click();
    await expect(doors).toHaveAttribute('aria-pressed', 'false');
    await expect(dialog.locator(`img[src="${openingFilmUrl(other, 'lit')}"]`)).toBeVisible();
  }
  await doors.click();
  // Its photo and sound are kept, and are not spoken of while they do not play.
  for (const id of ['opening-photo', 'opening-sound']) await expect(dialog.getByTestId(id)).toHaveCount(0);
  await expectNoSeriousA11yIssues(win, 'File › Opening… with the doors chosen');
  const kept = () => win.evaluate(() => (globalThis as PageGlobals).drashti.opening.view());
  expect(await kept()).toMatchObject({ film: 'doors', photo: null });
  await photo.click();
  await expect(photo).toHaveAttribute('aria-pressed', 'true');
  expect(await kept()).not.toHaveProperty('film');
  await expect(dialog.getByTestId('opening-photo')).toBeVisible();
  // What stands behind the sign-in card is a choice of its own, kept where that page can read it before the library opens.
  const behind = (which: 'earth' | 'doors') => dialog.getByTestId(`sign-in-ground-${which}`);
  await expect(behind('earth')).toHaveAttribute('aria-pressed', 'true');
  await behind('doors').click();
  await expect(behind('doors')).toHaveAttribute('aria-pressed', 'true');
  expect(await kept()).toMatchObject({ ground: 'doors', photo: null });
  expect(JSON.parse(readFileSync(join(userData, 'drashti-sign-in.json'), 'utf8'))).toEqual({
    ground: 'doors',
  });
  await app.close();
});

test('the default photo’s file missing: the lamp lights alone, with no words, and the log says why', async () => {
  test.setTimeout(120_000);
  const userData = await startedOnce();
  const { app } = await relaunchHeld(userData, {
    ...ASK,
    DRASHTI_TEST_OPENING_PHOTO: join(userData, 'no-such-photo.png'),
  });
  const win = await operatorPage(app);
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  const player = win.getByTestId('opening');
  await holdOpening(win);
  await expect(player).toHaveAttribute('data-photos', '0');
  await expect(player.locator('[data-opening-lamp]')).toHaveCount(1);
  // Drashti's Blender lamp, dark only (alpha.28, ui29 P13), once loaded: the drawn lamp first.
  await expect(player.locator('[data-opening-lamp] [data-art="emblem-opening"] img')).toBeVisible();
  expect(await countIn(player, WORDS_AND_SPARKLES)).toBe(0);
  expect(await player.evaluate((root) => root.textContent)).toBe('');
  await expect
    .poll(() => openingLog(userData))
    .toContain('Opening: plays (the lamp; the default photo’s file is missing)');
  await win.keyboard.press('Escape');
  await expect(opening(win)).toHaveCount(0);
  await app.close();
});

test('the opening latch retains a real release committed before removal and never invents one from removal alone', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(opening(win)).toHaveCount(0);
    const putHeldPlayer = () =>
      win.evaluate(() => {
        const player = document.createElement('div');
        player.dataset['testid'] = 'opening';
        player.dataset['openingHeld'] = 'true';
        player.dataset['openingMotion'] = 'still';
        const photo = document.createElement('span');
        photo.dataset['openingPhoto'] = '0';
        player.append(photo);
        document.body.append(player);
      });
    await putHeldPlayer();
    await latchOpening(win);
    await win.evaluate(() => {
      const player = document.querySelector<HTMLElement>('[data-testid="opening"]');
      if (!player) throw new Error('Missing held player');
      player.dataset['openingHeld'] = 'false';
      player.remove();
    });
    const released = await latched(win, 'releasedAt', 'the explicit release survives removal');
    expect(released.photosAtRelease).toBe(1);
    expect(released.wordsAndSparklesAtRelease).toBe(0);
    await putHeldPlayer();
    await latchOpening(win);
    const removedWithoutRelease = await win.evaluate(async () => {
      document.querySelector('[data-testid="opening"]')?.remove();
      await Promise.resolve();
      await Promise.resolve();
      return (globalThis as LatchGlobals).openingLatch?.releasedAt;
    });
    expect(removedWithoutRelease, 'removing a held player is not a release').toBeNull();
  } finally {
    await app.close();
  }
});

test('while the hall’s screens are still getting ready its photo is up at once, and its hand-off waits for them, at most two seconds, then it plays still', async () => {
  test.setTimeout(120_000);
  const userData = await startedOnce(async (win) => {
    const [photo = ''] = await pictures(win, [['235,235,215', '40,60,110']]);
    await choose(win, photo);
    await setUpScreen(win);
  }, WINDOWED);
  // The screens' warm-up kept drawn (a test switch): they never draw their first frame here. The motion probe keeps
  // every frame of the operator window from its start (render/transition/big-moments/motion-probe.ts), so what this test reads is the frame
  // each thing happened at, however late it looks: on CI's Mac the page can be too busy starting to answer a look
  // before the screens' 2 s limit (Session 58: one look came 4.7 s after the opening, its photo there by then).
  const { app } = await relaunchApp(userData, {
    ...ASK,
    ...WINDOWED,
    DRASHTI_TEST_HOLD_WARM_UP: '1',
    DRASHTI_TEST_MOTION_PROBE: '1',
  });
  const win = await operatorPage(app);
  await latchOpening(win);
  await expect(opening(win)).toBeVisible({ timeout: 15_000 });
  // Still, then let go, each read from the page's own note (latchOpening): once let go it is gone within its 450 ms
  // hand-off, before a look could come (rehearsal 2's Mac p3, 12 Dec). Its photo and no words, as it let go.
  await latched(win, 'stillAt', 'it went still', 10_000);
  const release = await latched(win, 'releasedAt', 'the opening let go of its hold');
  expect(release.photosAtRelease, 'its photo as it let go').toBe(1);
  expect(release.wordsAndSparklesAtRelease, 'no words or sparkles as it let go').toBe(0);
  // Frame by frame from its start: its photo there from its first frame while the screens warmed (it waited for them
  // before, OP-2: the owner, 11 Dec ~23:54, "coulnt see the photo"), still from the frame their limit came; and its
  // hand-off waited until then. Read once the probe has looked at a frame drawn after it let go (recordAfterRelease).
  const record = await recordAfterRelease(win, release);
  const photoStates = record.states['opening-photo'] ?? [];
  const wentStill = photoStates.indexOf('1,still');
  expect(photoStates[0], 'it came with its photo, moving').toBe('1,full');
  expect(wentStill, 'it went still, its photo kept, at the screens’ limit').toBeGreaterThan(0);
  expect(
    photoStates.slice(0, wentStill).every((s) => s === '1,full'),
    'its photo there from its first frame until then',
  ).toBe(true);
  const stillFrame = record.changes['opening-photo']?.[wentStill] ?? -1;
  const shown = record.changes['opening-shown'] ?? [];
  const releasedFrame = shown[(record.states['opening-shown'] ?? []).indexOf('false')] ?? -1;
  expect(releasedFrame, 'its hand-off waited until then').toBeGreaterThanOrEqual(stillFrame);
  // Never on a hall screen.
  const output = await outputPage(app);
  await expect(output.locator('#root')).toBeAttached();
  await expect(output.getByTestId('opening')).toHaveCount(0);
  await expect(output.getByTestId('opening-start')).toHaveCount(0);
  await expect(opening(win)).toHaveCount(0, { timeout: 15_000 });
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
  await holdOpening(win);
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
  await holdOpening(win);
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
  await holdOpening(again);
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
  // start, so the opening holds, black, waiting for the window to be on screen (alpha.28, a-openshown), and the Escape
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
  await holdOpening(win);
  await expect(win.getByTestId('simple-mode')).toBeAttached();
  await win.keyboard.press('Enter');
  await expect(opening(win)).toHaveCount(0);
  await expect.poll(() => openingLog(userData).at(-1) ?? '').toMatch(endedBy('key'));
  await app.close();
});

test('with Interface motion Off, or the computer asking for reduced motion (as it starts or while it plays): the photo still, a plain fade, nothing moving', async () => {
  test.setTimeout(150_000);
  const userData = await startedOnce(async (win) => {
    const [photo = ''] = await pictures(win, [['200,180,140', '40,60,110']]);
    await choose(win, photo);
    const off = await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off'));
    expect(off.ok).toBe(true);
  });
  /** What its animations change, each once. */
  const changes = (player: Locator) =>
    player.evaluate((root) => [
      ...new Set(
        root
          .getAnimations({ subtree: true })
          .flatMap((a) => (a.effect as KeyframeEffect).getKeyframes())
          .flatMap((k) => Object.keys(k))
          .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)),
      ),
    ]);
  const still = async (app: ElectronApplication) => {
    const win = await operatorPage(app);
    await expect(opening(win)).toBeVisible({ timeout: 15_000 });
    const player = win.getByTestId('opening');
    await expect(player).toHaveAttribute('data-opening-motion', 'still');
    await holdOpening(win);
    await expect(player.locator('[data-opening-photo]')).toHaveCount(1);
    expect(await countIn(player, WORDS_AND_SPARKLES)).toBe(0);
    // What changes: only opacity (the photo's coming in, and the whole at its end); no transform anywhere.
    expect(await changes(player)).toEqual(['opacity']);
    await win.keyboard.press('Space');
    await expect(opening(win)).toHaveCount(0);
  };
  const off = await relaunchHeld(userData, ASK);
  await still(off.app);
  await off.app.close();
  // Interface motion back to Calm; the computer asking for reduced motion instead, as soon as it does (here while the
  // opening plays: a test cannot ask before the window's page runs).
  const calm = await relaunchApp(userData);
  const page = await operatorPage(calm.app);
  await operatorReady(page);
  await page.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('calm'));
  await calm.app.close();
  const reduced = await relaunchHeld(userData, ASK);
  const moving = await operatorPage(reduced.app);
  await expect(moving.getByTestId('opening')).toHaveAttribute('data-opening-motion', 'full', {
    timeout: 15_000,
  });
  await holdOpening(moving);
  const player = moving.getByTestId('opening');
  // With movement allowed the same look sees more than a fade.
  expect(await changes(player), 'movement allowed').toContain('transform');
  await player.evaluate((root) => {
    const [fade] = root.getAnimations();
    if (!fade) throw new Error('The opening fade did not start.');
    (globalThis as { openingFade?: Animation }).openingFade = fade;
  });
  await moving.emulateMedia({ reducedMotion: 'reduce' });
  await expect(player).toHaveAttribute('data-opening-motion', 'still');
  const keptFade = await player.evaluate((root) =>
    root.getAnimations().some((fade) => fade === (globalThis as { openingFade?: Animation }).openingFade),
  );
  expect(keptFade).toBe(true);
  await still(reduced.app);
  await reduced.app.close();
});

/**
 * Each look's worst case: one photo as far in light from the reveal's warm field as it can be, in on that field and out
 * into the window. Since the lamp-light reveal (66d62da03, the owner, 11 Dec: "i dont want black at all") it never comes
 * in from black: it comes in on its warm field, Black's dark (#4b2e17), White's light (#f6ead3). So a bright photo on
 * Black's and a dark one on White's (rehearsal 2, 13 Dec: White's bright photo on its light field swung 0.161 in all).
 * Each look, the same floor and the same limits.
 */
const SWING_WORST = [
  { look: DEFAULT_DARK.id, label: 'Black, a bright photo', photo: '235,235,215' },
  { look: DEFAULT_LIGHT.id, label: 'White, a dark photo', photo: '25,20,15' },
] as const;

for (const { look, label, photo: colour } of SWING_WORST) {
  test(`nothing in it swings in light more than three times a second, over the whole and each quarter, red too (${label})`, async () => {
    test.setTimeout(180_000);
    // The worst case in this look (SWING_WORST), in this look whatever the run's own switch (CI's Black job).
    const userData = await startedOnce(async (win) => {
      const [photo = ''] = await pictures(win, [[colour]]);
      await choose(win, photo);
      const chosen = await win.evaluate(
        (id) => (globalThis as PageGlobals).drashti.appearance.choose(id),
        look,
      );
      expect(chosen.ok).toBe(true);
    }, OWN_APPEARANCE);
    const { app } = await relaunchHeld(userData, { ...ASK, ...OWN_APPEARANCE });
    const win = await operatorPage(app);
    const player = win.getByTestId('opening');
    await expect(player).toBeVisible({ timeout: 15_000 });
    // Held at once, every part (they are made together), then measured at the screens' 1280 × 720.
    await holdOpening(win);
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    // Held, then each 60th of a second from its start to its end, as the screens' frames are measured.
    const FPS = 60;
    const whole: number[] = [];
    const quads: number[][] = [[], [], [], []];
    const red: { red: number; redW3c: number }[] = [];
    const watch = redWatch();
    for (let i = 0; (i * 1000) / FPS <= TWO_SECONDS; i++) {
      const t = (i * 1000) / FPS;
      await player.evaluate(
        (root, at) =>
          new Promise<void>((resolve) => {
            for (const a of root.getAnimations({ subtree: true })) {
              a.pause();
              a.currentTime = at;
            }
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                resolve();
              });
            });
          }),
        t,
      );
      const light = await lightOf(win, watch);
      whole.push(light.mean);
      for (const k of [0, 1, 2, 3]) quads[k]?.push(light.quad[k] ?? 0);
      red.push(light);
    }
    const worst = {
      whole: swings(whole, FPS).worst,
      quads: quads.map((q) => swings(q, FPS).worst),
      red: redSwings(red, FPS),
    };
    test.info().annotations.push({ type: 'swings', description: JSON.stringify(worst) });
    expect(worst.whole).toBeLessThanOrEqual(3);
    for (const q of worst.quads) expect(q).toBeLessThanOrEqual(3);
    expect(worst.red).toBeLessThanOrEqual(3);
    // It did change: the photo came in.
    expect(Math.max(...whole) - Math.min(...whole)).toBeGreaterThan(0.3);
    await app.close();
  });
}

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
  await expect(preview).toHaveAttribute('data-photos', '1');
  await expect(preview.locator('img[data-opening-photo]').first()).toHaveAttribute(
    'src',
    /drashti-media:\/\/opening\//u,
  );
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

test('the pack’s sound (a generated tone, any case) plays gently with its photo in the preview and as Drashti starts, in the operator window only, and stops as the two seconds end; never with the default photo; taken out, none', async () => {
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
    // The preview: in gently with the photo, out by the end of its two seconds, and stopped there.
    const notes = await noteSound(win);
    await dialog.getByTestId('opening-play').click();
    await expect(dialog.getByTestId('opening-preview')).toHaveAttribute('data-photos', '1');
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
    // About two seconds, never the six of its file.
    expect((heard.at(-1)?.t ?? 0) - (heard[0]?.t ?? 0)).toBeLessThanOrEqual(TWO_SECONDS + 300);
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
  // The photo held where it is, so the sound's own end shows: it stops by itself at its two seconds.
  await holdOpening(win);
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
                    // The opening's own player, inside the start cover (OpeningAtStart.tsx): its photo shown or the lamp
                    // instead (READY_WAIT, OpeningPlayer.tsx), held. The cover itself carries neither (full native #1).
                    photos:
                      document
                        .querySelector('[data-testid="opening-start"] [data-opening-held]')
                        ?.getAttribute('data-photos') ?? null,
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
  await expect.poll(() => photoSourcesNoted(page)).toContain(OPENING_DEFAULT_PHOTO_URL);
  // Its black can hold for the window's limit (a slow GPU's warm-up: CI's Mac), then its two seconds.
  await expect(opening(page)).toHaveCount(0, { timeout: OPENING_START_HOLD_MS + 15_000 });
  expect((await quiet()).filter((n) => n.there)).toEqual([]);
  await expect
    .poll(() => openingLog(userData))
    .toContain('Opening: plays (the lamp-light reveal over the default photo)');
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
 * holds black, its photo and sound not made, until the window is on screen. On Windows, a start as any other. These
 * two carry, for that covered start, every check of the two tests above that start again windowed (WINDOWED): the
 * first test's, from the moment the window is on screen, with its sound heard; and the screens' test's.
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
 * opening holds black, nothing of it made, and never on that screen, past the screens' two seconds; then the screen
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
      (await player.locator('[data-opening-photo]').count()) === 0 &&
      (await win.locator('[data-opening-sound]').count()) === 0,
    3000,
    'held black, its photo and sound not made, while the screen covers the window',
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

test('on a Mac with one display, a show screen restored over the whole operator window: it holds black, nothing made, until the window is on screen, then plays as any start: one photo, no words, its sound heard gently, ended by itself two seconds on; on Windows at once, as before', async () => {
  test.setTimeout(240_000);
  const toneDir = mkdtempSync(join(tmpdir(), 'drashti-opening-tone-'));
  // Six seconds of a placeholder tone: longer than the opening, so its stopping at the two seconds shows.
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
  // The screens draw at once (no warm-up, a test switch), so it moves as soon as the window can.
  let notes: () => Promise<SoundNote[]> = () => Promise.resolve([]);
  const { app, win } = await coveredStart(
    userData,
    over,
    { DRASHTI_TEST_SKIP_WARM_UP: '1' },
    async (page) => {
      notes = await noteSound(page);
    },
  );
  // From here, the first test's checks (it starts windowed), each as there.
  const player = win.getByTestId('opening');
  await expect(player).toHaveAttribute('data-opening-motion', 'full');
  await expect(player).toHaveAttribute('data-photos', '1');
  await expect(player.locator('img[data-opening-photo="0"]')).toHaveAttribute(
    'src',
    /^drashti-media:\/\/(opening|media)\//u,
  );
  // No words, no light passing, no sparkles.
  expect(await countIn(player, WORDS_AND_SPARKLES)).toBe(0);
  // Two seconds, every part: the whole has gone into the window by then.
  await expect.poll(async () => Math.max(0, ...(await endTimes(win)))).toBe(TWO_SECONDS);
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
  // Gone by itself once its two seconds are.
  await expect(opening(win)).toHaveCount(0, { timeout: 10_000 });
  await expect.poll(() => openingLog(userData).join(' | ')).toContain('Opening: ended by itself after');
  const log = openingLog(userData);
  expect(log).toContain('Opening: not played (in a test that does not ask for it)');
  expect(log).toContain('Opening: plays (its photo and sound)');
  // Two seconds from when it could play (asked for, or, covered, once the window was on screen), with the time it
  // waited for its photo: never the five it was.
  const after =
    process.platform === 'darwin'
      ? loggedAt(userData, 'Opening: ended by itself after') - loggedAt(userData, ON_SCREEN)
      : Number(/after (\d+) ms/u.exec(log.at(-1) ?? '')?.[1]);
  expect(after).toBeGreaterThanOrEqual(TWO_SECONDS);
  expect(after).toBeLessThan(5000);
  expect(log.join(' ')).not.toContain('placeholder');
  // Its sound (the pack test's checks, as it ends by itself here): heard gently, well into its file, and stopped with
  // the two seconds, its file not played on.
  const { heard } = heardGently(await notes());
  expect(Math.max(...heard.map((n) => n.at)), 'played well into its file').toBeGreaterThan(WELL_IN);
  expect(Math.max(...heard.map((n) => n.at)), 'stopped as the two seconds ended').toBeLessThan(STOPPED);
  await app.close();
});

test('the same covered start while the hall’s screens are still getting ready: once on screen its photo is up at once, and its hand-off waits for them, at most two seconds, then it plays still', async () => {
  test.setTimeout(120_000);
  let over = '';
  const userData = await startedOnce(async (win) => {
    const [photo = ''] = await pictures(win, [['235,235,215', '40,60,110']]);
    await choose(win, photo);
    over = await screenOverTheWindow(win);
  });
  // The screens' warm-up kept drawn and the motion probe, as in the screens' test above (it starts windowed).
  // Noted from just before the window is on screen (it holds while covered).
  const { app, win } = await coveredStart(
    userData,
    over,
    {
      DRASHTI_TEST_HOLD_WARM_UP: '1',
      DRASHTI_TEST_MOTION_PROBE: '1',
    },
    latchOpening,
  );
  // From here, the screens' test's checks, each as there (read from the page's note).
  await latched(win, 'stillAt', 'it went still', 10_000);
  const release = await latched(win, 'releasedAt', 'the opening let go of its hold');
  expect(release.photosAtRelease, 'its photo as it let go').toBe(1);
  expect(release.wordsAndSparklesAtRelease, 'no words or sparkles as it let go').toBe(0);
  const record = await recordAfterRelease(win, release);
  const photoStates = record.states['opening-photo'] ?? [];
  // Covered, its photo is not prepared (its sound made in a window on screen, P10); once on screen, at once, never after
  // the screens (the owner, 11 Dec ~23:54). Only a Mac waits for a covered window to be seen (openingWaitsToBeSeen:
  // a Mac never counts it as shown, P10); Windows counts it as shown, so its plan is a start on screen and its photo is
  // up from its first frame, as any start's since e7c8fc478 (rehearsal 2's Windows Black job, 12 Dec: "1,full").
  const cameIn = photoStates.findIndex((s) => s.startsWith('1,'));
  const wentStill = photoStates.indexOf('1,still');
  if (process.platform === 'win32')
    expect(photoStates[0], 'it came with its photo, moving: on screen from its start').toBe('1,full');
  else expect(photoStates[0], 'it came with no photo while covered, moving').toBe('0,full');
  expect(photoStates[cameIn], 'its photo came in once on screen, moving, before the screens’ limit').toBe(
    '1,full',
  );
  expect(wentStill, 'it went still, its photo kept, at the screens’ limit').toBeGreaterThan(cameIn);
  const stillFrame = record.changes['opening-photo']?.[wentStill] ?? -1;
  const shown = record.changes['opening-shown'] ?? [];
  const releasedFrame = shown[(record.states['opening-shown'] ?? []).indexOf('false')] ?? -1;
  expect(releasedFrame, 'its hand-off waited until then').toBeGreaterThanOrEqual(stillFrame);
  // Never on a hall screen (on the Mac, checked while it held: Uncover the controls turned that screen off).
  if (process.platform !== 'darwin') {
    const output = await outputPage(app);
    await expect(output.locator('#root')).toBeAttached();
    await expect(output.getByTestId('opening')).toHaveCount(0);
    await expect(output.getByTestId('opening-start')).toHaveCount(0);
  }
  await expect(opening(win)).toHaveCount(0, { timeout: 15_000 });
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
 * sounds, the opening's data-photos (1 its photo, 0 the lamp after READY_WAIT), data-opening-held, networkState,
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
