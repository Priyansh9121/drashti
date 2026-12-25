import { writeFileSync } from 'node:fs';
import type { BrowserWindow } from 'electron';
import { expect, type Page, test } from '@playwright/test';
import type { StreamProfileInput } from '../../../src/shared/stream/stream';
import { allowTestTime, STRICT, vmCapTimed, type Waits, waitsFor } from '../helpers/ci-virtual-mac';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { logLines } from '../helpers/log-lines';
import { streamPage, streamSoundPage } from '../helpers/shows/stream-helpers';

/*
 * The stream's picture page and sound page share one session (stream-session.ts), and each is given only what its role
 * asks for (program-window.ts, P02). A screen, a window or a tab asked of getUserMedia (chromeMediaSource), not of
 * getDisplayMedia, names no device, as the picture page's own capture does, so the request rule alone cannot tell them
 * apart (S28; hardening's p02-empty-media residual). Three layers answer it:
 * - A: each page's guard refuses every such ask, the older ways of asking too (preload/capture-guard.ts); on the sound
 *   page, the computer's sound or a tab's asked alone, which ended the page's renderer before Main was asked (lead
 *   09:06; seen on Windows and macOS);
 * - 2b: Main refuses the picture page's media while it has a frame of its own, so a getUserMedia borrowed from one
 *   reaches nothing; the sound page is refused every ask that names no device (stream-sound-window.ts);
 * - B: a grant naming no device that the picture page's own capture does not use within 500 ms starts it again.
 * While the sound page has the microphone open, the picture page still names no microphone (S30; train-security N2).
 * Each answer is "given", the name of its refusal, or "crashed: …" when the page's renderer ended instead. B's test
 * only makes its ask and reads the page's own answer after, so no call of the test's spans B's restart (the lead 10:3x);
 * there a renderer that ended is known by the page's 'crash' event alone.
 * macOS asks its own permission before any screen is captured, so only Windows measures S28.
 */

const FAKE = { DRASHTI_TEST_FAKE_DEVICES: '1' };
const STARTED_AGAIN = 'Stream capture asked as a device: the stream page started again (S28)';

const status = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status());

/** The first fake camera and microphone for the profile in use (as stream-program.spec.ts chooses them). */
async function useFakeInputs(win: Page): Promise<{ microphoneId: string }> {
  await expect
    .poll(async () => {
      const s = await status(win);
      return s.inputs.cameras.length > 0 && s.inputs.microphones.length > 0;
    })
    .toBe(true);
  return win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const s = await d.stream.status();
    const { profiles, activeId } = await d.stream.profiles();
    const p = profiles.find((x) => x.id === activeId);
    const microphone = s.inputs.microphones[0];
    if (!p || !microphone) throw new Error('no profile or no generated microphone');
    const input: StreamProfileInput = {
      name: p.name,
      url: p.url,
      preset: p.preset,
      camera: s.inputs.cameras[0] ?? null,
      sound: microphone,
      soundDelayMs: 0,
      mixOwnSound: false,
    };
    const saved = await d.stream.saveProfile(p.id, input);
    if (!saved.ok) throw new Error(saved.message);
    return { microphoneId: microphone.id };
  });
}

/** What a page answered, or that its renderer ended instead ("crashed: …", a failure of its own). */
const answered = <T>(asking: Promise<T>): Promise<T | string> =>
  asking.catch(
    (error: unknown) => `crashed: ${(error instanceof Error ? error.message : String(error)).split('\n')[0]}`,
  );

/** A wait timed: said in a STREAM-CAPTURES-VM-CAP line past its strict bound on CI's virtual Mac (O56). */
const timed = vmCapTimed('STREAM-CAPTURES-VM-CAP');

/** What the stream's page was doing as its camera came, or did not (CI's virtual Mac alone); never throws. */
async function vmDetail(
  app: Awaited<ReturnType<typeof launchApp>>['app'],
  program: Page,
  asked: number,
  vm: NonNullable<Waits['vm']>,
): Promise<Record<string, unknown>> {
  const cameraOnMs = Date.now() - asked;
  const camera = await program
    .getByTestId('program-root')
    .getAttribute('data-camera', { timeout: 1000 })
    .catch(() => 'unread');
  const warmUp = await program
    .getByTestId('program-root')
    .getAttribute('data-warm-up', { timeout: 1000 })
    .catch(() => 'unread');
  const startedAgain = await app
    .evaluate(({ app: electron }) => electron.getPath('userData'))
    .then((userData) => logLines(userData).filter((line) => line.includes(STARTED_AGAIN)).length)
    .catch(() => 'unread');
  return { cameraOnMs, camera, warmUp, startedAgain, ...vm };
}

