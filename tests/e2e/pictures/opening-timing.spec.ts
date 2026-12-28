import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  OPENING_DEFAULT_PHOTO_URL,
  OPENING_MS,
  OPENING_START_HOLD_MS,
  OPENING_TIMES,
} from '../../../src/shared/wallpapers/opening';
import type { ProbeRead } from '../../../src/renderer/src/render/transition/big-moments/motion-probe';
import {
  chooseMenuItem,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  type PageGlobals,
  relaunchApp,
  setUpScreen,
} from '../helpers/helpers';
import { selectLiveTool } from '../helpers/seeing/live-tools';
import { logLines } from '../helpers/log-lines';
import { PLACEHOLDER_OPENING_PHOTO, writePlaceholderOpeningPhoto } from './opening-photo';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

type TimingGlobals = typeof globalThis & {
  openingDecode?: { previewVisible: boolean | null; readyAt: number | null };
  /** Each frame the operator window drew as Drashti started (the order test below). */
  openingOrder?: OrderFrame[];
  openingCap?: {
    held: boolean;
    releasedAt: number | null;
    lampAt: number | null;
    photoLoadedAtRelease: boolean | null;
  };
  /**
   * When the opening came, when it let go, and whether the window's warm-up still drew then (ms, the page's clock). Its
   * release is latched here, as it happens: once let go it is in the window within its hand-off (450 ms), shorter than
   * Playwright's own 500 ms between two looks, so a look from the test can miss it (m62, 12 Dec).
   */
  openingLimit?: {
    cameAt: number | null;
    releasedAt: number | null;
    warmingAtRelease: boolean | null;
    /** How many photos it had as it let go. */
    photosAtRelease: number | null;
    moved: boolean;
    /** It began going into the window before it was let go (read at every frame until then). */
    handedEarly: boolean;
  };
  /** The page too busy to draw across the opening's hand-off while it held (the test below), and every frame after. */
  openingBusy?: {
    /** How far into its two seconds it was as the page went busy (ms), whether it held then, and for how long. */
    busyAt: number | null;
    heldAtBusy: boolean | null;
    busyFor: number;
    /** Frames drawn while it held after the busy page. */
    heldFramesAfter: number;
    /** A frame while it held with the whole going into the window (its own opacity under 1). */
    handedWhileHeld: boolean;
    /** It went from the window while it still held. */
    goneWhileHeld: boolean;
    /** It went into the window once let go. */
    handedAfterRelease: boolean;
  };
  /** What any of the opening's animations changed, at every frame (the reduced-motion hold test below). */
  openingChanged?: string[];
  /** Whether its push-in clip played at any frame then. */
  openingClipPlayed?: boolean;
  /** The seconds left on a running countdown, at each frame. */
  openingCountdown?: number[];
};

/**
 * How late the main process answers for the photo in the cap's test (ms): past the window's limit, the photo's own
 * 600 ms after it and the two seconds.
 */
const PHOTO_LATE_MS = 30_000;

/**
 * How late the main process answers for the photo in the held tests (ms): long after the test first looks, well before
 * the window's limit, so the opening starts moving while the test watches and waits at its hand-off.
 */
const PHOTO_DUE_MS = 5_000;

/** The operator window's own GPU warm-up (its LIVE picture's, render/warm-up/WarmUp.tsx), while it draws. */
const LIVE_WARM_UP = '[data-testid="live-preview"] [data-warm-up]';

/** A frame of the operator window as Drashti starts: the window underneath opened, and the opening there and moving. */
interface OrderFrame {
  opened: boolean;
  cover: boolean;
  held: string | null;
  moving: boolean;
  /** The whole had begun going into the window (the opening's own opacity under 1: its hand-off). */
  handing: boolean;
}

