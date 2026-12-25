import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  lowerThirdInputSchema,
} from '../../../src/shared/lower-thirds/lower-thirds';
import { ltMotion29, ltMotionIds29 } from '../../../src/shared/lower-thirds/motion/kit';
import type { LtMotion29 } from '../../../src/shared/lower-thirds/motion/kit/contract';
import type { PageGlobals } from '../helpers/helpers';
import {
  holdStill,
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { pEvidencePrint } from '../helpers/p-evidence';
import { setMovement } from '../helpers/shows/placeholder-slides';
import { makeTestImage, makeTestVideo } from '../helpers/shows/test-media';

/*
 * Bug hunt (bh-lt, 16 Dec 2026): the alpha.29 lower thirds end to end as the audience sees them, over a PLAYING video
 * and over a still picture, where the other screen specs draw them over an empty screen (motion-screen:188 judges each
 * motion's frames, takeover-screen:420 its handovers). A user must never see a layer that stays on, an out cut short,
 * the words of a lower third taken off still up, or the video under it stop. Words readable by 600 ms and ornaments
 * under the words are judged at their source (lt-readability-source.test.ts, the band specs).
 *
 * Every wait is on the screen's own state. Only an engine-clocked gap separates two Takes: the operator page sends both,
 * so the second lands part-way through the first's in or out by the engine's clock however slow the screen draws. An
 * out is judged by its length from the hide: a stall only makes it longer, never shorter. Placeholder words only.
 */
test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** Commands sent at once from the operator page, one after the other in one task (Take/Take/hide). */
const sendAtOnce = (win: Page, commands: readonly unknown[]) =>
  win.evaluate(async (list) => {
    const d = (globalThis as PageGlobals).drashti;
    for (const command of list) await d.engine.dispatch(command as never);
  }, commands);

/**
 * Two commands `gap` ms apart, so the second lands part-way through the first's in or out: the engine stamps each when
 * it gets it, so the gap is on the engine's clock however slowly the screen draws (time passes on purpose here).
 */
const sendApart = async (win: Page, first: unknown, second: unknown, gap: number, why: string) => {
  await dispatch(win, first);
  await letTimePass(win, gap, why);
  await dispatch(win, second);
};

const inputOf = (id: string, n: number, name: string) => ({
  ...lowerThirdInputSchema.parse({
    lines: [name, 'Placeholder role'],
    look: DEFAULT_LOWER_THIRD_LOOK,
    where: 'hall',
    animation: id,
  }),
  id: `bh-lt-${String(n)}`,
});

const ids = (): string[] => {
  const asked = (process.env['BH_LT_IDS'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return asked.length > 0 ? asked : [...ltMotionIds29()];
};

const motionOf = (id: string): LtMotion29 => {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(`${id}: no LtMotion29 is registered`);
  return motion;
};

/** Its out's length on a screen, as motion-screen:188 reads it: Calm's 180, else its own out or the 1200 default. */
const outMsOf = (motion: LtMotion29, movement: 'bold' | 'calm') =>
  movement === 'calm' ? 180 : motion.owns.includes('out') ? motion.outMs : 1200;
const inMsOf = (motion: LtMotion29, movement: 'bold' | 'calm') =>
  movement === 'calm' ? 250 : motion.owns.includes('in') ? motion.inMs : 1200;

interface Change {
  t: number;
  phase: string;
  layers: number;
  words: string;
}
interface Watch {
  log: () => Promise<Change[]>;
}

/**
 * Every change the screen commits to its lower-third layer (phase, how many layers, which words), by a MutationObserver:
 * a commit is seen whether or not a frame draws it. Times are the screen's performance.now().
 */
const watchLayer = async (out: Page): Promise<Watch> => {
  await out.evaluate(() => {
    const read = () => {
      const layers = [...document.querySelectorAll<HTMLElement>('[data-testid="lower-third-layer"]')];
      return {
        t: Math.round(performance.now()),
        phase: layers.map((l) => l.getAttribute('data-lt-phase') ?? '?').join(',') || 'none',
        layers: layers.length,
        words: [...document.querySelectorAll('[data-testid="lower-third-layer"] [data-lt-line]')]
          .map((e) => e.textContent)
          .join('|'),
      };
    };
    const changes = [read()];
    const observer = new MutationObserver(() => {
      const now = read();
      const last = changes.at(-1);
      if (last?.phase !== now.phase || last.layers !== now.layers || last.words !== now.words)
        changes.push(now);
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-lt-phase'],
    });
    (window as unknown as { bhLtWatch?: () => typeof changes }).bhLtWatch = () => {
      observer.disconnect();
      return changes;
    };
  });
  let kept: Promise<Change[]> | null = null;
  return {
    log: () =>
      (kept ??= out.evaluate(() => {
        const holder = window as unknown as { bhLtWatch?: () => Change[] };
        const stop = holder.bhLtWatch;
        delete holder.bhLtWatch;
        return stop ? stop() : [];
      })),
  };
};

const now = (out: Page) => out.evaluate(() => performance.now());

/** The background video on the screen: where it is and whether it plays. */
const videoAt = (out: Page, mediaId: string) =>
  out.evaluate((id) => {
    const v = document.querySelector<HTMLVideoElement>(`video[data-media-id="${id}"]`);
    return v ? { t: v.currentTime, paused: v.paused, ended: v.ended } : null;
  }, mediaId);

interface Screen {
  app: ElectronApplication;
  win: Page;
  out: Page;
  videoId: string;
  stillId: string;
  dir: string;
}

const openScreen = async (): Promise<Screen> => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  const dir = mkdtempSync(join(tmpdir(), 'drashti-bh-lt-'));
  const win = await operatorPage(app);
  await operatorReady(win);
  const video = await makeTestVideo(win, join(dir, 'Placeholder bh-lt video.webm'), {
    seconds: 20,
    width: 320,
    height: 180,
  });
  const still = await makeTestImage(win, join(dir, 'Placeholder bh-lt still.png'), {
    width: 320,
    height: 180,
    color: '#7f8890',
  });
  const [videoId = '', stillId = ''] = await importAndGetIds(win, [video, still]);
  expect(videoId, 'the test video is imported').not.toBe('');
  expect(stillId, 'the test still is imported').not.toBe('');
  await setUpScreen(win);
  const out = await outputPage(app);
  await outputReady(out);
  return { app, win, out, videoId, stillId, dir };
};

const closeScreen = async (screen: Screen | null) => {
  if (!screen) return;
  await screen.app.close();
  rmSync(screen.dir, { recursive: true, force: true });
};

const playVideo = async ({ win, out, videoId }: Screen) => {
  await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId: videoId, media: 'video', fit: 'fit', loop: true },
  });
  await expect(out.locator(`video[data-media-id="${videoId}"]`), 'the video is on the screen').toHaveCount(
    1,
    {
      timeout: 20_000,
    },
  );
  // Playing: its time moves on the screen.
  const first = await videoAt(out, videoId);
  await expect
    .poll(async () => (await videoAt(out, videoId))?.t ?? -1, { timeout: 20_000, message: 'the video plays' })
    .not.toBe(first?.t ?? -1);
};