/** The stream open, its picture page showing the fake camera; the operator window and the picture page. */
async function openStream(app: Awaited<ReturnType<typeof launchApp>>['app']) {
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.getByTestId('open-stream').click();
  const program = await streamPage(app);
  const { microphoneId } = await useFakeInputs(win);
  // The fake camera's getUserMedia answered (program/camera.ts: 'starting' until then). On CI's virtual Mac alone (O56,
  // the lead's ruling of 17 Dec 2026, class 2, O40/O41's shape: ci-virtual-mac.ts), the just-opened stream page there
  // took past 20 s (GA29i Mac 4/5, passed on retry; this spec's whole test 9.5-38.2 s on CI): its allowance, said in a
  // STREAM-CAPTURES-VM-CAP line past 20 s. Strict everywhere else, as before.
  const waits = await waitsFor(win);
  // Its test's time grown by this wait's own extra there (40 s: drawMs 60 s for 20; allowTestTime counts a ready
  // wait's 30 s, so two), so a slow camera meets this wait, said in its line, never the test's 90 s (sc-warm-2).
  allowTestTime('STREAM-CAPTURES-VM-CAP', waits, 2);
  const asked = Date.now();
  try {
    await timed(waits, "the stream page's camera on", STRICT.drawMs, () =>
      expect(program.getByTestId('program-root')).toHaveAttribute('data-camera', 'on', {
        timeout: waits.drawMs,
      }),
    );
  } finally {
    // There alone, every time, and when even its allowance ran out: how long it took, the page's warm-up then, and how
    // often S28 B started the page again (OWN_PICTURE_WITHIN_MS, measured on Windows only), so a slow VM's warm-up
    // and a B restart are told apart (sc-warm-2).
    if (waits.vm)
      console.info(
        `STREAM-CAPTURES-VM-DETAIL ${JSON.stringify(await vmDetail(app, program, asked, waits.vm))}`,
      );
  }
  return { win, program, microphoneId };
}

/**
 * A screen, a window's or a tab's capture asked as a device would be (the picture page), or the computer's sound or a
 * tab's alone (the sound page): what the page is given, or why not.
 */
const askForCaptures = (page: Page, picture: boolean) =>
  page.evaluate(async (picture) => {
    const ask = (source: 'desktop' | 'tab', sound: boolean) =>
      navigator.mediaDevices
        .getUserMedia(
          (picture
            ? {
                video: { mandatory: { chromeMediaSource: source } },
                audio: sound ? { mandatory: { chromeMediaSource: source } } : false,
              }
            : { audio: { mandatory: { chromeMediaSource: source } } }) as unknown as MediaStreamConstraints,
        )
        .then(
          (stream) => {
            for (const t of stream.getTracks()) t.stop();
            return 'given';
          },
          (error: unknown) => (error instanceof DOMException ? error.name : 'refused'),
        );
    return picture
      ? {
          screen: await ask('desktop', false),
          screenAndSound: await ask('desktop', true),
          tab: await ask('tab', false),
        }
      : { computerSound: await ask('desktop', true), tabSound: await ask('tab', true) };
  }, picture);

/** A screen (the picture page) or the computer's sound (the sound page) asked through the older ways of asking. */
const askTheOlderWays = (page: Page, picture: boolean) =>
  page.evaluate(async (picture) => {
    const ask = (name: 'getUserMedia' | 'webkitGetUserMedia') =>
      new Promise<string>((resolve) => {
        const older = (navigator as unknown as Record<string, unknown>)[name];
        if (typeof older !== 'function') {
          resolve('none');
          return;
        }
        try {
          (
            older as (asked: unknown, given: (s: MediaStream) => void, refused: (e: unknown) => void) => void
          ).call(
            navigator,
            picture
              ? { video: { mandatory: { chromeMediaSource: 'desktop' } } }
              : { audio: { mandatory: { chromeMediaSource: 'desktop' } } },
            (stream) => {
              for (const t of stream.getTracks()) t.stop();
              resolve('given');
            },
            (error) => {
              resolve(error instanceof DOMException ? error.name : 'refused');
            },
          );
        } catch (error: unknown) {
          resolve(error instanceof Error ? error.name : 'threw');
        }
      });
    return { getUserMedia: await ask('getUserMedia'), webkitGetUserMedia: await ask('webkitGetUserMedia') };
  }, picture);

/**
 * A screen asked through getUserMedia borrowed from an about:blank frame of the page and called on the page's own
 * mediaDevices (S28 2b, lead 21:57), with the frame still there or after it was taken away: on either page, the same
 * ask; or, once, the computer's sound alone (the lead 09:2x). What is given is kept (on `globalThis.borrowedForTest`),
 * as a page's script would keep it.
 */