test('the Opening preview waits for its photo and starts all tracks on one two-second timeline', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await operatorReady(win);
    await chooseMenuItem(app, 'opening');
    const dialog = win.getByTestId('opening-dialog');
    // The test runner supplies a generated placeholder for the default photo.
    await expect(dialog.locator(`img[src="${OPENING_DEFAULT_PHOTO_URL}"]`)).toBeVisible();

    await win.evaluate((url) => {
      const probe: NonNullable<TimingGlobals['openingDecode']> = { previewVisible: null, readyAt: null };
      (globalThis as TimingGlobals).openingDecode = probe;
      const descriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'decode');
      if (!descriptor || typeof descriptor.value !== 'function') throw new Error('No image decoder.');
      const decode = descriptor.value as (this: HTMLImageElement) => Promise<void>;
      HTMLImageElement.prototype.decode = function (this: HTMLImageElement) {
        if (this.src !== url) return decode.call(this);
        HTMLImageElement.prototype.decode = decode;
        return new Promise<void>((release) => {
          const preview = document.querySelector('[data-testid="opening-preview"]');
          probe.previewVisible =
            preview?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ?? false;
          // Release from this renderer immediately after observing the preview.
          queueMicrotask(release);
        })
          .then(() => decode.call(this))
          .then(() => {
            const time = document.timeline.currentTime;
            if (typeof time !== 'number') throw new Error('The document timeline is unavailable.');
            probe.readyAt = time;
          });
      };
    }, OPENING_DEFAULT_PHOTO_URL);
    await dialog.getByTestId('opening-play').click();

    const sample = await win.waitForFunction(() => {
      const decode = (globalThis as TimingGlobals).openingDecode;
      const preview = document.querySelector('[data-testid="opening-preview"]');
      const tracks = preview?.getAnimations({ subtree: true }) ?? [];
      if (typeof decode?.readyAt !== 'number' || tracks.length === 0) return null;
      const starts = tracks.map((a) => a.startTime);
      if (starts.some((start) => typeof start !== 'number')) return null;
      return {
        previewVisible: decode.previewVisible,
        readyAt: decode.readyAt,
        starts: starts.map(Number),
        ends: tracks.map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0)),
      };
    });
    const timing = await sample.jsonValue();
    if (!timing) throw new Error('The opening tracks did not start.');
    expect(timing.previewVisible, 'preview visible when its photo was asked to decode').toBe(false);
    const start = timing.starts[0] ?? -1;
    // The photo's zoom (up at once, no fade of its own: the owner, 11 Dec ~23:54), the lamp-light's glow (alpha.28) and
    // the whole's fade.
    expect(timing.starts).toEqual([start, start, start]);
    expect(start).toBeGreaterThanOrEqual(timing.readyAt);
    expect(Math.max(...timing.ends)).toBe(OPENING_MS);
  } finally {
    await app.close();
  }
});

test('as Drashti starts, the opening moves over its photo at once, and goes into the window only once the window underneath has opened', async () => {
  // On CI's Mac the window starting underneath took the main thread for a second at a time while the opening moved
  // (2,633 ms for its 2,000, Session 57's measurement), so it held still until the window had opened. The owner saw
  // too little of his photo that way (11 Dec ~23:54, his third alpha.28 app: "startup is very slow and coulnt see the
  // photo"): it moves at once now, and only its hand-off waits for the window to have opened (its controls drawn with
  // their first data, the page then idle: ui/movement/motion.ts's data-opened).
  test.setTimeout(120_000);
  // A library started once and quit on purpose, so the next start is a person's start of the same version.
  const first = await launchApp();
  await operatorReady(await operatorPage(first.app));
  await first.app.close();
  const { app } = await relaunchApp(first.userData, { DRASHTI_TEST_OPENING: '1' });
  try {
    const win = await operatorPage(app);
    // Every frame from here on: whether the window underneath had opened, and whether the opening was there and moving.
    await win.evaluate(() => {
      const seen: OrderFrame[] = [];
      (globalThis as TimingGlobals).openingOrder = seen;
      const look = () => {
        const player = document.querySelector('[data-testid="opening"]');
        seen.push({
          opened: document.documentElement.hasAttribute('data-opened'),
          cover: player !== null,
          held: player?.getAttribute('data-opening-held') ?? null,
          moving: player !== null && player.getAnimations({ subtree: true }).length > 0,
          handing: player !== null && Number(getComputedStyle(player).opacity) < 1,
        });
        if (seen.length < 6000) requestAnimationFrame(look);
      };
      look();
    });
    const cover = win.getByTestId('opening-start');
    await expect(cover).toBeVisible({ timeout: 15_000 });
    // It ends by itself.
    await expect(cover).toHaveCount(0, { timeout: 20_000 });
    const seen = await win.evaluate(() => (globalThis as TimingGlobals).openingOrder ?? []);
    const moved = seen.findIndex((f) => f.moving);
    expect(moved, 'the opening moved').toBeGreaterThanOrEqual(0);
    const handed = seen.findIndex((f) => f.handing);
    expect(handed, 'the opening went into the window').toBeGreaterThanOrEqual(0);
    expect(moved, 'it moved before it went into the window').toBeLessThan(handed);
    expect(seen[handed]?.opened, 'the window underneath had opened when the opening first went into it').toBe(
      true,
    );
    // Until then it stood whole over the window.
    const came = seen.findIndex((f) => f.cover);
    expect(came, 'the opening came before it moved').toBeLessThanOrEqual(moved);
    expect(
      seen.slice(came, handed).every((f) => f.cover && !f.handing),
      'whole over the window from when it came until it went into it',
    ).toBe(true);
    // And the window underneath is the operator's, with its controls.
    await operatorReady(win);
  } finally {
    await app.close();
  }
});

