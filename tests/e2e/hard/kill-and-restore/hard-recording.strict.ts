import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { movedClockArgs, setClockBy } from '../../helpers/hard-clock';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../../helpers/helpers';
import { freePort, setUpStream, streamSoundPage } from '../../helpers/shows/stream-helpers';

/*
 * Record sound while the computer's clock is set (alpha.31, the hard clock tests): a katha being recorded, the clock put
 * an hour back and on again, a day, ten years. The file must hold every second of it, by a clock nobody can set, the
 * panel must say how long it has run, and nothing may warn or stop. The microphone is Chromium's stand-in, which beeps
 * evenly, so a hole is heard as two beeps too close together. Run by hand:
 *   node_modules/.bin/playwright test -c tests/settings/strict.playwright.config.ts a31-hard-recording
 * A31_OUT=<folder> keeps the recording and what was measured.
 */

const HOUR = 3_600_000;
const BYTES_PER_SECOND = 32_000;
const HEADER = 44;
/** One look at the file is at most this far from its sound: what waits for a whole second, and a busy computer. */
const LATE_S = 2;

/** When each beep of the stand-in microphone begins (ms from the file's start). */
function beeps(wave: Buffer): number[] {
  const PART = 160;
  const found: number[] = [];
  let quiet = 0;
  for (let i = HEADER; i + 2 * PART <= wave.length; i += 2 * PART) {
    let loudest = 0;
    for (let k = 0; k < PART; k++) loudest = Math.max(loudest, Math.abs(wave.readInt16LE(i + 2 * k)));
    if (loudest < 1000) quiet++;
    else {
      if (quiet > 5) found.push(((i - HEADER) / BYTES_PER_SECOND) * 1000);
      quiet = 0;
    }
  }
  return found;
}

test('a katha is recorded whole while the computer’s clock is set back and on', async () => {
  test.setTimeout(600_000);
  const out = process.env['A31_OUT'] ?? test.info().outputPath('kept');
  const folder = test.info().outputPath('recordings');
  for (const dir of [out, folder]) await mkdir(dir, { recursive: true });
  const { app }: { app: ElectronApplication } = await launchApp(
    { DRASHTI_TEST_FAKE_DEVICES: '1' },
    undefined,
    {},
    movedClockArgs(),
  );
  try {
    const win: Page = await operatorPage(app);
    await operatorReady(win);
    await setUpStream(app, win, await freePort(), folder);
    const status = () => win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status());
    expect(
      await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.startSoundRecording()),
    ).toMatchObject({ ok: true });
    await expect.poll(status, { timeout: 30_000 }).toMatchObject({
      recording: { state: 'recording', kind: 'sound' },
    });
    // The sound's own thread reads the time too, where no test can set it: its batches are given the time as it is set.
    await (
      await streamSoundPage(app)
    ).evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/unbound-method -- each port's own send, called with that port below
      const send = MessagePort.prototype.postMessage;
      MessagePort.prototype.postMessage = function (this: MessagePort, message: unknown, ...more: unknown[]) {
        const batch = message as { kind?: string; startAt: number; endAt: number } | null;
        const { hardClock } = globalThis as { hardClock?: { real: () => number } };
        const by = hardClock ? Date.now() - hardClock.real() : 0;
        const given =
          batch?.kind === 'pcm'
            ? { ...batch, startAt: batch.startAt + by, endAt: batch.endAt + by }
            : message;
        Reflect.apply(send, this, [given, ...more]);
      } as typeof send;
    });
    const written = async () => {
      const [file] = (await readdir(folder)).filter((f) => f.endsWith('.wav'));
      return file ? ((await stat(join(folder, file))).size - HEADER) / BYTES_PER_SECOND : 0;
    };
    await expect.poll(written, { timeout: 30_000 }).toBeGreaterThan(5);
    const [from, had] = [performance.now(), await written()];
    const passed = () => (performance.now() - from) / 1000;
    const wrong: string[] = [];
    const told: string[] = [];
    let by = 0;
    let next = 0;
    for (const [name, step] of [
      ['an hour back', -HOUR],
      ['an hour on', HOUR],
      ['a day on', 24 * HOUR],
      ['a day back', -24 * HOUR],
      ['ten years back', -3653 * 24 * HOUR],
      ['ten years on', 3653 * 24 * HOUR],
      ['40 seconds on', 40_000],
      ['40 seconds back', -40_000],
    ] as const) {
      by += step;
      await setClockBy(app, by);
      next += 8;
      await expect.poll(passed, { timeout: 60_000 }).toBeGreaterThan(next);
      const now = await status();
      const [length, there] = [passed(), (await written()) - had];
      const { state, warning, message, since } = now.recording;
      // The panel's own sum (StreamControls.tsx).
      const says = since === null ? NaN : ((await win.evaluate(() => Date.now())) - since) / 1000;
      const line = `${name}: ${there.toFixed(1)} s of ${length.toFixed(1)} s in the file; the panel says ${says.toFixed(1)} s; ${state}${warning ? `, ${warning}` : ''}${message ? `, ${message}` : ''}`;
      told.push(line);
      if (
        state !== 'recording' ||
        warning !== null ||
        message !== null ||
        Math.abs(there - length) > LATE_S ||
        Math.abs(says - had - length) > LATE_S + 1
      )
        wrong.push(line);
    }
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.stopRecording());
    await expect.poll(status, { timeout: 20_000 }).toMatchObject({ recording: { state: 'off' } });
    const files = (await readdir(folder)).filter((f) => f.endsWith('.wav'));
    const wave = await readFile(join(folder, files[0] ?? ''));
    const at = beeps(wave);
    const apart = at.slice(1).map((ms, i) => ms - (at[i] ?? 0));
    const usual = [...apart].sort((a, b) => a - b)[Math.floor(apart.length / 2)] ?? 0;
    const holes = apart.flatMap((ms, i) =>
      Math.abs(ms - usual) > 60 ? [`${ms.toFixed(0)} ms at ${((at[i] ?? 0) / 1000).toFixed(1)} s`] : [],
    );
    told.push(
      `${String(at.length)} beeps, ${usual.toFixed(0)} ms apart; not so: ${holes.join(', ') || 'none'}`,
    );
    await writeFile(join(out, 'recording.txt'), `${told.join('\n')}\n`);
    await writeFile(join(out, 'recording.wav'), wave);
    expect(wrong, told.join('\n')).toEqual([]);
    expect(files, 'one file').toHaveLength(1);
    expect(wave.readUInt32LE(40), 'its header says its whole length').toBe(wave.length - HEADER);
  } finally {
    await app.close();
  }
});