const borrowedAsk = (page: Page, detach: boolean, computerSoundAlone = false) =>
  page.evaluate(
    async ({ detach, computerSoundAlone }) => {
      const frame = document.createElement('iframe');
      document.body.append(frame);
      const other = frame.contentWindow as (Window & typeof globalThis) | null;
      if (!other) {
        frame.remove();
        return 'no frame';
      }
      // Taken by its descriptor, as a page's script could, so it is never read as a bound method.
      const borrowed = Object.getOwnPropertyDescriptor(other.MediaDevices.prototype, 'getUserMedia')
        ?.value as (this: MediaDevices, constraints: MediaStreamConstraints) => Promise<MediaStream>;
      if (detach) frame.remove();
      try {
        const stream = await borrowed.call(
          navigator.mediaDevices,
          (computerSoundAlone
            ? { audio: { mandatory: { chromeMediaSource: 'desktop' } } }
            : {
                video: { mandatory: { chromeMediaSource: 'desktop' } },
              }) as unknown as MediaStreamConstraints,
        );
        (globalThis as { borrowedForTest?: MediaStream }).borrowedForTest = stream;
        return 'given';
      } catch (error: unknown) {
        const { name } = (error ?? {}) as { name?: unknown };
        return typeof name === 'string' ? name : 'refused';
      } finally {
        frame.remove();
      }
    },
    { detach, computerSoundAlone },
  );

/**
 * The borrowed ask after its frame was taken away (S28 B), only made: nothing waits for it, so B's restart, 500 ms after
 * Main's grant, never lands inside a call of the test's own (the Mac VM's race, the lead 10:2x–10:3x). When it settles,
 * the page keeps its answer on `globalThis.borrowedAnswerForTest` ("given", what is given kept as `borrowedForTest`, or
 * the refusal's name); `settleAfterMs` holds a given capture back that long first, in the page's script alone.
 */
const startBorrowedAsk = (page: Page, settleAfterMs: number) =>
  page.evaluate((settleAfterMs) => {
    const kept = globalThis as { borrowedForTest?: MediaStream; borrowedAnswerForTest?: string };
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const other = frame.contentWindow as (Window & typeof globalThis) | null;
    if (!other) {
      frame.remove();
      return 'no frame';
    }
    const borrowed = Object.getOwnPropertyDescriptor(other.MediaDevices.prototype, 'getUserMedia')?.value as (
      this: MediaDevices,
      constraints: MediaStreamConstraints,
    ) => Promise<MediaStream>;
    frame.remove();
    void borrowed
      .call(navigator.mediaDevices, {
        video: { mandatory: { chromeMediaSource: 'desktop' } },
      } as unknown as MediaStreamConstraints)
      .then(
        (stream) => {
          // Kept `settleAfterMs` later, as a capture slow to start would be: the page's own scheduled keep, which
          // nothing waits for (no sleep of the test's; the test waits for a condition below).
          setTimeout(() => {
            kept.borrowedForTest = stream;
            kept.borrowedAnswerForTest = 'given';
            console.info(`S28-B-ANSWER ${kept.borrowedAnswerForTest}`);
          }, settleAfterMs);
        },
        (error: unknown) => {
          const { name } = (error ?? {}) as { name?: unknown };
          kept.borrowedAnswerForTest = typeof name === 'string' ? name : 'refused';
          console.info(`S28-B-ANSWER ${kept.borrowedAnswerForTest}`);
        },
      );
    return 'asked';
  }, settleAfterMs);

