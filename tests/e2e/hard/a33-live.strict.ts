import { expect, type Page, test } from '@playwright/test';
import type { EngineCommand } from '../../../src/shared/engine/commands';
import { letTimePass, type PageGlobals } from '../helpers/helpers';
import { makeSlides } from '../helpers/shows/placeholder-slides';
import { dispatch, snapshot } from '../helpers/seeing/time-bar-helpers';
import { cueReady, setupVideoCue } from '../helpers/shows/video-cue-helpers';

/*
 * What is live, and the presses that change it (alpha.33, hard testing): a video cued while the camera still fades in,
 * and presses 50 ms apart from the keyboard and others at once, while videos load and pictures dissolve. After each run
 * of them LIVE, the hall and the stream draw what the engine has, and nothing else. Placeholder words and generated
 * media only.
 */

const PLACES = [
  ['LIVE', '[data-testid="live-preview"]'],
  ['the hall', 'body'],
  ['the stream', 'body'],
] as const;

/** Every background a page draws now, by its slot (background-slots.ts slotKey), whole or part-way through a fade. */
const drawn = (page: Page, scope: string) =>
  page.evaluate((scope) => {
    const root = document.querySelector(scope);
    return [...(root?.querySelectorAll<HTMLElement>('[data-bg-slot]') ?? [])]
      .filter((el) => {
        const place = el.closest<HTMLElement>('[data-bg-wrap]');
        return (
          Number(getComputedStyle(el).opacity) > 0.01 &&
          (place === null || Number(getComputedStyle(place).opacity) > 0.01)
        );
      })
      .map((el) => el.dataset['bgSlot'] ?? '?');
  }, scope);

/** The background the engine has live, by the same slot. */
async function meant(win: Page): Promise<string[]> {
  const bg = (await snapshot(win)).layers.background;
  if (bg?.kind === 'media') return [`${bg.mediaId}@${String(bg.startedAt)}`];
  return bg?.kind === 'input' ? [`input:${bg.inputId}@${String(bg.startedAt)}`] : [];
}

const addCamera = (win: Page) =>
  win.evaluate(async () => {
    const added = await (globalThis as PageGlobals).drashti.videoInputs.add({
      name: 'Placeholder camera',
      device: 'fake_device_0',
      fit: 'fit',
    });
    if (!added.ok) throw new Error(added.message);
    return added.view.inputs[0]?.id ?? '';
  });

test('a video cued while the camera still fades in is never seen before its Go', async () => {
  test.setTimeout(180_000);
  const { app, win, hall, stream, ids } = await setupVideoCue();
  const pages = [win, hall, stream];
  try {
    const inputId = await addCamera(win);
    // Opened once first, so the camera is quick to come after that, as it is in a sabha.
    await dispatch(win, { type: 'showInput', inputId });
    await expect.poll(() => drawn(hall, 'body'), { timeout: 30_000 }).toEqual(await meant(win));
    let raced = 0;
    for (let round = 0; round < 6; round++) {
      await dispatch(win, { type: 'clearAll' });
      await expect.poll(() => drawn(hall, 'body')).toEqual([]);
      await dispatch(win, { type: 'showInput', inputId });
      const camera = await meant(win);
      await expect.poll(() => drawn(hall, 'body'), { intervals: [10] }).toEqual(camera);
      await dispatch(win, { type: 'cueVideo', mediaId: ids[round % 2] ?? '' });
      await expect
        .poll(async () => (await snapshot(win)).videoCue?.ready.length ?? 0, { intervals: [20] })
        .toBeGreaterThan(0);
      if (await hall.evaluate(() => document.querySelector('[data-fading="true"]') !== null)) raced += 1;
      // The camera's fade takes one second: over on every page by then.
      await expect
        .poll(() => hall.evaluate(() => document.querySelector('[data-fading="true"]') === null))
        .toBe(true);
      await letTimePass(hall, 300, 'the page draws what the end of the fade left');
      for (const [i, [name, scope]] of PLACES.entries()) {
        const page = pages[i];
        // A cued video waits at an opacity nobody sees (cue-presentation.ts), so it is none of these.
        if (page) expect(await drawn(page, scope), `${name}, round ${String(round)}`).toEqual(camera);
      }
      await dispatch(win, { type: 'cancelVideoCue' });
    }
    expect(raced, 'rounds with the cued video ready while the camera still faded in').toBeGreaterThan(0);
  } finally {
    await app.close();
  }
});

