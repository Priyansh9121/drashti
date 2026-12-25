import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { beepAfterFlash, beepTimes, flashTimes, median, readFrames, readSound } from '../video/av-sync';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, letTimePass, operatorPage, operatorReady } from '../helpers/helpers';
import { streamPage, streamSoundPage, testFfmpeg } from '../helpers/shows/stream-helpers';
import { dispatch } from '../helpers/seeing/time-bar-helpers';
import { PHASE_LEVEL, measurementWindows, readPhaseTimes } from '../video/lip-sync-phases';

/*
 * The stream's own lip sync across its two processes (a22-review-x86 S6). Since alpha.23 the stream's picture is drawn
 * by its page and its sound played by a hidden page of its own, each following the engine's clock, and the encoder
 * puts the two together. A generated video flashes white and beeps at the same instant each second; the stream's own
 * sound only (no microphone) is recorded on this computer, and the recording is read back with the bundled FFmpeg,
 * the picture by frame and the sound by sample: each beep must come with its flash.
 *
 * The limit, from the hall's rule (sound-delay.spec.ts): a video's picture and its sound, in two renderers on the
 * engine's clock, within 0.05 s of where they should be; plus one frame of the recording (1/30 s at every preset),
 * because a flash can only show from the first frame the encoder takes after it is drawn (it takes the newest
 * picture for each 1/30 s of sound). So 0.05 + 1/30 s, about 0.083 s, as the median of the recording's flashes.
 * And the measure must see an offset when there is one: the video's own sound delay of +200 ms (Sound and picture…),
 * set half-way through the same recording, must come out 0.2 s later, within the same limit. Nothing is streamed
 * anywhere; Mac and Windows both.
 *
 * And from second to second (a22-x86sync): a median cannot see a picture that wanders. On CI's Mac x86's picture page
 * let its pictures fall behind and jumped them (a22-fade2's S6 baseline): the beeps were exactly a second apart while
 * the flashes came 0.63 to 2.1 s apart, 8 of 29 skipped, each beep 0.26 s before to 0.39 s after its flash, all with
 * a median inside the limit. So each half must also hold every flash (none skipped: each the next second's), and each
 * beep must be within the same limit of the half's own median: the hall's rule for each moment, plus the recording's
 * frame.
 *
 * Its set-up (a25-x86fade, a22-fade2's handover): each half is judged from the moment the stream's two pages are in
 * step WHILE recording, several readings in a row, never from a reading taken before. The preview alone keeps the
 * picture page's pictures on their own clock (QA23-X86SYNC-1: an idle stream page holds no sound output open,
 * QA22-CUE-2), which on CI's slow Mac VM wanders: the two pages stayed 0.074 s apart for 20 s before any recording
 * (a22-x86sync-1125-010934-5321's retry), 0.26 and 0.36 s on phase1's one page (a22-fade2-1124-170732-87569). Once
 * recording, the picture is taken onto its page's silent graph and closes what it trails by its own speed (up to 5%,
 * a jump only past 0.25 s), and the half is judged from then on. The hall's rule (0.05 s) and every verdict below are
 * unchanged.
 */

const ffmpeg = testFfmpeg();
test.skip(!ffmpeg && !process.env['CI'], 'FFmpeg is not fetched here: run node scripts/fetch-ffmpeg.mjs');

/** How far from where it should be the recording's sound may be from its picture (s). */
const LIMIT = 0.05 + 1 / 30;
/** How long each half of the recording runs once its pages are in step: about ten flashes. */
const RECORD_MS = 10_000;
/** How many readings in a row (each the median of five, half a second) the two pages must be in step for. */
const IN_STEP_READINGS = 3;
/** The recording's frame rate at the weak preset (720p30): how many seconds of picture a half held. */
const RECORDED_FPS = 30;

/** 120 s of black with a white flash of 0.1 s each second (at half past), and a 1 kHz beep of 0.1 s with it. */
function flashAndBeep(file: string): string {
  const at = 'between(mod(t,1),0.5,0.599)';
  const made = spawnSync(
    ffmpeg ?? '',
    [
      ...['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'],
      ...[
        '-f',
        'lavfi',
        '-i',
        `color=c=black:s=320x180:r=30:d=120,drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='${at}'`,
      ],
      ...['-f', 'lavfi', '-i', `aevalsrc=exprs='if(${at},0.5*sin(2*PI*1000*t),0)':s=48000:d=120`],
      ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '30'],
      ...['-c:a', 'aac', '-b:a', '128k', file],
    ],
    { timeout: 120_000, windowsHide: true },
  );
  if (made.status !== 0) throw new Error(made.stderr.toString());
  return file;
}

/** Where a page's media element is (s), or null while it is not playing. */
const timeOf = (page: Page, selector: string) =>
  page.evaluate((s) => {
    const el = document.querySelector<HTMLMediaElement>(s);
    return el && !el.paused ? el.currentTime : null;
  }, selector);

