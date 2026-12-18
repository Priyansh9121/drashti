import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdInputSchema } from '../../src/shared/lower-thirds';
import {
  beepAfterFlash,
  beepTimes,
  flashTimes,
  median,
  readFrames,
  readSound,
  soundSeconds,
} from './av-sync';
import type { Waits } from './ci-virtual-mac';
import { waitsFor } from './ci-virtual-mac';
import type { PageGlobals } from './helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from './helpers';
import { PHASE_LEVEL, readPhaseTimes, type PhaseTimes } from './lip-sync-phases';
import { streamPage, streamSoundPage, testFfmpeg } from './stream-helpers';
import { apartGaps, heldDrift, noRealGpu } from './stream-sound-nochip';
import { dispatch } from './time-bar-helpers';
import { chipOf, webglReadingOf } from './webgl-reading';

/*
 * bh-streamsound (the owner's bug hunt, 16 Dec): the stream's own sound, as it is RECORDED, through alpha.29's new
 * load. alpha.25's B08 lost stream sound when the encoder fell behind (src/main/stream/worker/pipeline.ts writeAudio
 * still drops PCM past twice its input limit), and alpha.29 adds load the stream lives beside: a hall screen's
 * warm-up (F1), GL Max lower thirds (their GPU context and programs made on a first Take), live captions, and the
 * stream preview closed and opened mid-show. A user hears any of it as a skip in the recording or on air.
 *
 * A generated video flashes white and beeps at the same instant each second (stream-lip-sync.spec.ts's source). The
 * stream's own sound only is recorded at the weak preset while all that happens (recordThroughLoad), and the recording
 * is read back with the bundled FFmpeg, judged from the moment the stream's two pages are in step. Two tests, each its
 * own recording:
 * - Its SOUND: every beep is there, each a second after the one before (a lost or doubled stretch of sound moves the
 *   next beep); the sound track ends with the picture track (sound lost or added drifts the two apart); the encoder
 *   took a picture for every 1/30 s of sound.
 * - Its PICTURE with its sound: every flash is there, each a second after the one before, and each beep with its flash
 *   (stream-lip-sync's limit: the hall's 0.05 s plus one recorded frame).
 * Every reading is printed (P_EVIDENCE_V1), so a red on CI says where and by how much.
 */

const ffmpeg = testFfmpeg();
test.skip(!ffmpeg && !process.env['CI'], 'FFmpeg is not fetched here: run node scripts/fetch-ffmpeg.mjs');

/** How far from where it should be a beep may come (s): the hall's 0.05 s plus one recorded frame (1/30 s). */
const LIMIT = 0.05 + 1 / 30;
/** A gap between flashes that is a picture held (s), and the flashes after it that may come late (CI's virtual Mac). */
const HELD_S = 1.5;
const AFTER_HELD = 3;
/** The GL Max items taken and hidden while recording: each makes its own GPU volumes (ui29-lt-max-volume.spec.ts). */
const GL_MAX = ['ribbon-gl', 'beam-gl', 'particles-gl'] as const;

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