test('Go and what takes it back in the same moment, nothing up before: the video never comes', async () => {
  test.setTimeout(180_000);
  const { app, win, hall, stream, ids } = await setupVideoCue();
  const pages = [win, hall, stream];
  try {
    const takeBacks: EngineCommand[] = [
      { type: 'oops' },
      { type: 'clearAll' },
      { type: 'clearLayer', layer: 'background' },
      { type: 'setBlackout', on: true },
    ];
    for (const [round, back] of takeBacks.entries()) {
      await dispatch(win, { type: 'cueVideo', mediaId: ids[round % 2] ?? '' });
      await cueReady(win);
      const cueId = (await snapshot(win)).videoCue?.id ?? '';
      // Both sent in one turn, so the second comes well inside Go's lead (video-cue.ts VIDEO_GO_LEAD_MS).
      const replies = await win.evaluate(
        ({ cueId, back }) => {
          const { engine } = (globalThis as PageGlobals).drashti;
          return Promise.all([engine.dispatch({ type: 'goVideoCue', cueId }), engine.dispatch(back)]);
        },
        { cueId, back },
      );
      expect(replies.map((r) => r.ok)).toEqual([true, true]);
      await dispatch(win, { type: 'setBlackout', on: false });
      expect(await meant(win), `nothing is live after ${back.type}`).toEqual([]);
      await letTimePass(hall, 1000, 'Go’s moment, 120 ms on, is long over on every page');
      for (const [i, [name, scope]] of PLACES.entries()) {
        const page = pages[i];
        if (page) expect(await drawn(page, scope), `${name}, after ${back.type}`).toEqual([]);
      }
    }
  } finally {
    await app.close();
  }
});

test('presses 50 ms apart from the keyboard and others at once: every page ends on what the engine has', async () => {
  test.setTimeout(420_000);
  const { app, win, hall, stream, ids } = await setupVideoCue();
  const pages = [win, hall, stream];
  const [red = '', blue = ''] = ids;
  try {
    const inputId = await addCamera(win);
    const words = await makeSlides(
      win,
      'Placeholder words',
      Array.from({ length: 6 }, (_, i) => ({ words: `Placeholder ${String(i + 1)}`, background: '#102040' })),
      { kind: 'dissolve', durationMs: 600 },
    );
    const video = (mediaId: string): EngineCommand => ({
      type: 'setBackground',
      background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
    });
    const presses: (() => Promise<unknown>)[] = [
      ...[red, blue, red].map((id) => () => dispatch(win, video(id))),
      () => dispatch(win, { type: 'toggleInput', inputId }),
      () => dispatch(win, { type: 'goLive', presentationId: words, slideIndex: 2 }),
      () => dispatch(win, { type: 'next' }),
      () => dispatch(win, { type: 'back' }),
      () => dispatch(win, { type: 'oops' }),
      () => dispatch(win, { type: 'toggleBlackout' }),
      () => dispatch(win, { type: 'clearLayer', layer: 'background' }),
      () => dispatch(win, { type: 'clearAll' }),
      () => dispatch(win, { type: 'putBack' }),
      () => dispatch(win, { type: 'cueVideo', mediaId: blue }),
      async () => {
        const cue = (await snapshot(win)).videoCue;
        if (cue) await dispatch(win, { type: 'goVideoCue', cueId: cue.id });
      },
      () => win.keyboard.press('ArrowRight'),
      () => win.keyboard.press('ArrowLeft'),
      () => win.keyboard.press('ArrowRight'),
    ];
    // The same presses at every run.
    let seed = 33;
    const upTo = (n: number) => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) & 0x7fff_ffff;
      return (seed >> 8) % n;
    };
    const wrong: string[] = [];
    for (let run = 0; run < 14; run++) {
      const trail: string[] = [];
      const sent: Promise<unknown>[] = [];
      for (let i = 0; i < 24; i++) {
        const at = upTo(presses.length);
        trail.push(String(at));
        sent.push((presses[at] ?? (() => Promise.resolve()))().catch((e: unknown) => wrong.push(String(e))));
        await letTimePass(win, 50, 'the time between two presses');
      }
      await Promise.all(sent);
      // Black-out off, so what is under it is what the hall has.
      await dispatch(win, { type: 'setBlackout', on: false });
      for (const [i, [name, scope]] of PLACES.entries()) {
        const page = pages[i];
        if (!page) continue;
        const both = async () => ({ has: await drawn(page, scope), meant: await meant(win) });
        await expect
          .poll(async () => JSON.stringify((await both()).has) === JSON.stringify((await both()).meant), {
            timeout: 8_000,
          })
          .toBe(true)
          .catch(async () => {
            wrong.push(
              `run ${String(run)}, ${name}: ${JSON.stringify(await both())} after ${trail.join(' ')}`,
            );
          });
      }
    }
    expect(wrong).toEqual([]);
  } finally {
    await app.close();
  }
});