test('the stream’s picture page is never given a screen, a window or a tab asked as a device, the older ways and a borrowed getUserMedia too, and names no microphone the sound page has open', async () => {
  const { app } = await launchApp(FAKE);
  try {
    const { program, microphoneId } = await openStream(app);

    // The sound page holds the microphone open, as it does on air.
    const sound = await streamSoundPage(app);
    const opened = await sound.evaluate(async (id) => {
      const held = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: id } } });
      (globalThis as { heldForTest?: MediaStream }).heldForTest = held;
      return held.getAudioTracks().length;
    }, microphoneId);
    expect(opened, 'the sound page opens the microphone').toBe(1);

    const named = await program.evaluate(async () =>
      (await navigator.mediaDevices.enumerateDevices())
        .filter((d) => d.kind === 'audioinput')
        .map((d) => d.label)
        .filter((label) => label !== ''),
    );
    expect(named, 'the picture page names no microphone (S30)').toEqual([]);

    const asked = await answered(askForCaptures(program, true));
    const older = await answered(askTheOlderWays(program, true));
    const attached = await answered(borrowedAsk(program, false));
    process.stdout.write(
      `S28: asks ${JSON.stringify(asked)}, older ${JSON.stringify(older)}, borrowed with its frame ${attached}\n`,
    );
    expect(typeof asked, `the picture page answers: ${JSON.stringify(asked)}`).toBe('object');
    expect(typeof older, `the picture page answers the older ways: ${JSON.stringify(older)}`).toBe('object');
    for (const [what, answer] of Object.entries(asked))
      expect.soft(answer, `the picture page is not given a ${what} (S28 A)`).not.toBe('given');
    for (const [what, answer] of Object.entries(older))
      expect.soft(answer, `navigator.${what} gives no screen (S28 A)`).not.toBe('given');
    expect
      .soft(attached, 'a getUserMedia borrowed from a frame of the page gives no screen (S28 2b)')
      .not.toMatch(/^(given|crashed)/u);

    await sound.evaluate(() => {
      for (const t of (globalThis as { heldForTest?: MediaStream }).heldForTest?.getTracks() ?? []) t.stop();
    });
  } finally {
    await app.close();
  }
});

/** Test 2 twice: as the page asks, and with a given capture held back 1,500 ms before the page keeps it, as a capture slow
 * to start would be: the Mac VM's race made on purpose on every system (the lead 10:2x–10:3x). */
const SETTLE: readonly (readonly [number, string])[] = [
  [0, ''],
  [1_500, ', its capture slow to start (the lead 10:3x)'],
];

for (const [settleAfterMs, slow] of SETTLE)
  test(`a getUserMedia borrowed from a frame the page took away: refused, or the page starts again within the window, its own picture back (S28 B)${slow}`, async () => {
    const { app, userData } = await launchApp(FAKE);
    try {
      const { program } = await openStream(app);
      // A renderer that ends is known by the page's own event, never by a message (the lead 10:3x (a)).
      const crashes: number[] = [];
      program.on('crash', () => {
        crashes.push(Date.now());
      });
      await program.evaluate(() => {
        (globalThis as { beforeForTest?: true }).beforeForTest = true;
      });
      const native = await app.browserWindow(program);
      await native.evaluate((window: BrowserWindow) => {
        const receipt: {
          navigations: { at: number; url: string }[];
          answers: { at: number; name: string }[];
          initialUrl: string;
        } = {
          navigations: [],
          answers: [],
          initialUrl: window.webContents.getURL(),
        };
        (window as BrowserWindow & { s28BorrowedReceipt?: typeof receipt }).s28BorrowedReceipt = receipt;
        // did-navigate is a committed main-frame document navigation, not an in-page URL change.
        window.webContents.on('did-navigate', (_event, url) =>
          receipt.navigations.push({ at: Date.now(), url }),
        );
        window.webContents.on('console-message', (details) => {
          if (details.message.startsWith('S28-B-ANSWER '))
            receipt.answers.push({ at: Date.now(), name: details.message.slice('S28-B-ANSWER '.length) });
        });
      });
      const asked = Date.now();
      expect(await startBorrowedAsk(program, settleAfterMs), 'the ask is made').toBe('asked');
      // Main observes the actual committed replacement document, or the named answer of the real borrowed ask.
      // Neither observation waits for JavaScript in the page whose context is being replaced.
      const last: { before: boolean; answer: string | null } = { before: true, answer: null };
      await expect
        .poll(
          async () => {
            if (crashes.length > 0)
              return `crashed: the picture page’s renderer ended (${String(crashes.length)})`;
            // A renderer evaluate can wait across its real reload and exhaust the 10 s while Main has
            // already restarted it. Observe the actual committed document/refusal from Main instead.
            const receipt = await native.evaluate(
              (window: BrowserWindow) =>
                (
                  window as BrowserWindow & {
                    s28BorrowedReceipt?: {
                      navigations: { at: number; url: string }[];
                      answers: { at: number; name: string }[];
                      initialUrl: string;
                    };
                  }
                ).s28BorrowedReceipt,
            );
            if (!receipt) throw new Error('No native S28 receipt');
            if (
              receipt.navigations.some(
                (navigation) =>
                  navigation.at >= asked &&
                  navigation.at - asked <= 10_000 &&
                  navigation.url === receipt.initialUrl,
              )
            )
              last.before = false;
            last.answer =
              receipt.answers.filter((answer) => answer.at >= asked && answer.at - asked <= 10_000).at(-1)
                ?.name ?? null;
            if (!last.before) return 'started again';
            if (last.answer !== null && last.answer !== 'given') return `refused: ${last.answer}`;
            return `not yet: ${JSON.stringify(last)}`;
          },
          { message: 'refused, or the stream page starts again (S28 B)', timeout: 10_000 },
        )
        .toMatch(/^(started again|refused: )/u);
      const receipt = await native.evaluate(
        (window: BrowserWindow) =>
          (window as BrowserWindow & { s28BorrowedReceipt?: unknown }).s28BorrowedReceipt,
      );
      const nativeEvidence = JSON.stringify({ asked, receipt, last }, null, 2);
      writeFileSync(test.info().outputPath('s28-native-navigation.json'), nativeEvidence);
      await test.info().attach('s28-native-navigation', {
        body: nativeEvidence,
        contentType: 'application/json',
      });
      const lines = logLines(userData).filter((line) => line.includes(STARTED_AGAIN));
      if (!last.before) {
        // B: the grant no capture of the page's own picture used started the page again, ending what it held.
        process.stdout.write(`S28: the page started again after ${String(Date.now() - asked)} ms${slow}\n`);
        expect(lines, 'once, logged').toHaveLength(1);
        expect(
          await program.evaluate(() => (globalThis as { beforeForTest?: true }).beforeForTest === true),
          'the committed new document did not retain the old context flag',
        ).toBe(false);
        await expect(program.getByTestId('program-root')).toHaveAttribute('data-camera', 'on');
      } else {
        process.stdout.write(`S28: borrowed after its frame was taken away ${String(last.answer)}${slow}\n`);
        expect(last.answer, 'refused by name').toMatch(/^[A-Z][A-Za-z]*Error$/u);
        expect(lines, 'a refused ask never starts the page again').toEqual([]);
      }
      const held = await program.evaluate(() =>
        (globalThis as { borrowedForTest?: MediaStream }).borrowedForTest
          ?.getTracks()
          .map((t) => t.readyState),
      );
      expect(held, 'the page holds no screen asked as a device').toBeUndefined();
      expect(crashes, 'the picture page’s renderer never ended').toEqual([]);
    } finally {
      await app.close();
    }
  });