test('held, a page too busy to draw across its hand-off never lets it begin going into the window, nor end, until it is let go', async () => {
  // Rehearsal 2 (CI 48971904992), Mac part 3, both tries: the test above saw it going into the window while it held,
  // and the warm-up's test saw a frame of it going in while the window warmed. It moved during its hold and a frame
  // stopped it at its hand-off (e7c8fc478), so a page busy across that point (CI's Mac: its GPU pipelines, 100-600 ms
  // at a time) let the whole's fade begin, on the compositor, before that frame, and a page busy longer let it end.
  test.setTimeout(120_000);
  const first = await launchApp();
  await operatorReady(await operatorPage(first.app));
  await first.app.close();
  // Its photo answered PHOTO_DUE_MS late (a test switch, from the start), so it starts moving only then, however late
  // the test first looks; held from its start by the window's own warm-up, kept drawn (a Mac's LIVE picture always warms
  // up), and on any computer by the window underneath never opening here: it waits at its hand-off until its limit.
  const { app } = await relaunchApp(first.userData, {
    DRASHTI_TEST_OPENING: '1',
    DRASHTI_TEST_HOLD_WARM_UP: '1',
    DRASHTI_TEST_MEDIA_DELAY_MS: String(PHOTO_DUE_MS),
  });
  try {
    const win = await operatorPage(app);
    await win.evaluate(
      ({ fadeStart, busy }) => {
        const probe: NonNullable<TimingGlobals['openingBusy']> = {
          busyAt: null,
          heldAtBusy: null,
          busyFor: 0,
          heldFramesAfter: 0,
          handedWhileHeld: false,
          goneWhileHeld: false,
          handedAfterRelease: false,
        };
        (globalThis as TimingGlobals).openingBusy = probe;
        const root = document.documentElement;
        const keepClosed = () => root.removeAttribute('data-opened');
        new MutationObserver(keepClosed).observe(root, {
          attributes: true,
          attributeFilter: ['data-opened'],
        });
        keepClosed();
        let wasHeld = false;
        let frames = 0;
        const look = () => {
          frames += 1;
          const player = root.querySelector<HTMLElement>('[data-testid="opening"]');
          const held = player?.getAttribute('data-opening-held') === 'true';
          const handing = player !== null && Number(getComputedStyle(player).opacity) < 1;
          if (player === null && wasHeld) probe.goneWhileHeld = true;
          if (held) {
            if (handing) probe.handedWhileHeld = true;
            if (probe.busyAt !== null) probe.heldFramesAfter += 1;
          } else if (handing) probe.handedAfterRelease = true;
          wasHeld = held;
          // Busy across its hand-off once, from a frame shortly before it, for longer than the fade itself.
          const fade = player?.getAnimations().find((a) => (a.effect?.getTiming().delay ?? 0) === fadeStart);
          const at = fade?.currentTime;
          if (
            probe.busyAt === null &&
            typeof at === 'number' &&
            at >= fadeStart - 250 &&
            at < fadeStart - 50
          ) {
            probe.busyAt = at;
            probe.heldAtBusy = held;
            const from = performance.now();
            while (performance.now() - from < busy) {
              // The page too busy to draw.
            }
            probe.busyFor = performance.now() - from;
          }
          if (frames < 6000) requestAnimationFrame(look);
        };
        look();
      },
      { fadeStart: OPENING_TIMES.fadeOut.start, busy: OPENING_TIMES.fadeOut.length * 2 },
    );
    const cover = win.getByTestId('opening-start');
    await expect(cover).toBeVisible({ timeout: 15_000 });
    // It ends by itself, at its limit.
    await expect(cover).toHaveCount(0, { timeout: OPENING_START_HOLD_MS + 10_000 });
    const probe = await win.evaluate(() => (globalThis as TimingGlobals).openingBusy);
    if (!probe) throw new Error('Its frames were not read.');
    expect(probe.busyAt, 'the page went busy shortly before its hand-off').not.toBeNull();
    expect(probe.heldAtBusy, 'it held then').toBe(true);
    expect(probe.busyFor, 'busy for longer than the whole’s fade').toBeGreaterThanOrEqual(
      OPENING_TIMES.fadeOut.length * 2,
    );
    expect(probe.heldFramesAfter, 'it went on holding after the busy page').toBeGreaterThan(0);
    expect(probe.handedWhileHeld, 'it never began going into the window while it held').toBe(false);
    expect(probe.goneWhileHeld, 'it never went while it held').toBe(false);
    expect(probe.handedAfterRelease, 'it went into the window once let go').toBe(true);
  } finally {
    await app.close();
  }
});