const showStill = async ({ win, out, stillId }: Screen) => {
  await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId: stillId, media: 'image', fit: 'fill', loop: false },
  });
  await expect(
    out.locator(`[data-media-id="${stillId}"]`).first(),
    'the still is on the screen',
  ).toBeAttached({
    timeout: 20_000,
  });
};

/** The video under the lower third went on playing over a stretch: its time moved and it is not paused or ended. */
const expectPlayed = (
  before: Awaited<ReturnType<typeof videoAt>>,
  after: Awaited<ReturnType<typeof videoAt>>,
  what: string,
) => {
  expect(after, `${what}: the video is still on the screen`).not.toBeNull();
  expect(after?.paused, `${what}: the video is not paused`).toBe(false);
  expect(after?.ended, `${what}: the video has not ended`).toBe(false);
  expect(after?.t, `${what}: the video's time moved (${JSON.stringify({ before, after })})`).not.toBe(
    before?.t,
  );
};

const layer = (out: Page) => out.getByTestId('lower-third-layer');

/** It stays gone: no layer comes back over the next 300 ms. */
const stillGone = (out: Page, what: string) =>
  holdStill(async () => (await layer(out).count()) === 0, 300, `${what}: nothing comes back after it went`);

/** Hide, then gone within a generous bound, not before its out could play (an out cut short), and staying gone. */
const hideAndGone = async (screen: Screen, outMs: number | null, what: string) => {
  const { win, out } = screen;
  const hiddenAt = await now(out);
  await dispatch(win, { type: 'hideLowerThird' });
  await expect(layer(out), `${what}: the lower third goes (never stuck)`).toHaveCount(0, { timeout: 15_000 });
  const goneAt = await now(out);
  if (outMs !== null)
    // Its out played: the layer left no sooner than its out's length after the hide (100 ms for the clocks' offset).
    expect(
      Math.round(goneAt - hiddenAt),
      `${what}: its out is not cut short (out ${String(outMs)} ms)`,
    ).toBeGreaterThanOrEqual(outMs - 100);
  await stillGone(out, what);
};

