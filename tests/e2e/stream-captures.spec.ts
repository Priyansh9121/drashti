import { expect, type Page, test } from '@playwright/test';
import type { StreamProfileInput } from '../../src/shared/stream';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { streamPage, streamSoundPage } from './stream-helpers';

/*
 * The stream's picture page and sound page share one session (stream-session.ts), and each is given only what its role
 * asks for (program-window.ts, P02). Two leftovers of that rule, measured here (secfix27, S28 and S30, alpha.27):
 * - A screen, a window or a tab asked of getUserMedia (chromeMediaSource), not of getDisplayMedia, names no device, as
 *   the picture page's own capture does, so the request rule cannot tell them apart. Neither page is ever given one
 *   (S28; hardening's p02-empty-media residual).
 * - While the sound page has the microphone open, the picture page still names no microphone (S30; train-security N2).
 * macOS asks its own permission before any screen is captured, so only Windows measures S28.
 */

const FAKE = { DRASHTI_TEST_FAKE_DEVICES: '1' };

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

/** Which of the older ways of asking for a device the page has (S28 A, lead 21:47: "say which"). */
const olderAsks = (page: Page) =>
  page.evaluate(() => {
    const n = navigator as unknown as { getUserMedia?: unknown; webkitGetUserMedia?: unknown };
    return {
      getUserMedia: typeof n.getUserMedia,
      webkitGetUserMedia: typeof n.webkitGetUserMedia,
      onNavigatorPrototype: ['getUserMedia', 'webkitGetUserMedia'].filter((k) => k in Navigator.prototype),
    };
  });

/**
 * A screen asked through getUserMedia borrowed from an about:blank frame of the page, called on the page's own
 * mediaDevices (S28 2b, lead 21:57): with the frame still there, or after it was taken away. What the page is given.
 */
const borrowedAsk = (page: Page, detach: boolean) =>
  page.evaluate(async (detach) => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const other = frame.contentWindow as (Window & typeof globalThis) | null;
    if (!other) {
      frame.remove();
      return 'no frame';
    }
    // Taken by its descriptor, as a page's script could, so it is never read as a bound method.
    const borrowed = Object.getOwnPropertyDescriptor(other.MediaDevices.prototype, 'getUserMedia')?.value as (
      this: MediaDevices,
      constraints: MediaStreamConstraints,
    ) => Promise<MediaStream>;
    if (detach) frame.remove();
    try {
      const stream = await borrowed.call(navigator.mediaDevices, {
        video: { mandatory: { chromeMediaSource: 'desktop' } },
      } as unknown as MediaStreamConstraints);
      for (const t of stream.getTracks()) t.stop();
      return 'given';
    } catch (error: unknown) {
      const { name } = (error ?? {}) as { name?: unknown };
      return typeof name === 'string' ? name : 'refused';
    } finally {
      frame.remove();
    }
  }, detach);

/** A screen, a window's or a tab's capture asked as a device would be: what the page is given, or why not. */
const askForCaptures = (page: Page, picture: boolean) =>
  page.evaluate(async (picture) => {
    const ask = (source: 'desktop' | 'tab', sound: boolean) =>
      navigator.mediaDevices
        .getUserMedia({
          video: picture ? { mandatory: { chromeMediaSource: source } } : false,
          audio: sound ? { mandatory: { chromeMediaSource: source } } : false,
        } as unknown as MediaStreamConstraints)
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

test('the stream’s pages are never given a screen, a window or a tab asked as a device, and the picture page names no microphone the sound page has open', async () => {
  const { app } = await launchApp(FAKE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.getByTestId('open-stream').click();
    const program = await streamPage(app);
    const { microphoneId } = await useFakeInputs(win);
    await expect(program.getByTestId('program-root')).toHaveAttribute('data-camera', 'on');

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

    // S28 measurement (secfix27 s28gap, never merged): every ask is answered and printed, so all five show.
    process.stdout.write(`S28 older asks: picture ${JSON.stringify(await olderAsks(program))}\n`);
    process.stdout.write(`S28 older asks: sound ${JSON.stringify(await olderAsks(sound))}\n`);
    const picture = await askForCaptures(program, true);
    process.stdout.write(`S28 asks: picture ${JSON.stringify(picture)}\n`);
    const heard = await askForCaptures(sound, false);
    process.stdout.write(`S28 asks: sound ${JSON.stringify(heard)}\n`);
    const attached = await borrowedAsk(program, false);
    const detached = await borrowedAsk(program, true);
    process.stdout.write(`S28 borrowed: attached ${attached}, detached ${detached}\n`);
    for (const [what, answer] of Object.entries(picture))
      expect.soft(answer, `the picture page is not given a ${what} (S28)`).not.toBe('given');
    for (const [what, answer] of Object.entries(heard))
      expect.soft(answer, `the sound page is not given the ${what} (S28)`).not.toBe('given');

    await sound.evaluate(() => {
      for (const t of (globalThis as { heldForTest?: MediaStream }).heldForTest?.getTracks() ?? []) t.stop();
    });
  } finally {
    await app.close();
  }
});