/**
 * A test's own default photo with a push-in clip beside it, as opening.spec.ts's (the placeholder photo, and a short
 * clip of its size made by the bundled FFmpeg). Never Drashti's own photo or clip.
 */
function photoWithClip(): string {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-opening-motion-'));
  const photo = writePlaceholderOpeningPhoto(join(dir, 'placeholder.png'));
  const ffmpeg = testFfmpeg();
  if (!ffmpeg) throw new Error('The test clip needs the bundled FFmpeg (node scripts/fetch-ffmpeg.mjs).');
  const { width, height } = PLACEHOLDER_OPENING_PHOTO;
  execFileSync(ffmpeg, [
    ...['-v', 'error', '-y', '-f', 'lavfi'],
    ...['-i', `testsrc2=size=${String(width)}x${String(height)}:rate=30:duration=2`],
    ...['-c:v', 'libvpx-vp9', '-b:v', '200k', '-an', join(dir, 'default-motion.webm')],
  ]);
  return photo;
}

for (const withClip of [false, true])
  test(`held at its hand-off, the computer asking for reduced motion: once let go, nothing in it moves, only its fade (${withClip ? 'its push-in clip' : 'its photo'})`, async () => {
    // Rehearsal 2 (CI 48971904992), Mac part 3: opening :763's reduced-motion start saw a transform in it, once. Reduced
    // motion cancels its zoom and its glow's bloom, and stops its push-in on its first frame; the frame that lets go of
    // its hand-off played every part again, those two too, from their start, and its push-in.
    test.setTimeout(120_000);
    const first = await launchApp();
    await operatorReady(await operatorPage(first.app));
    await first.app.close();
    // As the busy page's test: its photo answered PHOTO_DUE_MS late, held from its start by the window's own warm-up,
    // and by the window underneath never opening here.
    const { app } = await relaunchApp(first.userData, {
      DRASHTI_TEST_OPENING: '1',
      DRASHTI_TEST_HOLD_WARM_UP: '1',
      DRASHTI_TEST_MEDIA_DELAY_MS: String(PHOTO_DUE_MS),
      ...(withClip ? { DRASHTI_TEST_OPENING_PHOTO: photoWithClip() } : {}),
    });
    try {
      const win = await operatorPage(app);
      await win.evaluate(() => {
        const root = document.documentElement;
        const keepClosed = () => root.removeAttribute('data-opened');
        new MutationObserver(keepClosed).observe(root, {
          attributes: true,
          attributeFilter: ['data-opened'],
        });
        keepClosed();
      });
      const player = win.getByTestId('opening');
      await expect(player).toHaveAttribute('data-opening-motion', 'full', { timeout: 15_000 });
      await expect(player).toHaveAttribute('data-opening-path', withClip ? 'motion' : 'zoom', {
        timeout: 15_000,
      });
      await expect
        .poll(
          () =>
            player.evaluate((root, fadeStart) => {
              const fade = root.getAnimations().find((a) => (a.effect?.getTiming().delay ?? 0) === fadeStart);
              return fade?.playState === 'paused' && fade.currentTime === fadeStart;
            }, OPENING_TIMES.fadeOut.start),
          { message: 'it waits at its hand-off', timeout: 15_000 },
        )
        .toBe(true);
      // At every frame until it has gone: what any of its animations change.
      await win.evaluate(() => {
        const look = () => {
          const changed = new Set((globalThis as TimingGlobals).openingChanged);
          const opening = document.querySelector('[data-testid="opening"]');
          if (!opening) return;
          const clip = opening.querySelector<HTMLVideoElement>('video[data-opening-clip]');
          if (clip && !clip.paused) (globalThis as TimingGlobals).openingClipPlayed = true;
          for (const animation of opening.getAnimations({ subtree: true }))
            for (const frame of (animation.effect as KeyframeEffect).getKeyframes())
              for (const key of Object.keys(frame))
                if (!['offset', 'computedOffset', 'easing', 'composite'].includes(key)) changed.add(key);
          (globalThis as TimingGlobals).openingChanged = [...changed];
          requestAnimationFrame(look);
        };
        look();
      });
      // With movement allowed the same look sees more than its fade; from the moment it stands still, a list anew.
      const whole = await win.evaluate(() => (globalThis as TimingGlobals).openingChanged ?? []);
      expect(whole, 'what changes in it, movement allowed').toContain('transform');
      await win.emulateMedia({ reducedMotion: 'reduce' });
      await expect(player).toHaveAttribute('data-opening-motion', 'still');
      await win.evaluate(() => {
        (globalThis as TimingGlobals).openingChanged = [];
        (globalThis as TimingGlobals).openingClipPlayed = false;
      });
      // It ends by itself, at its limit.
      await expect(win.getByTestId('opening-start')).toHaveCount(0, {
        timeout: OPENING_START_HOLD_MS + 10_000,
      });
      const { changed, clipPlayed } = await win.evaluate(() => ({
        changed: (globalThis as TimingGlobals).openingChanged ?? [],
        clipPlayed: (globalThis as TimingGlobals).openingClipPlayed ?? false,
      }));
      expect(changed, 'what changed in it, let go with reduced motion: its fade alone').toEqual(['opacity']);
      expect(clipPlayed, 'its push-in stayed on its first frame').toBe(false);
    } finally {
      await app.close();
    }
  });