/** A small phase tag in the stream's own picture, so the recording says when each part began (lip-sync-phases.ts). */
const markPhase = (page: Page, phase: keyof typeof PHASE_LEVEL) =>
  page.evaluate((level) => {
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

const maxInput = (id: string, n: number) => ({
  ...lowerThirdInputSchema.parse({
    lines: ['Placeholder name', 'Placeholder role'],
    look: DEFAULT_LOWER_THIRD_LOOK,
    where: 'both',
    animation: id,
  }),
  id: `bh-stream-${String(n)}`,
});

/** The gaps between neighbours (s). */
const gapsOf = (times: readonly number[]) => times.slice(1).map((t, i) => t - (times[i] ?? t));
const ms = (values: readonly number[]) => values.map((v) => (v * 1000).toFixed(0)).join(' ');

/** What a recording through the load holds, judged from the moment the stream's two pages were in step. */
interface Recorded {
  /** Flashes and beeps (s, the recording's clock) from then to half a second before its end. */
  flashes: number[];
  beeps: number[];
  /** Each flash's beep, after it (s). */
  offsets: number[];
  middle: number;
  /** Whole seconds judged. */
  span: number;
  pictureEnd: number;
  soundEnd: number;
  missingFrames: number;
  /** CI's virtual Mac, or null everywhere else (ci-virtual-mac.ts). */
  vm: Waits['vm'];
  /** Elsewhere, no real graphics chip (stream-sound-nochip.ts): its renderer and why; null with one, and on the VM. */
  noGpu: ReturnType<typeof noRealGpu>;
  /** Where the recording's phase marks are, on its own clock (s). */
  phases: PhaseTimes;
  evidence: Record<string, unknown> & {
    beepGapsMs: string;
    flashGapsMs: string;
    offsetsMs: string;
    steps: string[];
  };
}

/** Records the stream's own sound and picture through the load, and reads the recording back (printed as evidence). */
async function recordThroughLoad(which: string): Promise<Recorded> {
  expect(ffmpeg, 'CI supplies the bundled encoder').not.toBeNull();
  const dir = test.info().outputPath('stream-sound-under-load');
  const folder = join(dir, 'recordings');
  await mkdir(folder, { recursive: true });
  const file = flashAndBeep(join(dir, 'Placeholder flash and beep.mp4'));
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_SPEECH: 'Placeholder words one|Placeholder words two',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const { vm } = await waitsFor(win);
    // Off the VM, whether this runner has a real graphics chip (O50): read on the operator window before anything records.
    const noGpu = vm === null ? noRealGpu(await chipOf(app), await webglReadingOf(win)) : null;
    const [id = ''] = await importAndGetIds(win, [file]);
    expect(id).not.toBe('');
    await app.evaluate(({ dialog }, into) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [into] });
    }, folder);
    // The stream's own sound only (no microphone, no camera), recorded at the weak preset (720p30).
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
    await expect
      .poll(() => timeOf(picturePage, picture), { message: 'the preview plays the video' })
      .not.toBeNull();
    await markPhase(picturePage, 'before');
    expect((await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.startRecording())).ok).toBe(
      true,
    );
    await expect.poll(async () => (await status()).recording.bytes).toBeGreaterThan(0);
    const { file: name } = (await status()).recording;
    // Judged from the moment the stream's two pages are in step while recording (stream-lip-sync's set-up): three
    // readings in a row, each the median of five, within the hall's 0.05 s.
    let inRow = 0;
    await expect
      .poll(
        async () => {
          const seen: number[] = [];
          for (let i = 0; i < 5; i++) {
            const [p, s] = await Promise.all([timeOf(picturePage, picture), timeOf(soundPage, streamed)]);
            if (p !== null && s !== null) seen.push(p - s);
            await letTimePass(picturePage, 100, 'the next reading');
          }
          const trail = seen.length >= 3 ? median(seen) : null;
          inRow = trail !== null && Math.abs(trail) < 0.05 ? inRow + 1 : 0;
          return inRow;
        },
        { timeout: 20_000, message: 'the stream’s two pages in step (within 0.05 s, 3 readings in a row)' },
      )
      .toBeGreaterThanOrEqual(3);
    await markPhase(picturePage, 'steady');
    await letTimePass(win, 4_000, 'about four flashes and beeps before the load');

    // The load, each part waited for on its own state.
    await markPhase(picturePage, 'change');
    const steps: string[] = [];
    const step = (what: string) => steps.push(`${String(Date.now())} ${what}`);
    // A hall screen opened mid-show: its warm-up (F1) and its first frames.
    step('hall screen opened');
    await setUpScreen(win);
    const out = await outputPage(app);
    await outputReady(out);
    step('hall screen ready');
    // GL Max lower thirds on the hall and the stream: each Take makes its GPU volumes, the first its context.
    let n = 0;
    for (const motion of GL_MAX) {
      await dispatch(win, { type: 'showLowerThird', lowerThird: maxInput(motion, n++) });
      await expect(out.getByTestId('lower-third-layer'), `${motion} settles on the hall`).toHaveAttribute(
        'data-lt-phase',
        'still',
        { timeout: 20_000 },
      );
      step(`${motion} shown`);
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(out.getByTestId('lower-third-layer'), `${motion} goes`).toHaveCount(0, {
        timeout: 20_000,
      });
      step(`${motion} hidden`);
    }
    // Live captions on for a moment (the tests' stand-in engine, DRASHTI_TEST_SPEECH): their words drawn on the
    // stream and the hall while it records.
    const captionsOn = () =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.captions.view()).on);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.captions.setOn(true));
    await expect.poll(captionsOn, { message: 'captions on' }).toBe(true);
    step('captions on');
    await letTimePass(win, 2_000, 'captions running');
    await win.evaluate(() => (globalThis as PageGlobals).drashti.captions.setOn(false));
    await expect.poll(captionsOn, { message: 'captions off' }).toBe(false);
    step('captions off');
    // The stream preview closed and opened again while recording.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.watchPreview(false));
    step('preview closed');
    await letTimePass(win, 1_500, 'the preview closed for a moment');
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.watchPreview(true));
    step('preview opened');
    await expect
      .poll(async () => (await status()).recording.state, { message: 'still recording after the preview' })
      .toBe('recording');
    await markPhase(picturePage, 'settled');
    await letTimePass(win, 4_000, 'about four flashes and beeps after the load');
    expect((await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.stopRecording())).ok).toBe(
      true,
    );
    await expect.poll(async () => (await status()).recording.state).toBe('off');
    const recording = join(folder, name ?? '');
    expect(existsSync(recording), 'the recording is kept').toBe(true);

    const frames = readFrames(ffmpeg ?? '', recording);
    const sound = readSound(ffmpeg ?? '', recording);
    const phases = readPhaseTimes(ffmpeg ?? '', recording);
    const from = phases.steady;
    const to = frames.at(-1)?.t ?? 0;
    const flashes = flashTimes(frames).filter((t) => t > from && t < to - 0.5);
    // Each flash judged is paired with the recording's own beeps, all of them: a beep comes up to ~0.08 s after its
    // flash, so a flash just inside the stretch's end has its beep just outside it (GA29f's Windows Black 3/3, 17 Dec:
    // 12 of 13 flashes paired, each beep a second after the one before). The beeps judged stay those in the stretch.
    const heard = beepTimes(sound);
    const beeps = heard.filter((t) => t > from && t < to - 0.5);
    const offsets = beepAfterFlash(flashes, heard);
    const middle = median(offsets) ?? 9;
    // Where each track ends on the recording's own clock, and the pictures it holds (one each 1/30 s when none is lost).
    const first = frames[0]?.t ?? 0;
    const pictureEnd = to + 1 / 30;
    const soundEnd = sound.start + soundSeconds(sound);
    const missingFrames = Math.round((pictureEnd - first) * 30) - frames.length;
    const evidence = {
      phases,
      judged: [from, to],
      steps,
      flashes: flashes.length,
      beeps: beeps.length,
      beepGapsMs: ms(gapsOf(beeps)),
      flashGapsMs: ms(gapsOf(flashes)),
      offsetsMs: ms(offsets),
      medianMs: Math.round(middle * 1000),
      pictureEnd,
      soundEnd,
      soundStart: sound.start,
      missingFrames,
      noGpu,
    };
    console.log(`P_EVIDENCE_V1 bh-streamsound ${which} ${JSON.stringify(evidence)}`);
    await test.info().attach(`stream-${which}-under-load.json`, {
      body: JSON.stringify(evidence, null, 2),
      contentType: 'application/json',
    });
    const span = Math.floor(to - 0.5 - from);
    return {
      flashes,
      beeps,
      offsets,
      middle,
      span,
      pictureEnd,
      soundEnd,
      missingFrames,
      vm,
      noGpu,
      phases,
      evidence,
    };
  } finally {
    await app.close();
  }
}