/** How far the stream's sound page trails its picture page (s): the median of five readings, or null. */
async function pagesTrail(
  picture: Page,
  pictureSel: string,
  sound: Page,
  soundSel: string,
): Promise<number | null> {
  const seen: number[] = [];
  for (let i = 0; i < 5; i++) {
    const [p, s] = await Promise.all([timeOf(picture, pictureSel), timeOf(sound, soundSel)]);
    if (p !== null && s !== null) seen.push(p - s);
    await letTimePass(picture, 100, 'the next reading');
  }
  return seen.length >= 3 ? median(seen) : null;
}

/** A small independent phase tag, captured with the real stream picture. */
async function markPhase(page: Page, phase: keyof typeof PHASE_LEVEL): Promise<void> {
  await page.evaluate((level) => {
    let marker = document.getElementById('lip-sync-phase');
    if (!marker) {
      marker = document.createElement('div');
      marker.id = 'lip-sync-phase';
      marker.style.cssText =
        'position:fixed;left:0;top:0;width:32px;height:32px;z-index:2147483647;pointer-events:none';
      document.body.append(marker);
    }
    marker.style.backgroundColor = `rgb(${String(level)}, ${String(level)}, ${String(level)})`;
  }, PHASE_LEVEL[phase]);
}

test('the stream’s own picture and sound stay together in what it records, across its picture and sound pages', async () => {
  test.setTimeout(240_000);
  expect(ffmpeg, 'CI supplies the bundled encoder').not.toBeNull();
  const dir = test.info().outputPath('lip-sync');
  const folder = join(dir, 'recordings');
  await mkdir(folder, { recursive: true });
  const file = flashAndBeep(join(dir, 'Placeholder flash and beep.mp4'));
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const [id = ''] = await importAndGetIds(win, [file]);
    expect(id).not.toBe('');
    await app.evaluate(({ dialog }, into) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [into] });
    }, folder);
    // The stream's own sound only (Drashti's, no microphone and no camera), recorded at the weak preset (720p30).
    expect(
      await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        const { profiles, activeId } = await d.stream.profiles();
        const p = profiles.find((x) => x.id === activeId);
        if (!p) return 'no profile';
        const saved = await d.stream.saveProfile(p.id, {
          name: p.name,
          url: p.url,
          preset: 'weak',
          camera: null,
          sound: null,
          soundDelayMs: 0,
          mixOwnSound: true,
        });
        if (!saved.ok) return saved.message;
        const picked = await d.stream.pickFolder();
        if (!picked.ok) return picked.message;
        await d.stream.watchPreview(true);
        return 'ok';
      }),
    ).toBe('ok');
    const picturePage = await streamPage(app);
    const soundPage = await streamSoundPage(app);
    expect(
      (
        await dispatch(win, {
          type: 'setBackground',
          background: { kind: 'media', mediaId: id, media: 'video', fit: 'fill', loop: true },
        })
      ).ok,
    ).toBe(true);
    const picture = `[data-layer="background"] video[data-media-id="${id}"]`;
    const streamed = `audio[data-key^="background:${id}@"]`;
    const status = () => win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status());

    /** Each reading of how far the sound page trails the picture page while settling (for the attachment). */
    const readings: { why: string; at: number; trail: number | null }[] = [];
    /**
     * The stream's two pages in step by the hall's rule (within 0.05 s), the sound this far behind the picture, for
     * IN_STEP_READINGS readings in a row: a single reading can fall in step by chance while a picture wanders.
     */
    const inStep = async (trail: number, why: string) => {
      let inRow = 0;
      await expect
        .poll(
          async () => {
            const seen = await pagesTrail(picturePage, picture, soundPage, streamed);
            readings.push({ why, at: Date.now(), trail: seen });
            inRow = seen !== null && Math.abs(seen - trail) < 0.05 ? inRow + 1 : 0;
            return inRow;
          },
          {
            timeout: 20_000,
            message: `${why}: the stream’s two pages in step (within 0.05 s, ${String(IN_STEP_READINGS)} readings in a row) while recording`,
          },
        )
        .toBeGreaterThanOrEqual(IN_STEP_READINGS);
    };

    // The preview alone: the picture page's picture plays on its own clock, as before (a22-x86sync; judged at the end).
    await expect
      .poll(() => timeOf(picturePage, picture), { message: 'the preview plays the video' })
      .not.toBeNull();
    const clockBefore = await picturePage.locator(picture).getAttribute('data-cue-clock');
    await markPhase(picturePage, 'before');
    // One recording (its sound output held awake all through), the sound delay changed half-way; each half judged from
    // the moment its pages are in step while recording.
    expect((await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.startRecording())).ok).toBe(
      true,
    );
    await expect.poll(async () => (await status()).recording.bytes).toBeGreaterThan(0);
    const { file: name, since } = (await status()).recording;
    await inStep(0, 'no sound delay');
    const steadyAt = Date.now();
    await markPhase(picturePage, 'steady');
    await letTimePass(win, RECORD_MS, 'about ten flashes and beeps with no sound delay');
    // Recording: on the page's silent graph, the output device's own clock (a22-x86sync; judged at the end).
    const clockWhile = await picturePage.locator(picture).getAttribute('data-cue-clock');
    // The control: the video's own sound delay of +200 ms (Sound and picture…) must come out 0.2 s later, so a fault
    // that put the stream's sound off its picture would be seen.
    await markPhase(picturePage, 'change');
    const changedAt = Date.now();
    const settings = await win.evaluate((v) => (globalThis as PageGlobals).drashti.media.playback(v), id);
    if (!settings) throw new Error('The generated video has no Sound and picture… settings');
    expect(
      (
        await win.evaluate(({ v, s }) => (globalThis as PageGlobals).drashti.media.setPlayback(v, s), {
          v: id,
          s: { ...settings, soundDelayMs: 200 },
        })
      ).ok,
    ).toBe(true);
    await inStep(0.2, 'sound delay +200 ms');
    const settledAt = Date.now();
    await markPhase(picturePage, 'settled');
    await letTimePass(win, RECORD_MS, 'about ten flashes and beeps with +200 ms of sound delay');
    expect((await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.stopRecording())).ok).toBe(
      true,
    );
    await expect.poll(async () => (await status()).recording.state).toBe('off');
    const recording = join(folder, name ?? '');
    expect(existsSync(recording), 'the recording is kept').toBe(true);

    const frames = readFrames(ffmpeg ?? '', recording);
    const flashes = flashTimes(frames);
    const sound = readSound(ffmpeg ?? '', recording);
    const beeps = beepTimes(sound);
    // Phase tags travel through the same capture and encoder as the flashes. File-open wall time is not
    // their PTS origin: encoder startup can lag it. Keep the old mapping as diagnostic evidence only.
    const phases = readPhaseTimes(ffmpeg ?? '', recording);
    const { windows: halves, wallWindows } = measurementWindows(phases, {
      since: since ?? 0,
      steadyAt,
      changedAt,
      settledAt,
      soundStart: sound.start,
    });
    console.log('Lip sync, recorded phase times (s):', JSON.stringify({ phases, halves, wallWindows }));
    const parts = halves.map((h) => ({ ...h, flashes: flashes.filter((t) => t > h.from && t < h.to) }));
    await test.info().attach('lip-sync.json', {
      body: JSON.stringify(
        { since, steadyAt, changedAt, settledAt, phases, halves, wallWindows, readings, flashes, beeps },
        null,
        2,
      ),
      contentType: 'application/json',
    });
    for (const part of parts) {
      const offsets = beepAfterFlash(part.flashes, beeps);
      const ms = offsets.map((o) => (o * 1000).toFixed(1)).join(' ');
      console.log(`Lip sync, ${part.why}: each beep after its flash (ms) ${ms}`);
      // How much picture the half held, so a half too short to judge says why (a22-fade2's handover).
      const held = frames.filter((f) => f.t > part.from && f.t < part.to).length / RECORDED_FPS;
      expect(
        offsets.length,
        `${part.why}: flashes with their beeps (${String(part.flashes.length)} flashes in ${held.toFixed(1)} s of picture after the settle, ${String(beeps.length)} beeps in all)`,
      ).toBeGreaterThanOrEqual(6);
      const middle = median(offsets) ?? 9;
      expect(
        Math.abs(middle - part.trail),
        `${part.why}: the recording’s sound ${String(part.trail)} s after its picture (each beep after its flash, ms: ${ms})`,
      ).toBeLessThanOrEqual(LIMIT);
      // Every flash, each the next second's: a picture that fell behind and was jumped skips one (2 s apart) or
      // comes a moment early or late (a22-x86sync).
      const gaps = part.flashes.slice(1).map((t, i) => t - (part.flashes[i] ?? t));
      const gapsMs = gaps.map((g) => (g * 1000).toFixed(0)).join(' ');
      expect(
        gaps.filter((g) => Math.abs(g - 1) > LIMIT),
        `${part.why}: each flash a second after the one before (ms between flashes: ${gapsMs})`,
      ).toEqual([]);
      // And each beep with its own flash, not only the median: within the limit of the half's own offset.
      expect(
        offsets.filter((o) => Math.abs(o - middle) > LIMIT).map((o) => Math.round(o * 1000)),
        `${part.why}: each beep within ${String(Math.round(LIMIT * 1000))} ms of the half’s median offset (${String(Math.round(middle * 1000))} ms; each, ms: ${ms})`,
      ).toEqual([]);
    }
    // How: while the encoder takes its pictures, the picture page's pictures are pulled by its silent graph, as the
    // sound page's players are by theirs (render/video/start/cue-clock.ts StreamPictureClock); not before (QA23-X86SYNC-1).
    expect(clockBefore, 'the preview alone: the stream’s picture on its own clock, as before').toBeNull();
    expect(clockWhile, 'recording: the stream’s picture on its page’s silent graph').toBe('stream');
  } finally {
    await app.close();
  }
});