test('startup releases the cover at its cap and lights the lamp if the photo still cannot decode', async () => {
  const first = await launchApp();
  try {
    await operatorReady(await operatorPage(first.app));
  } finally {
    await first.app.close();
  }
  // The photo's file answered PHOTO_LATE_MS late by the main process (a test switch, from the start: Session 58), so
  // it cannot have decoded when the cover lets go at its limit, whatever the page did first. Before, a decode() stalled
  // from the page itself came after the page's own call on a quick start (CI's Windows once LIVE skipped its warm-up
  // there), and the photo decoded.
  const { app } = await relaunchApp(first.userData, {
    DRASHTI_TEST_OPENING: '1',
    DRASHTI_TEST_MEDIA_DELAY_MS: String(PHOTO_LATE_MS),
  });
  try {
    const win = await operatorPage(app);
    await win.evaluate(() => {
      const probe: NonNullable<TimingGlobals['openingCap']> = {
        held: false,
        releasedAt: null,
        lampAt: null,
        photoLoadedAtRelease: null,
      };
      (globalThis as TimingGlobals).openingCap = probe;
      const root = document.documentElement;
      const keepClosed = () => root.removeAttribute('data-opened');
      new MutationObserver(keepClosed).observe(root, {
        attributes: true,
        attributeFilter: ['data-opened'],
      });
      keepClosed();

      const sample = () => {
        const player = root.querySelector('[data-testid="opening"]');
        const held = player?.getAttribute('data-opening-held');
        if (held === 'true') probe.held = true;
        if (held === 'false' && probe.releasedAt === null) {
          probe.releasedAt = performance.now();
          const photo = player?.querySelector<HTMLImageElement>('img[data-opening-photo]');
          probe.photoLoadedAtRelease = photo ? photo.complete && photo.naturalWidth > 0 : false;
        }
        if (player?.querySelector('[data-opening-lamp]')) {
          probe.lampAt ??= performance.now();
          observer.disconnect();
        }
      };
      const observer = new MutationObserver(sample);
      observer.observe(root, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['data-opening-held'],
      });
      sample();
    });

    const cover = win.getByTestId('opening-start');
    const player = cover.getByTestId('opening');
    // Its release, read from the probe's latch (above) rather than looked for, as the window's-limit test's (c21ccef51):
    // a look can miss a moment shorter than Playwright's 500 ms between two (rehearsal 2's Mac p3, 12 Dec).
    await expect
      .poll(() => win.evaluate(() => (globalThis as TimingGlobals).openingCap?.releasedAt ?? null), {
        message: 'the cover let go at its cap',
      })
      .not.toBeNull();
    await expect(player.locator('[data-opening-lamp]')).toHaveCount(1);
    const trace = await win.evaluate(() => ({
      probe: (globalThis as TimingGlobals).openingCap,
      opened: document.documentElement.hasAttribute('data-opened'),
    }));
    expect(trace.opened).toBe(false);
    expect(trace.probe).toMatchObject({ held: true, photoLoadedAtRelease: false });
    const released = trace.probe?.releasedAt;
    const lamp = trace.probe?.lampAt;
    if (typeof released !== 'number' || typeof lamp !== 'number')
      throw new Error('Opening frames were missed.');
    expect(lamp - released, 'the decode timeout starts when the cover releases').toBeGreaterThanOrEqual(500);
    await expect(cover).toHaveCount(0);
  } finally {
    await app.close();
  }
});