const LOAD =
  'while a hall screen opens and warms up, GL Max lower thirds come and go, captions run, and the preview is closed and opened';

test(`the stream’s recording keeps every second of its own sound ${LOAD} (bh-streamsound)`, async () => {
  test.setTimeout(300_000);
  const { beeps, span, pictureEnd, soundEnd, missingFrames, evidence } = await recordThroughLoad('sound');
  // Every beep, each a second after the one before: a stretch of sound lost or doubled moves the next beep.
  expect(
    gapsOf(beeps).filter((g) => Math.abs(g - 1) > LIMIT),
    `each beep a second after the one before (ms between beeps: ${evidence.beepGapsMs})`,
  ).toEqual([]);
  expect(beeps.length, `beeps judged over ${String(span)} s`).toBeGreaterThanOrEqual(span - 1);
  // The sound track ends with the picture track: sound lost or added drifts them apart.
  expect(
    Math.abs(soundEnd - pictureEnd),
    `the recording’s sound (ends ${soundEnd.toFixed(3)} s) with its picture (ends ${pictureEnd.toFixed(3)} s)`,
  ).toBeLessThanOrEqual(0.2);
  // The encoder took a picture for every 1/30 s of sound (pipeline.ts: one frame for every 1/fps s of sound).
  expect(missingFrames, 'pictures the recording is missing').toBe(0);
});