/** Runs one judged step; a red prints the screen's layer changes (P_EVIDENCE_V1, group bh-lt). */
const judged = async (what: string, watch: Watch, step: () => Promise<void>) => {
  try {
    await step();
  } catch (error) {
    const log = await watch.log().catch(() => []);
    pEvidencePrint('bh-lt', { what, changes: log.slice(-24) });
    throw error;
  }
  await watch.log();
};

/** After a Take that hands over, the one layer left settles with these words, and the old words are gone. */
const settlesAlone = async (out: Page, words: string, gone: string, what: string) => {
  // A handover draws two layers for its length (takeover-screen:420); then one stays.
  await expect(layer(out), `${what}: one layer is left on air`).toHaveCount(1, { timeout: 15_000 });
  await expect(layer(out), `${what}: it settles on air`).toHaveAttribute('data-lt-phase', 'still', {
    timeout: 15_000,
  });
  await expect(layer(out), `${what}: its words are up`).toContainText(words);
  await expect(
    out.locator('[data-testid="lower-third-layer"] [data-lt-line]', { hasText: gone }),
    `${what}: the words taken off are gone`,
  ).toHaveCount(0, { timeout: 15_000 });
};

test('bh-lt: every alpha.29 lower third over a PLAYING video (Bold): held with its words, its out played to the end, gone and never stuck, the video playing all along', async () => {
  const list = ids();
  test.setTimeout(120_000 + list.length * 15_000);
  let screen: Screen | null = null;
  try {
    const s = await openScreen();
    screen = s;
    await setMovement(s.app, 'bold');
    await expect(s.out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
    await playVideo(s);
    let n = 0;
    for (const id of list) {
      const motion = motionOf(id);
      const what = `${id} (bold, over a playing video)`;
      const name = `Placeholder name ${String(n)}`;
      const watch = await watchLayer(s.out);
      const before = await videoAt(s.out, s.videoId);
      await judged(what, watch, async () => {
        await dispatch(s.win, { type: 'showLowerThird', lowerThird: inputOf(id, n++, name) });
        await expect(layer(s.out), `${what}: it settles on air`).toHaveAttribute('data-lt-phase', 'still', {
          timeout: 15_000,
        });
        await expect(layer(s.out), `${what}: its words are up`).toContainText(name);
        await hideAndGone(s, outMsOf(motion, 'bold'), what);
        expectPlayed(before, await videoAt(s.out, s.videoId), what);
      });
    }
  } finally {
    await closeScreen(screen);
  }
});

test('bh-lt: every alpha.29 lower third over a STILL picture (Calm): held with its words, its out played to the end, gone and never stuck', async () => {
  const list = ids();
  test.setTimeout(120_000 + list.length * 10_000);
  let screen: Screen | null = null;
  try {
    const s = await openScreen();
    screen = s;
    await setMovement(s.app, 'calm');
    await expect(s.out.getByTestId('output-root')).toHaveAttribute('data-movement', 'calm');
    await showStill(s);
    let n = 0;
    for (const id of list) {
      const motion = motionOf(id);
      const what = `${id} (calm, over a still)`;
      const name = `Placeholder name ${String(n)}`;
      const watch = await watchLayer(s.out);
      await judged(what, watch, async () => {
        await dispatch(s.win, { type: 'showLowerThird', lowerThird: inputOf(id, n++, name) });
        await expect(layer(s.out), `${what}: it settles on air`).toHaveAttribute('data-lt-phase', 'still', {
          timeout: 15_000,
        });
        await expect(layer(s.out), `${what}: its words are up`).toContainText(name);
        await hideAndGone(s, outMsOf(motion, 'calm'), what);
      });
    }
  } finally {
    await closeScreen(screen);
  }
});

test('bh-lt: over a playing video, a hide during an in, a Take during an in and during an out, and Take/Take/hide leave no layer stuck and the right words up (Bold, Calm, Reduce motion)', async () => {
  // One drawn item and one GPU item: the two ways a lower third is put on a screen.
  const all = ids().map(motionOf);
  const picks = [all.find((m) => !m.gpu), all.find((m) => m.gpu)].filter(
    (m): m is LtMotion29 => m !== undefined,
  );
  test.setTimeout(180_000 + picks.length * 3 * 60_000);
  let screen: Screen | null = null;
  try {
    const s = await openScreen();
    screen = s;
    const { app, win, out, videoId } = s;
    await playVideo(s);
    let n = 0;
    const take = (id: string, words: string) => ({
      type: 'showLowerThird',
      lowerThird: inputOf(id, n++, words),
    });
    const hide = { type: 'hideLowerThird' };
    for (const look of ['bold', 'calm', 'reduce'] as const) {
      const movement = look === 'calm' ? 'calm' : 'bold';
      await setMovement(app, movement);
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', movement);
      // Reduce motion on the screen's page (the screens read none: lower-third-environment.ts): the same on air.
      await out.emulateMedia({ reducedMotion: look === 'reduce' ? 'reduce' : 'no-preference' });
      for (const motion of picks) {
        const inMs = inMsOf(motion, movement);
        const outMs = outMsOf(motion, movement);
        const tag = `${motion.id} (${look}, over a playing video)`;

        // 1. A hide part-way through its in: it goes, and stays gone.
        {
          const what = `${tag}, hide during the in`;
          const watch = await watchLayer(out);
          const before = await videoAt(out, videoId);
          await judged(what, watch, async () => {
            await sendApart(
              win,
              take(motion.id, `Placeholder hidden ${String(n)}`),
              hide,
              Math.round(inMs / 3),
              'the hide lands a third of the way through the in',
            );
            await expect(layer(out), `${what}: it goes (never stuck)`).toHaveCount(0, { timeout: 15_000 });
            await stillGone(out, what);
            expectPlayed(before, await videoAt(out, videoId), what);
          });
        }

        // 2. A second Take part-way through the first's in: the second's words end up alone on air.
        {
          const what = `${tag}, a Take during the in`;
          const first = `Placeholder first ${String(n)}`;
          const second = `Placeholder second ${String(n)}`;
          const watch = await watchLayer(out);
          await judged(what, watch, async () => {
            await sendApart(
              win,
              take(motion.id, first),
              take(motion.id, second),
              Math.round(inMs / 3),
              'the second Take lands a third of the way through the first in',
            );
            await settlesAlone(out, second, first, what);
            await hideAndGone(s, outMs, what);
          });
        }

        // 3. A Take part-way through an out: the new one comes on, the old one does not stay.
        {
          const what = `${tag}, a Take during the out`;
          const first = `Placeholder leaving ${String(n)}`;
          const second = `Placeholder arriving ${String(n)}`;
          const watch = await watchLayer(out);
          await judged(what, watch, async () => {
            await dispatch(win, take(motion.id, first));
            await expect(layer(out), `${what}: the first settles`).toHaveAttribute('data-lt-phase', 'still', {
              timeout: 15_000,
            });
            await sendApart(
              win,
              hide,
              take(motion.id, second),
              Math.round(outMs / 3),
              'the Take lands a third of the way through the out',
            );
            await settlesAlone(out, second, first, what);
            await hideAndGone(s, outMs, what);
          });
        }

        // 4. Take, Take, hide at once: nothing stays, and the next Take still comes on and goes.
        {
          const what = `${tag}, Take/Take/hide at once`;
          const next = `Placeholder next ${String(n)}`;
          const watch = await watchLayer(out);
          const before = await videoAt(out, videoId);
          await judged(what, watch, async () => {
            await sendAtOnce(win, [
              take(motion.id, `Placeholder quick one ${String(n)}`),
              take(motion.id, `Placeholder quick two ${String(n)}`),
              hide,
            ]);
            await expect(layer(out), `${what}: it goes (never stuck)`).toHaveCount(0, { timeout: 15_000 });
            await stillGone(out, what);
            await dispatch(win, take(motion.id, next));
            await expect(layer(out), `${what}: the next Take settles`).toHaveAttribute(
              'data-lt-phase',
              'still',
              {
                timeout: 15_000,
              },
            );
            await expect(layer(out), `${what}: the next Take's words are up`).toContainText(next);
            await hideAndGone(s, outMs, what);
            expectPlayed(before, await videoAt(out, videoId), what);
          });
        }
      }
    }
  } finally {
    await closeScreen(screen);
  }
});