for (const hall of [false, true])
  test(`the opening never holds for the window’s own GPU warm-up, which begins only once it has gone${hall ? ', with a hall screen here' : ''}`, async () => {
    // Session 58 (C4, Q57-32): while the GPU makes a kind of drawing every window waits (100-600 ms each on CI's Mac), so
    // that warm-up never shares the GPU with the opening's two seconds. It was over before them until alpha.31: the
    // opening stood over the finished controls for all of it, some 1.5 s on a quick Mac and 10 s on a slow one.
    test.setTimeout(120_000);
    const screens: Record<string, string> = hall
      ? { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' }
      : {};
    const first = await launchApp(screens);
    const setUp = await operatorPage(first.app);
    await operatorReady(setUp);
    if (hall) await setUpScreen(setUp, 'Main Hall', 0);
    await first.app.close();
    // The motion probe keeps every frame of the operator window from its start (render/transition/big-moments/motion-probe.ts): the opening can
    // be over before a look from here comes.
    const { app } = await relaunchApp(first.userData, {
      ...screens,
      DRASHTI_TEST_OPENING: '1',
      DRASHTI_TEST_MOTION_PROBE: '1',
    });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const line = () => logLines(first.userData).find((l) => l.includes('Opening: ended')) ?? '';
      await expect
        .poll(line, { timeout: OPENING_START_HOLD_MS + 15_000 })
        .toMatch(/Opening: ended by itself/u);
      console.log(line());
      // Let go before its limit: held for a warm-up that itself waits for its end, it would come to that.
      expect(Number(/held (\d+) ms/u.exec(line())?.[1]), line()).toBeLessThan(OPENING_START_HOLD_MS);
      await expect(win.locator(LIVE_WARM_UP)).toHaveCount(0, { timeout: 60_000 });
      const record: ProbeRead | undefined = await win.evaluate(() =>
        window.drashtiMotionProbe?.read(0, Number.MAX_SAFE_INTEGER),
      );
      if (!record) throw new Error('The motion probe kept no record.');
      const said = (track: string) =>
        (record.states[track] ?? []).map((state, n) => ({ state, frame: record.changes[track]?.[n] ?? -1 }));
      const gone = said('opening-shown').findLast((s) => s.state === '')?.frame ?? -1;
      expect(gone, 'the frame the opening had gone at').toBeGreaterThan(0);
      const marks = said('live-warm-up').filter((s) => s.state !== '');
      // Nothing of it, its code neither, while the opening is there: the first frame seen is no change, so not kept.
      const begun = marks.find((s) => s.state !== 'waits');
      // A Mac always draws with its graphics chip, so its LIVE picture warms up; CI's Windows has nothing to warm.
      if (process.platform === 'darwin') expect(begun, 'the window warmed its GPU up').toBeDefined();
      if (begun) expect(begun.frame, `${line()}: its warm-up began after`).toBeGreaterThan(gone);
      // A lot at a time, whichever way it came to wait: with a hall screen its turn comes after the opening too.
      const lots = await win.evaluate(
        () => performance.getEntriesByName('drashti-warm-up:live-lot', 'mark').length,
      );
      if (process.platform === 'darwin') expect(lots, 'lots it was drawn in').toBeGreaterThan(20);
    } finally {
      await app.close();
    }
  });