test('the stream’s sound page is never given the computer’s sound or a tab’s asked as a device, the older ways and a borrowed getUserMedia too, and its renderer goes on (S28 A, lead 09:06)', async () => {
  const { app } = await launchApp(FAKE);
  try {
    await openStream(app);
    const sound = await streamSoundPage(app);
    const asked = await answered(askForCaptures(sound, false));
    const older = await answered(askTheOlderWays(sound, false));
    const attached = await answered(borrowedAsk(sound, false));
    const detached = await answered(borrowedAsk(sound, true));
    process.stdout.write(
      `S28 sound page: asks ${JSON.stringify(asked)}, older ${JSON.stringify(older)}, borrowed with its frame ${attached}, after its frame was taken away ${detached}\n`,
    );
    expect(typeof asked, `the sound page answers: ${JSON.stringify(asked)}`).toBe('object');
    expect(typeof older, `the sound page answers the older ways: ${JSON.stringify(older)}`).toBe('object');
    for (const [what, answer] of Object.entries(asked))
      expect.soft(answer, `the sound page is not given the ${what} (S28 A)`).not.toBe('given');
    for (const [what, answer] of Object.entries(older))
      expect
        .soft(answer, `navigator.${what} gives the sound page no computer’s sound (S28 A)`)
        .not.toBe('given');
    for (const [what, answer] of [
      ['with its frame', attached],
      ['after its frame was taken away', detached],
    ])
      expect
        .soft(answer, `a borrowed getUserMedia gives the sound page no screen, ${what}`)
        .not.toMatch(/^(given|crashed)/u);
    const held = await answered(
      sound.evaluate(() => (globalThis as { borrowedForTest?: MediaStream }).borrowedForTest === undefined),
    );
    expect(held, 'the sound page is still there and holds no screen').toBe(true);

    // The one ask the guard cannot reach (the lead 09:2x): the computer's sound alone through a borrowed getUserMedia,
    // which ended the page's renderer before Main was asked when the page asked it itself. Last, so its answer
    // disturbs no other step: refused or "crashed: …", never given.
    const soundAlone = await answered(borrowedAsk(sound, false, true));
    process.stdout.write(
      `S28 sound page: the computer’s sound alone, borrowed with its frame: ${soundAlone}\n`,
    );
    expect(soundAlone, 'a borrowed getUserMedia never gives the sound page the computer’s sound').not.toBe(
      'given',
    );
  } finally {
    await app.close();
  }
});
