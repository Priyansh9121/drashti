import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_TIMER_LOOK, TIMER_SHOWS } from '../../../src/shared/messages-and-timers/timer-look';
import { BadWifi } from '../network/bad-wifi';
import { nodeScreenReady, waitsFor } from '../helpers/ci-virtual-mac';
import {
  importAndGetIds,
  letTimePass,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { launchMain, launchNode, nodesStatus, pairNode } from '../helpers/shows/nodes';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * A second computer's screen on the mandir's worst Wi-Fi (alpha.31's hard tests), by hand, through the heavy lane: two
 * real Drashtis, their clocks minutes apart, a proxy on this computer between them (bad-wifi.ts), a video, a slide
 * change with a dissolve and an animated timer going on through every break. A31_SEED=<n> repeats a run's chance,
 * A31_BREAKS=1,20,45 the breaks in seconds, A31_SKEW_MS=<n> how wrong the node's clock is.
 */

const SEED = Number(process.env['A31_SEED'] ?? 31);
const BREAKS = (process.env['A31_BREAKS'] ?? '1,20,45').split(',').map(Number);
const SKEW_MS = Number(process.env['A31_SKEW_MS'] ?? 7 * 60_000);
/**
 * A node goes black by itself once it has not heard a Main let in for two minutes (main-access.ts): it hears one every
 * 15 s, so between 105 and 120 s into a break. Every test's Drashti waits ten; this node waits as in use.
 */
const STOP_MS = 120_000;
const NEVER_BLACK_BEFORE_S = 100;
const BLACK_BY_S = 130;

interface Seen {
  seen: { slide: number; at: number }[];
  /** Frames without the slide, or without any of the video's pictures (a seek keeps the last one up). */
  empty: number;
  why: string[];
  /** Each run of frames on which the video had no picture of its own time ready: when, and what the video said of itself. */
  waits: { from: number; to: number; frames: number; notSeeking: number; at: number[] }[];
  frames: number;
}
/** One reading of the window's own pixels by its Main, and how much of it was black (0 to 1). */
interface Read {
  from: number;
  to: number;
  black: number;
}

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** Each frame of the node's output from now on: which slide it shows or is changing to, and whether anything is gone. */
const watch = (out: Page) =>
  out.evaluate(() => {
    const kept: Seen = { seen: [], empty: 0, why: [], waits: [], frames: 0 };
    let waiting = false;
    const drawn = new WeakMap<HTMLVideoElement, string>();
    (globalThis as unknown as { x6: Seen }).x6 = kept;
    const look = () => {
      kept.frames += 1;
      const slides = [...document.querySelectorAll<HTMLElement>('[data-layer="slide"]')];
      const top = slides.find((s) => s.dataset['fading'] === 'true') ?? slides.at(-1);
      const slide = Number(/Placeholder hall slide (\d+)/u.exec(top?.textContent ?? '')?.[1] ?? -1);
      const videos = [...document.querySelectorAll<HTMLVideoElement>('[data-layer="background"] video')];
      for (const v of videos) if (v.readyState >= 2) drawn.set(v, v.currentSrc);
      const up = videos.some((v) => drawn.get(v) === v.currentSrc && !v.error);
      const waits = videos.every((v) => v.readyState < 2);
      if (waits) {
        if (!waiting) kept.waits.push({ from: Date.now(), to: 0, frames: 0, notSeeking: 0, at: [] });
        const wait = kept.waits.at(-1);
        if (wait) {
          wait.to = Date.now();
          wait.frames += 1;
          if (!videos.some((v) => v.seeking)) wait.notSeeking += 1;
          const at = videos[0]?.currentTime ?? -1;
          if (wait.at.at(-1) !== at) wait.at.push(at);
        }
      }
      waiting = waits;
      if (slide < 0 || !up) {
        kept.empty += 1;
        const why = `slide ${slide}, videos ${videos.map((v) => `${v.readyState}${v.seeking ? ' seeking' : ''}`).join(' and ') || 'none'}`;
        if (kept.why.at(-1) !== why && kept.why.length < 20) kept.why.push(why);
      }
      if (slide >= 0 && kept.seen.at(-1)?.slide !== slide) kept.seen.push({ slide, at: Date.now() });
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
/** The node's Main reads its output window's pixels (capturePage) again and again, until it is asked for them. */
const readPixels = (node: ElectronApplication, url: string) =>
  node.evaluate(({ BrowserWindow }, url) => {
    const reads: Read[] = [];
    (globalThis as unknown as { x6Reads: Read[] }).x6Reads = reads;
    const read = async (): Promise<void> => {
      const w = BrowserWindow.getAllWindows().find((b) => !b.isDestroyed() && b.webContents.getURL() === url);
      if (!w) return;
      const from = Date.now();
      const image = await w.webContents.capturePage().catch(() => null);
      if (image && !image.isEmpty()) {
        const bgra = image.resize({ width: 32, height: 18 }).toBitmap();
        let black = 0;
        for (let i = 0; i + 3 < bgra.length; i += 4)
          if (Math.max(bgra[i] ?? 0, bgra[i + 1] ?? 0, bgra[i + 2] ?? 0) < 12) black += 1;
        reads.push({ from, to: Date.now(), black: black / (bgra.length / 4) });
      }
      setTimeout(() => void read(), 15);
    };
    void read();
  }, url);
const pixelsOf = (node: ElectronApplication) =>
  node.evaluate(() => (globalThis as unknown as { x6Reads: Read[] }).x6Reads);
const seenBy = (out: Page) => out.evaluate(() => (globalThis as unknown as { x6: Seen }).x6);

const shownOn = (out: Page) =>
  out.evaluate(() => {
    const slides = [...document.querySelectorAll<HTMLElement>('[data-layer="slide"]')];
    const video = document.querySelector<HTMLVideoElement>('[data-layer="background"] video');
    const show = document.querySelector<HTMLCanvasElement>('[data-layer="timer"] canvas[data-timer-show]');
    return {
      slide: slides.length === 1 ? (slides[0]?.textContent ?? '').trim() : `${slides.length} slides`,
      timer: show !== null && show.width > 0,
      video: video && video.readyState >= 2 && !video.paused ? video.currentTime - Date.now() / 1000 : null,
      length: video?.duration ?? 0,
      stopped: document.querySelector('[data-testid="stopped-cover"]') !== null,
    };
  });

test('a node on a bad Wi-Fi shows LIVE again after every break: the slide, the video and the timer, no old slide between', async () => {
  test.setTimeout((300 + BREAKS.reduce((a, b) => a + b + 60, 0)) * 1000);
  console.log(`BAD-WIFI seed ${SEED}, breaks ${BREAKS.join(', ')} s, the node's clock ${SKEW_MS} ms off`);
  const main = await launchMain();
  const node = await launchNode({
    DRASHTI_TEST_CLOCK_SKEW_MS: String(SKEW_MS),
    DRASHTI_TEST_ACCESS_STOP_MS: String(STOP_MS),
  });
  const wifi = new BadWifi(main.port, SEED);
  try {
    wifi.faults = { lossPct: 2, delayMs: 10 };
    const nodeId = await pairNode({ ...main, port: await wifi.listen() }, node);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-hard-node-'));
    const words = join(dir, 'Placeholder Hall.txt');
    writeFileSync(
      words,
      ['[Verse]', ...Array.from({ length: 30 }, (_, i) => `Placeholder hall slide ${i + 1}\n`)].join('\n'),
    );
    const clip = await makeTestVideo(main.win, join(dir, 'Placeholder hall clip.webm'), {
      seconds: 4,
      hue: 200,
    });
    const [id = ''] = await importAndGetIds(main.win, [words, clip]);
    const { videoId, timerId, groupId } = await (async () => {
      await setUpScreen(main.win, 'Placeholder Hall', 1);
      return main.win.evaluate(
        async ({ id, look }) => {
          const d = (globalThis as PageGlobals).drashti;
          const opened = await d.library.slidesForEdit(id);
          if (!opened.ok) throw new Error(opened.message);
          opened.doc.transition = { kind: 'dissolve', durationMs: 800 };
          const saved = await d.library.saveSlides(id, opened.doc, opened.stamp);
          if (!saved.ok) throw new Error(saved.message);
          const timer = {
            name: 'Placeholder timer',
            kind: 'countdown' as const,
            durationMs: 3_000_000,
            targetTime: null,
            allowsOverrun: false,
          };
          const made = await d.timers.create(timer);
          if (!made.ok) throw new Error(made.message);
          const dressed = await d.timers.update(made.id, { ...timer, look });
          if (!dressed.ok) throw new Error(dressed.message);
          return {
            timerId: made.id,
            videoId:
              (await d.library.listMedia()).find((m) => m.name.startsWith('Placeholder hall clip'))?.id ?? '',
            groupId: (await d.screens.get()).groups.find((g) => g.name === 'Placeholder Hall')?.id ?? '',
          };
        },
        { id, look: { ...DEFAULT_TIMER_LOOK, digits: TIMER_SHOWS[0] } },
      );
    })();
    const mainOut = await outputPage(main.app);
    await expect
      .poll(async () => (await nodesStatus(main.win)).nodes.find((n) => n.id === nodeId)?.online)
      .toBe(true);
    const displays = () =>
      main.win.evaluate(
        async (nodeId) =>
          (
            (await (globalThis as PageGlobals).drashti.screens.get()).nodes.find((n) => n.id === nodeId)
              ?.displays ?? []
          ).map((d) => d.id),
        nodeId,
      );
    await expect.poll(async () => (await displays()).length).toBeGreaterThanOrEqual(2);
    await main.win.evaluate(
      ({ groupId, nodeId, displayId }) =>
        (globalThis as PageGlobals).drashti.screens.assignNodeDisplay(groupId, nodeId, displayId),
      { groupId, nodeId, displayId: (await displays())[1] ?? -1 },
    );
    const nodeOut = await outputPage(node.app);
    await outputReady(mainOut);
    await nodeScreenReady(await waitsFor(main.win), nodeOut);

    for (const command of [
      {
        type: 'setBackground',
        background: { kind: 'media', mediaId: videoId, media: 'video', fit: 'fill', loop: true },
      },
      { type: 'startTimer', timerId },
      { type: 'showAudienceTimer', timerId },
      { type: 'goLive', presentationId: id, slideIndex: 0 },
    ])
      expect((await dispatch(main.win, command)).ok, `${command.type} is done`).toBe(true);
    /** What is not alike on the two screens, in words; nothing when they are the same. */
    const unlike = async () => {
      const [m, n] = await Promise.all([shownOn(mainOut), shownOn(nodeOut)]);
      const off: string[] = [];
      if (n.stopped) off.push('the node is black');
      if (m.slide !== n.slide) off.push(`the slide: Main "${m.slide}", the node "${n.slide}"`);
      // The animation draws the engine's time: the node's own, put right by the round trips to Main.
      const wrong = await node.app.evaluate(
        () =>
          ((globalThis as { drashtiNode?: { engineNow(): number } }).drashtiNode?.engineNow() ?? 0) -
          Date.now(),
      );
      if (!m.timer || !n.timer || Math.abs(wrong) > 250)
        off.push(`the timer: on Main ${m.timer}, on the node ${n.timer}, ${Math.round(wrong)} ms off`);
      const d = m.length;
      const gap =
        m.video === null || n.video === null || !d
          ? null
          : ((((n.video - m.video + d / 2) % d) + d) % d) - d / 2;
      if (gap === null || Math.abs(gap) > 0.25)
        off.push(`the video: ${gap === null ? 'not playing on both' : `${Math.round(gap * 1000)} ms apart`}`);
      return off.join('; ');
    };
    const alike = (what: string, timeout: number) =>
      expect.poll(unlike, { message: `${what}: the node shows LIVE`, timeout }).toBe('');
    await alike('before any break', 60_000);
    await watch(nodeOut);
    await readPixels(node.app, nodeOut.url());

    let slide = 0;
    const shown = async (index: number) =>
      expect((await dispatch(main.win, { type: 'goLive', presentationId: id, slideIndex: index })).ok).toBe(
        true,
      );
    for (const seconds of BREAKS) {
      // The break begins in the middle of a dissolve; two more slides go up while it lasts.
      await shown(++slide);
      await expect(mainOut.locator('[data-layer="slide"][data-fading="true"]')).not.toHaveCount(0);
      wifi.goAway();
      const wentAt = Date.now();
      await shown(++slide);
      await letTimePass(main.win, seconds * 500, 'the Wi-Fi is broken');
      await shown(++slide);
      await letTimePass(main.win, seconds * 500, 'the Wi-Fi is broken');
      wifi.comeBack();
      const back = Date.now();
      await alike(`after a break of ${seconds} s`, 20_000);
      const caughtUp = Date.now() - back;
      const { seen, empty, why, waits, frames } = await seenBy(nodeOut);
      const reads = await pixelsOf(node.app);
      // This break's own: one before it may have gone black as it should.
      const blackest = Math.max(...reads.filter((p) => p.from >= wentAt).map((p) => p.black));
      for (const w of waits.filter((one) => one.from >= wentAt)) {
        const during = reads.filter((p) => p.from >= w.from && p.to <= w.to);
        console.log(
          `NODE VIDEO WAITED ${w.frames} frames, ${w.to - w.from} ms, ${w.from - back} ms after the Wi-Fi's return; frames on which it was not seeking: ${w.notSeeking}; its own time ${w.at.map((t) => t.toFixed(3)).join(' ')}; the window read ${during.length} times in it, black at most ${Math.round(100 * Math.max(0, ...during.map((p) => p.black)))} in 100`,
        );
      }
      console.log(
        `NODE BREAK ${seconds} s (really ${back - wentAt} ms): the same as LIVE ${caughtUp} ms after; ${frames} frames, ${empty} without slide or video ${JSON.stringify(why)}; its pixels read ${reads.length} times, black at most ${Math.round(100 * blackest)} in 100; slides ${seen.map((s) => s.slide).join(' ')}`,
      );
      expect(
        seen.map((s) => s.slide),
        'the node’s slides in the order it showed them: an old one never comes back',
      ).toEqual([...seen.map((s) => s.slide)].sort((a, b) => a - b));
      if (seconds > BLACK_BY_S)
        expect(blackest, 'the node’s screen went black after two minutes without Main').toBeGreaterThan(0.95);
      if (seconds < NEVER_BLACK_BEFORE_S) {
        expect(blackest, 'the most of the node’s screen that was black at once').toBeLessThan(0.7);
        expect(empty, 'frames on which the node’s screen had lost its slide or its video').toBe(0);
      }
    }
    // On a Wi-Fi that loses three packets in ten the show still follows.
    wifi.faults = { lossPct: 30, delayMs: 20 };
    for (let i = 0; i < 6; i++) await shown(++slide);
    await alike('30 packets of a hundred lost', 40_000);
  } finally {
    await node.app.close();
    await main.app.close();
    await wifi.close();
  }
});
