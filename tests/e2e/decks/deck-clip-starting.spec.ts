import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpeg, makeDeckFiles, standInDecks, writeDeck } from './deck-stand-in';
import { audienceScreen, dispatch, SCREENS } from '../helpers/seeing/hall-looks';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, letTimePass, operatorPage, operatorReady } from '../helpers/helpers';
import { logLines } from '../helpers/log-lines';

/*
 * A deck's clip slow to start on a hall screen (alpha.28, the owner's "Measure, then show" of 10 Dec; macp9's P9 face,
 * deck-show's deck start on CI's late Mac, where LIVE said nothing): the screen's report says how ready its deck clip
 * is, and LIVE says "Starting on the screen “…”…" only while that clip has no first frame, from 2 s after its click,
 * and no longer once it has. A click's clip is made slow by sending every file at a test pace
 * (DRASHTI_TEST_MEDIA_PACE_BPS) with a first frame of a few MB, and clicked before it has loaded; the stand-in deck's
 * other files are a few KB. Quiet; generated media and placeholder names only.
 */

/** How long the slow clip runs, by the show's time: its first frame comes well inside it. */
const SLOW_CLIP_MS = 20_000;
/** How long its first frame takes to come at the test's pace (its file's size over this). */
const SLOW_FIRST_FRAME_S = 8;

/**
 * Twenty seconds at 1920 × 1080 whose first frame is noise of a few MB, every frame after it the same (a few bytes each):
 * H.264 High 8-bit 4:2:0 (first-frame-slow.spec.ts's, longer), so at a slow pace only its first frame comes late.
 */
function slowClip(): { file: string; pace: string } {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-deck-clip-slow-'));
  const file = join(dir, 'Placeholder slow click.mp4');
  const r = spawnSync(
    ffmpeg ?? '',
    [
      ...['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i'],
      'nullsrc=s=1920x1080:r=25,geq=lum=random(1)*255:cb=128:cr=128,trim=end_frame=1,loop=loop=499:size=1:start=0,setpts=N/25/TB',
      ...['-frames:v', '500', '-c:v', 'libx264', '-qp', '1', '-profile:v', 'high', '-g', '500'],
      ...['-pix_fmt', 'yuv420p', '-movflags', '+faststart', file],
    ],
    { timeout: 120_000 },
  );
  if (r.status !== 0) throw new Error(r.stderr.toString());
  return { file, pace: String(Math.max(4096, Math.floor(statSync(file).size / SLOW_FIRST_FRAME_S))) };
}

const state = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);

/** A deck video's ready state on the hall (-1: none there): a step's clip, or the next click's waiting for it. */
const readyOf = (hall: Page, selector: string) =>
  hall.evaluate((s) => document.querySelector<HTMLVideoElement>(s)?.readyState ?? -1, selector);
const clipOf = (step: number) => `[data-deck-step="${String(step)}"] video[data-deck-video="clip"]`;
const WAITING = 'video[data-deck-video="preparing"]';

test('a deck’s click clip slow to start on the hall: LIVE says “Starting on the screen …” from 2 s after the click while the hall has no first frame of it, and the line goes as the hall has one; a click that starts as it should says nothing', async () => {
  test.skip(ffmpeg === null, 'needs the bundled FFmpeg (pnpm fetch-ffmpeg)');
  test.setTimeout(180_000);
  const slow = slowClip();
  const { app, userData } = await launchApp({ ...SCREENS, DRASHTI_TEST_MEDIA_PACE_BPS: slow.pace });
  // Main's measure lines (outputs/warm-up/deck-clip-starting.ts), for a failure's words and CI's number.
  const mainSaid = (): string[] =>
    existsSync(join(userData, 'logs')) ? logLines(userData).filter((l) => l.includes('A deck’s clip')) : [];
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const hall = await audienceScreen(app, win);
    const files = await makeDeckFiles(win);
    const [slowId = ''] = await importAndGetIds(win, [slow.file]);
    expect(slowId).not.toBe('');
    const decks = standInDecks(files);
    const first = decks[0];
    if (!first) throw new Error('no stand-in deck');
    // Its first click's clip is the slow one; its second click's is the stand-in's own (a few KB).
    first.steps[1] = { clipId: slowId, clipMs: SLOW_CLIP_MS, lastId: files.lasts[1] ?? '' };
    const id = await writeDeck(win, 'Placeholder slow deck', decks);

    expect((await dispatch(win, { type: 'goLive', presentationId: id, slideIndex: 0 })).ok).toBe(true);
    await expect(hall.page.locator('[data-deck-step="0"]')).toHaveCount(1, { timeout: 30_000 });
    // Clicked before the hall has its first frame (its file still coming in, at the pace).
    await expect.poll(() => readyOf(hall.page, WAITING), { timeout: 10_000 }).toBeGreaterThanOrEqual(0);
    expect(await readyOf(hall.page, WAITING)).toBeLessThan(2);
    expect((await dispatch(win, { type: 'next' })).ok).toBe(true);
    const clickedAt = (await state(win)).layers.slide?.stepAt ?? 0;
    expect((await state(win)).layers.slide?.step).toBe(1);

    const line = win.getByTestId('live-starting');
    await expect(line, `LIVE says it is starting on the hall; Main: ${mainSaid().join(' | ')}`).toHaveText(
      `Starting on the screen “${hall.name}”…`,
      { timeout: 10_000 },
    );
    // Never before 2 s after the click (a clip starting as it should is never named), and only while the hall truly
    // has no first frame (Main named it from the hall's own report).
    expect(Date.now() - clickedAt, 'not before 2 s after the click').toBeGreaterThanOrEqual(1900);
    expect(mainSaid().some((l) => l.includes(`no first frame on the screen “${hall.name}”`))).toBe(true);

    // The hall has its first frame: the line goes at once (its page reports as the frame comes), well before the next
    // 2-second report could.
    await expect
      .poll(() => readyOf(hall.page, clipOf(1)), {
        timeout: 60_000,
        message: 'the hall has the clip’s first frame',
      })
      .toBeGreaterThanOrEqual(2);
    await expect(line, `the line goes; Main: ${mainSaid().join(' | ')}`).toHaveCount(0, { timeout: 1500 });
    const drew = mainSaid().find((l) => l.includes(`drew on the screen “${hall.name}”`));
    expect(drew, 'Main says when it drew, after its click').toBeDefined();
    // CI's number (the owner's "measured on CI first"): how long after the click the hall had the clip's first frame.
    console.log(`deck-clip-starting: ${drew ?? ''}`);
    expect(Date.now() - clickedAt, 'the first frame came inside the clip’s time').toBeLessThan(SLOW_CLIP_MS);

    // The next click's clip loaded while this one played: it starts as it should, and LIVE says nothing, at any look.
    await expect.poll(() => readyOf(hall.page, WAITING), { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
    expect((await dispatch(win, { type: 'next' })).ok).toBe(true);
    expect((await state(win)).layers.slide?.step).toBe(2);
    for (let i = 0; i < 20; i++) {
      await expect(line, 'nothing said for a click that starts at once').toHaveCount(0);
      await letTimePass(win, 250, 'LIVE looked at again');
    }
  } finally {
    await app.close();
  }
});