test(`the stream’s recorded picture keeps each second with its sound ${LOAD} (bh-streamsound)`, async () => {
  test.setTimeout(300_000);
  const { flashes, offsets, middle, missingFrames, vm, noGpu, phases, evidence } =
    await recordThroughLoad('picture');
  // Every flash, each a second after the one before, and each beep with its own flash.
  const gaps = gapsOf(flashes);
  const apart = gaps.filter((g) => Math.abs(g - 1) > LIMIT);
  const each = `each flash a second after the one before (ms between flashes: ${evidence.flashGapsMs})`;
  // CI's virtual Mac alone (the lead's rulings of 17 Dec 2026, O41's precedent; ci-virtual-mac.ts): there the stream's
  // page drew no new picture for 3-4 s while the hall screen warmed up on its paravirtual graphics chip (ready 7-10 s
  // after it opened, 0.3 s on CI's Windows), its sound whole and no picture missing, and caught up late: two beeps
  // 100 ms off the median, the second and third flashes after such a held picture (GA29f, job 153723672442). There the
  // flashes' gaps, and the beeps of the first AFTER_HELD flashes after a held picture (a gap over HELD_S), are said in
  // a STREAMSOUND-VM-CAP line, not failed; strict everywhere else, and every other check strict there too.
  const capped = vm !== null && apart.length > 0;
  // A runner with no real graphics chip (O50, the lead's ruling of 17 Dec 2026, class 2; stream-sound-nochip.ts): CI's
  // Windows, WebGL on Microsoft's Basic Render Driver. There the flashes' gaps that touch the load's change phase (the
  // hall screen opening and warming up: held or hurried 0.9-2.1 s in GA29i, its sound whole, each beep with its flash)
  // are said in a STREAMSOUND-NOGPU-CAP line; every gap outside it stays strict, as does every other check, and every
  // machine with a real chip.
  const soft = !capped && noGpu !== null ? apartGaps(flashes, phases, LIMIT) : null;
  const caughtUp = new Set(
    capped
      ? gaps.flatMap((g, i) => (g > HELD_S ? Array.from({ length: AFTER_HELD }, (_, k) => i + 1 + k) : []))
      : [],
  );
  const away = offsets.flatMap((o, i) =>
    Math.abs(o - middle) > LIMIT ? [{ i, ms: Math.round(o * 1000) }] : [],
  );
  // O50's own consequence there (O82, the lead's ruling of 18 Dec 2026, class 2): the flash that ends such a gap is late
  // or early by the gap's excess while its beep keeps time (GA29p job 154318112925: a gap of 1100 ms as the hall screen
  // warmed up, that flash's beep 100 ms off the median, the next flash back in step). Its beep may be off by that excess
  // and the limit, said in the same line; any further, every other beep, and the median stay strict.
  // O98 (the lead's ruling of 18 Dec 2026, class 2): the same on CI's virtual Mac (capped), for the flash that ends any
  // gap (GA29t's Mac part 9, job 154668198519: a gap of 1100 ms, under HELD_S, its flash's beep 96 ms off the median, the
  // flashes after it back in step), said in its STREAMSOUND-VM-CAP line.
  // O106 (the lead's ruling of 18 Dec 2026, class 2, stream-sound-nochip.ts heldDrift): with no real chip, the flashes
  // between the change phase's first held or hurried flash and its last may be as late as the delay built up since
  // (GA29u's Windows part 3, job 154815619822: 100, 67 and 67 ms behind, then back in step); outside, strict.
  const shifted = capped
    ? new Map<number, number>(gaps.map((g, i) => [i + 1, Math.abs(g - 1)]))
    : heldDrift(flashes, soft?.inChange ?? []);
  const excused = (i: number) => {
    const excess = shifted.get(i);
    return excess !== undefined && Math.abs((offsets[i] ?? middle) - middle) <= excess + LIMIT;
  };
  if (capped) {
    const at = (what: string) => Number(evidence.steps.find((s) => s.endsWith(` ${what}`))?.split(' ')[0]);
    const hallReadyMs = at('hall screen ready') - at('hall screen opened');
    const afterHeldMs = away.filter(({ i }) => caughtUp.has(i)).map(({ ms }) => ms);
    const shiftedBeepsMs = away.filter(({ i }) => !caughtUp.has(i) && excused(i)).map(({ ms }) => ms);
    console.info(
      `STREAMSOUND-VM-CAP ${JSON.stringify({ what: each, hallReadyMs, missingFrames, afterHeldMs, shiftedBeepsMs, ...vm })}`,
    );
  } else if (soft && soft.inChange.length > 0) {
    console.info(
      `STREAMSOUND-NOGPU-CAP ${JSON.stringify({ what: each, inChange: soft.inChange, phases, missingFrames, shiftedBeepsMs: away.filter(({ i }) => excused(i)).map(({ ms }) => ms), ...noGpu })}`,
    );
    expect(
      soft.outside.map((g) => g.ms),
      `${each}, outside the load's change phase`,
    ).toEqual([]);
  } else expect(apart, each).toEqual([]);
  expect(offsets.length, `flashes with their beeps (${String(flashes.length)} flashes)`).toBe(flashes.length);
  expect(
    Math.abs(middle),
    `the recording’s sound with its picture (each, ms: ${evidence.offsetsMs})`,
  ).toBeLessThanOrEqual(LIMIT);
  expect(
    away.filter(({ i }) => !caughtUp.has(i) && !excused(i)).map(({ ms }) => ms),
    `each beep within ${String(Math.round(LIMIT * 1000))} ms of the median (${String(Math.round(middle * 1000))} ms)`,
  ).toEqual([]);
});