test('the window’s own GPU warm-up gives way: nothing of it is drawn while somebody types, and then it goes on to its end', async () => {
  // It is drawn once the opening has gone, so whoever starts Drashti may be at work by then (alpha.31).
  test.skip(process.platform !== 'darwin', 'CI’s Windows draws without a graphics chip: nothing to warm');
  test.setTimeout(120_000);
  const first = await launchApp();
  await operatorReady(await operatorPage(first.app));
  await first.app.close();
  const { app } = await relaunchApp(first.userData, { DRASHTI_TEST_OPENING: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const lots = () =>
      win.evaluate(() => performance.getEntriesByName('drashti-warm-up:live-lot', 'mark').length);
    await expect.poll(lots, { timeout: 60_000, intervals: [50] }).toBeGreaterThan(0);
    await win.keyboard.press('Shift');
    await letTimePass(win, 500, 'the lot being drawn as the first press comes is drawn to its end');
    const before = await lots();
    for (let i = 0; i < 12; i++) {
      await win.keyboard.press('Shift');
      await letTimePass(win, 250, 'somebody types, four keys a second');
    }
    expect(await lots(), 'drawn while somebody typed').toBe(before);
    await expect(win.locator(LIVE_WARM_UP)).toHaveCount(0, { timeout: 60_000 });
    expect(await lots(), 'drawn once nobody did').toBeGreaterThan(before);
  } finally {
    await app.close();
  }
});

test('a countdown running in the operator window never shows another time while the window’s own GPU warm-up draws', async () => {
  // That warm-up stops the page's clock for its frames. It was under the opening's photo until alpha.31.
  test.skip(process.platform !== 'darwin', 'CI’s Windows draws without a graphics chip: nothing to warm');
  test.setTimeout(150_000);
  const first = await launchApp();
  const setUp = await operatorPage(first.app);
  await operatorReady(setUp);
  await setUp.evaluate(async () => {
    const made = await (globalThis as PageGlobals).drashti.timers.create({
      name: 'Placeholder countdown',
      kind: 'countdown',
      durationMs: 600_000,
      targetTime: null,
      allowsOverrun: false,
    });
    if (!made.ok) throw new Error('The placeholder timer was not created.');
  });
  await first.app.close();
  const { app } = await relaunchApp(first.userData, { DRASHTI_TEST_OPENING: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.getByTestId('opening-start')).toHaveCount(0, {
      timeout: OPENING_START_HOLD_MS + 15_000,
    });
    const timers = await selectLiveTool(win, 'timers');
    await timers.getByTestId('timer-row').getByRole('button', { name: 'Start', exact: true }).click();
    await win.evaluate(() => {
      const seen: number[] = [];
      (globalThis as TimingGlobals).openingCountdown = seen;
      const look = () => {
        const [minutes, seconds] = (document.querySelector('[data-testid="timer-value"]')?.textContent ?? '')
          .split(':')
          .map(Number);
        if (minutes !== undefined && seconds !== undefined) seen.push(minutes * 60 + seconds);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await letTimePass(win, 12_000, 'nothing is asked of the window meanwhile');
    const { seen, lots } = await win.evaluate(() => ({
      seen: (globalThis as TimingGlobals).openingCountdown ?? [],
      lots: performance.getEntriesByName('drashti-warm-up:live-lot', 'mark').length,
    }));
    expect(lots, 'lots drawn meanwhile').toBeGreaterThan(5);
    expect(new Set(seen).size, 'it counted').toBeGreaterThan(8);
    expect(
      seen.filter((left, n) => left > (seen[n - 1] ?? left) || left < (seen[n - 1] ?? left) - 2),
      'seconds left that did not come next',
    ).toEqual([]);
  } finally {
    await app.close();
  }
});

test('the window’s own warm-up kept drawing (a test switch): the opening moves over its photo, its hand-off waits to the window’s limit, then it goes into the window', async () => {
  // Its limit, OPENING_START_HOLD_MS, is longer than the screens' (they then play still): the window's warm-up is over by
  // its own limit before then, so only a warm-up that never ends (this switch) meets it.
  test.setTimeout(120_000);
  const first = await launchApp();
  await operatorReady(await operatorPage(first.app));
  await first.app.close();
  const { app } = await relaunchApp(first.userData, {
    DRASHTI_TEST_OPENING: '1',
    DRASHTI_TEST_HOLD_WARM_UP: '1',
  });
  try {
    const win = await operatorPage(app);
    await win.evaluate((warmUp) => {
      const probe: NonNullable<TimingGlobals['openingLimit']> = {
        cameAt: null,
        releasedAt: null,
        warmingAtRelease: null,
        photosAtRelease: null,
        moved: false,
        handedEarly: false,
      };
      (globalThis as TimingGlobals).openingLimit = probe;
      // Every frame until it is let go: whether it has begun going into the window.
      const watch = () => {
        if (probe.releasedAt !== null) return;
        const player = document.querySelector('[data-testid="opening"]');
        if (player && Number(getComputedStyle(player).opacity) < 1) probe.handedEarly = true;
        requestAnimationFrame(watch);
      };
      watch();
      const sample = () => {
        const player = document.querySelector('[data-testid="opening"]');
        if (!player) return;
        probe.cameAt ??= performance.now();
        // Let go: the cover's own player (as the test once looked for it) no longer held.
        if (
          player.getAttribute('data-opening-held') === 'false' &&
          player.closest('[data-testid="opening-start"]') !== null &&
          probe.releasedAt === null
        ) {
          probe.releasedAt = performance.now();
          probe.warmingAtRelease = document.querySelector(warmUp) !== null;
          probe.photosAtRelease = player.querySelectorAll('[data-opening-photo]').length;
        }
        if (probe.releasedAt === null && player.getAnimations({ subtree: true }).length > 0)
          probe.moved = true;
        if (probe.releasedAt === null && Number(getComputedStyle(player).opacity) < 1)
          probe.handedEarly = true;
      };
      new MutationObserver(sample).observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['data-opening-held'],
      });
      sample();
    }, LIVE_WARM_UP);
    const cover = win.getByTestId('opening-start');
    // Its release, read from the page's own latch (above) rather than looked for: once let go it is in the window
    // within its 450 ms hand-off, less than Playwright's 500 ms between two looks (m62, 12 Dec: a look missed it). The
    // same release (its player in the cover, let go), within the same limit.
    await expect
      .poll(() => win.evaluate(() => (globalThis as TimingGlobals).openingLimit?.releasedAt ?? null), {
        message: 'the opening let go of its hold',
        timeout: OPENING_START_HOLD_MS + 10_000,
      })
      .not.toBeNull();
    const probe = await win.evaluate(() => (globalThis as TimingGlobals).openingLimit);
    const came = probe?.cameAt;
    const released = probe?.releasedAt;
    if (typeof came !== 'number' || typeof released !== 'number')
      throw new Error('The opening’s hold was missed.');
    // It moved over its photo while it held (the owner, 11 Dec ~23:54), and never went into the window.
    expect(probe?.moved, 'it moved over its photo while it held').toBe(true);
    expect(probe?.handedEarly, 'it went into the window while it held').toBe(false);
    // Its limit counts from when it was asked for, a moment before this page was first looked at (at most 2 s here).
    expect(released - came, 'it held its black to the window’s limit').toBeGreaterThanOrEqual(
      OPENING_START_HOLD_MS - 2000,
    );
    expect(probe?.warmingAtRelease, 'the window’s warm-up still drew as it let go').toBe(true);
    // Then it plays its photo (read as it let go: its hand-off is over before a look could come), and ends by itself.
    expect(probe?.photosAtRelease, 'its photo as it let go').toBe(1);
    await expect(cover).toHaveCount(0, { timeout: 15_000 });
  } finally {
    await app.close();
  }
});

/** The figures in the log line of an opening that ended by itself (shared/wallpapers/opening.ts, openingFiguresWords). */
const FIGURES =
  /^Opening: ended by itself after (\d+) ms; held (\d+) ms \((all ready|its limit)\); first moved (\d+) ms after, at (\d+) ms of its (\d+); ran (\d+) ms; longest frame (\d+) ms$/u;

test('as it ends, the log says its figures: how long it held and why it let go, its first move and how far into its two seconds that was, how long it ran, its longest frame', async () => {
  // Session 58 (C4, Q57-32): the owner wants the Mac's full two seconds measured on the owner's own Mac as well as on
  // CI; these lines are how a start anywhere can be read afterwards. DRASHTI_OPENING_STARTS starts it that many times
  // (the lead's check on that Mac, loud), and DRASHTI_OPENING_OWN_PHOTO=1 with Drashti's own default photo instead of
  // the tests' placeholder (a one-off check: never kept).
  const starts = Math.max(1, Number(process.env['DRASHTI_OPENING_STARTS'] ?? '1') || 1);
  const ownPhoto = process.env['DRASHTI_OPENING_OWN_PHOTO'] === '1';
  test.setTimeout(60_000 + starts * (OPENING_START_HOLD_MS + 20_000));
  const first = await launchApp();
  await operatorReady(await operatorPage(first.app));
  await first.app.close();
  const lines = () =>
    existsSync(join(first.userData, 'logs'))
      ? logLines(first.userData)
          .map((l) => l.slice(l.indexOf('Opening: ')))
          .filter((l) => l.startsWith('Opening: ended'))
      : [];
  const said: string[] = [];
  for (let i = 0; i < starts; i++) {
    const before = lines().length;
    const { app } = await relaunchApp(first.userData, {
      DRASHTI_TEST_OPENING: '1',
      ...(ownPhoto ? { DRASHTI_TEST_OPENING_PHOTO: '' } : {}),
    });
    try {
      const win = await operatorPage(app);
      const cover = win.getByTestId('opening-start');
      await expect(cover).toBeVisible({ timeout: 15_000 });
      // It ends by itself.
      await expect(cover).toHaveCount(0, { timeout: OPENING_START_HOLD_MS + 15_000 });
      await expect.poll(() => lines().length).toBe(before + 1);
    } finally {
      await app.close();
    }
    const line = lines().at(-1) ?? '';
    said.push(line);
    console.log(`start ${String(i + 1)}: ${line}`);
    const m = FIGURES.exec(line);
    expect(m, line).not.toBeNull();
    const [after, held, , moved, at, of, ran, longest] = (m ?? []).slice(1).map(Number);
    expect(of).toBe(OPENING_MS);
    // Each figure as it can be: held within the window's limit, its first frame within its two seconds, a length.
    expect(held).toBeLessThanOrEqual(OPENING_START_HOLD_MS + 1000);
    expect(after).toBeGreaterThanOrEqual((held ?? 0) + (moved ?? 0));
    expect(at).toBeLessThanOrEqual(OPENING_MS);
    expect(ran).toBeGreaterThan(0);
    expect(longest).toBeGreaterThan(0);
  }
  await test.info().attach('opening figures', { body: said.join('\n'), contentType: 'text/plain' });
});
