import { writeFileSync } from 'node:fs';
import type { BrowserWindow } from 'electron';
import {
  captureU4Compositor,
  watchU4Media,
  type U4MediaFrame,
  type U4Presented,
} from '../old-probes/u4-compositor-evidence';
import { expect, test } from '@playwright/test';
import { decodePng } from '../helpers/seeing/png-decode';
import { letTimePass, type PageGlobals } from '../helpers/helpers';
import { dispatch, snapshot } from '../helpers/seeing/time-bar-helpers';
import { cueReady, setupVideoCue } from '../helpers/shows/video-cue-helpers';
import { openPlaylistDoor } from '../helpers/menu-more';

/*
 * A Go pressed while the stream's page re-primes a cue (alpha.30, the lead's ruling on U4's stream half, 17 Dec). The
 * stream's page says a cue ready at once while it draws none of it (the Camera layout with nothing full frame, its
 * warm-up), and takes that back once it draws it (U4): its own first frame is still to come. In alpha.29 a Go pressed
 * then was refused ("still preparing", O43: FINAL 49832364033 Mac 1, a25-ui3-followups :853), so the take-back was left
 * out and a Go cut the stream in late by its priming. Now the Go is taken and waits for that first frame (show-engine.ts
 * GO_WAITS_FOR_PRIMING_MS): every page from the one moment, the stream's own first frame before it.
 */
/**
 * A stream whose picture is slow to prime (a large file, a busy decoder): in its page, the cued video's source is set
 * this much late. A small test video primes in a few ms, under Main's own VIDEO_GO_LEAD_MS (120 ms), so no Go could be
 * seen to cut in late (sc-specs3-2's hall twin, a30-hall-cue-takeback.spec.ts, the same way). Well under Main's bound
 * (GO_WAITS_FOR_PRIMING_MS, 2 s): no notice, and far under a load's own limits.
 */
const SLOW_PRIMING_MS = 1200;

test('a Go pressed as the stream draws a cue it said ready while drawing none of it is taken, from the stream’s own first frame', async () => {
  test.setTimeout(120_000);
  const { app, win, stream, ids } = await setupVideoCue();
  try {
    const id = ids[1] ?? '';
    expect((await dispatch(win, { type: 'cueVideo', mediaId: id })).ok).toBe(true);
    await cueReady(win);
    const cue = (await snapshot(win)).videoCue;
    if (!cue) throw new Error('No cue');
    const root = stream.getByTestId('program-root');
    // Nothing on air, the Camera layout draws none of the cue: the stream's page says it ready at once.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('camera'));
    await expect(root).toHaveAttribute('data-layout', 'camera');
    await expect(stream.locator(`video[data-media-id="${id}"]`), 'none of it drawn').toHaveCount(0);
    // From now on in the stream's page: the cued video's source set SLOW_PRIMING_MS late, and when its element first
    // holds a frame of it (readyState 2 or more), on the wall clock as Main's Date.now() reads it.
    await stream.evaluate(
      ({ mediaId, lateMs }) => {
        const g = globalThis as { a30FirstFrame?: number | null };
        g.a30FirstFrame = null;
        const own:
          | {
              enumerable?: boolean;
              get?: (this: HTMLMediaElement) => string;
              set?: (this: HTMLMediaElement, url: string) => void;
            }
          | undefined = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
        const set = own?.set;
        const get = own?.get;
        if (!set || !get) throw new Error('Media src interception unavailable');
        Object.defineProperty(HTMLMediaElement.prototype, 'src', {
          configurable: true,
          enumerable: own.enumerable ?? true,
          get(this: HTMLMediaElement) {
            return get.call(this);
          },
          set(this: HTMLMediaElement, url: string) {
            if (this.dataset['mediaId'] === mediaId && url !== '')
              setTimeout(() => {
                set.call(this, url);
              }, lateMs);
            else set.call(this, url);
          },
        });
        const deadline = performance.now() + 10_000;
        const look = () => {
          const v = document.querySelector<HTMLVideoElement>(`video[data-media-id="${mediaId}"]`);
          if (v && v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA)
            g.a30FirstFrame = Math.round(performance.timeOrigin + performance.now());
          else if (performance.now() < deadline) setTimeout(look, 1);
        };
        look();
      },
      { mediaId: id, lateMs: SLOW_PRIMING_MS },
    );
    // Back to Slides: the page draws the cue and takes its early ready back (U4). Go at once, as an operator would.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('slides'));
    await expect(root).toHaveAttribute('data-layout', 'slides');
    // Await the real bridge/engine withdrawal acknowledgement before Go, so this cannot pass merely
    // because the original public ready word stayed set. The page also withdraws naturally as it draws.
    await stream.evaluate(
      (cueId) => (globalThis as PageGlobals).drashti.engine.videoCueReady(cueId, 'picture', 'withdrawn'),
      cue.id,
    );
    expect(
      await stream.evaluate(() => (globalThis as { a30FirstFrame?: number | null }).a30FirstFrame),
      'Go is pressed while this stream still has no decoded first frame',
    ).toBeNull();
    const pressedAt = Date.now();
    const go = await dispatch(win, { type: 'goVideoCue', cueId: cue.id });
    expect(go, 'the Go is taken, never refused while the stream primes').toMatchObject({ ok: true });
    await expect
      .poll(
        async () => {
          const bg = (await snapshot(win)).layers.background;
          return bg?.kind === 'media' ? bg.cueId : null;
        },
        { message: 'the cued video goes on the screens' },
      )
      .toBe(cue.id);
    const bg = (await snapshot(win)).layers.background;
    const goAt = bg?.kind === 'media' ? (bg.seek?.at ?? 0) : 0;
    const frameIn = () =>
      stream.evaluate(() => (globalThis as { a30FirstFrame?: number | null }).a30FirstFrame ?? null);
    await expect.poll(frameIn, { message: 'the stream’s page holds a frame of it' }).not.toBeNull();
    const firstFrame = await frameIn();
    const evidence = { pressedAt, firstFrame, goAt, heldMs: goAt - pressedAt, withdrawalAcknowledged: true };
    await test.info().attach('a30-stream-private-reprime', {
      body: JSON.stringify(evidence),
      contentType: 'application/json',
    });
    console.log(`A30-GO-WAITS ${JSON.stringify(evidence)}`);
    expect(goAt, 'the Go’s moment after the stream’s own first frame').toBeGreaterThanOrEqual(
      firstFrame ?? Infinity,
    );
    expect(goAt - pressedAt, 'within Main’s bound: held for that frame, not run out').toBeLessThan(2000);
  } finally {
    await app.close();
  }
});

test('automatic private priming retains the outgoing hall and stream picture until one K24c cut at the outer bound', async () => {
  test.setTimeout(120_000);
  const { app, win, hall, stream, ids } = await setupVideoCue();
  const pixels: { role: string; at: number; red: number; blue: number }[] = [];
  const decisions: { at: number; mediaId: string | null; fade: boolean }[] = [];
  let expectedCutAt: number | null = null;
  let witnessAt: number | null = null;
  type Capture = Awaited<ReturnType<typeof captureU4Compositor>>;
  const captures: Capture[] = [];
  const stopped = new Set<string>();
  const compositorHealth: Record<string, unknown>[] = [];
  const compositorReceipts: unknown[] = [];
  const evidenceErrors: string[] = [];
  const compositorPixels: {
    role: string;
    at: number | null;
    receivedAt: number;
    red: number;
    blue: number;
  }[] = [];
  const retainCompositors = async () => {
    for (const capture of captures) {
      if (stopped.has(capture.role)) continue;
      stopped.add(capture.role);
      const receipt = await capture.stop();
      compositorReceipts.push(receipt);
      try {
        await test.info().attach(`a30-compositor-${capture.role}`, {
          body: JSON.stringify(receipt),
          contentType: 'application/json',
        });
      } catch (error) {
        evidenceErrors.push(`${capture.role} attachment: ${String(error)}`);
      }
      if (!receipt.available) {
        compositorHealth.push(receipt);
        continue;
      }
      compositorHealth.push({
        role: receipt.role,
        available: true,
        startFailure: receipt.startFailure,
        localAckSettlement: 'not measured; asynchronous ACK replies may remain pending at stop',
        received: receipt.received,
        retained: receipt.frames.length,
        overflow: receipt.overflow,
        errors: receipt.errors,
        maxArrivalGapMs: Math.max(
          0,
          ...receipt.frames
            .slice(1)
            .map((frame, i) => frame.receivedAt - (receipt.frames[i]?.receivedAt ?? frame.receivedAt)),
        ),
        internalCompositorFrameLoss: 'not reported by CDP; updates only, not physical scanout',
      });
      for (const frame of receipt.frames) {
        try {
          const image = decodePng(Buffer.from(frame.data, 'base64'));
          const meta = frame.metadata as { timestamp?: unknown } | undefined;
          const candidateAt = typeof meta?.timestamp === 'number' ? meta.timestamp * 1000 : null;
          const at =
            candidateAt !== null && Math.abs(candidateAt - frame.receivedAt) < 10_000 ? candidateAt : null;
          let red = 0,
            blue = 0;
          for (const x of [0.25, 0.5, 0.75])
            for (const y of [0.25, 0.5, 0.75]) {
              const px = Math.min(
                image.width - 1,
                Math.max(
                  0,
                  Math.floor(
                    ((receipt.root.x + receipt.root.width * x) / receipt.root.viewportWidth) * image.width,
                  ),
                ),
              );
              const py = Math.min(
                image.height - 1,
                Math.max(
                  0,
                  Math.floor(
                    ((receipt.root.y + receipt.root.height * y) / receipt.root.viewportHeight) * image.height,
                  ),
                ),
              );
              const offset = (py * image.width + px) * 4;
              red += image.rgba[offset] ?? 0;
              blue += image.rgba[offset + 2] ?? 0;
            }
          compositorPixels.push({
            role: capture.role,
            at,
            receivedAt: frame.receivedAt,
            red: red / 9,
            blue: blue / 9,
          });
        } catch (error) {
          evidenceErrors.push(`${capture.role}: ${String(error)}`);
        }
      }
    }
  };
  try {
    const incoming = ids[1];
    if (!incoming) throw new Error('Missing incoming fixture');
    // Model the real early-ready/withdrawal protocol, while a genuinely undecoded incoming stream
    // element remains source-less. No fake product API or synthetic engine state is introduced.
    await stream.evaluate((id) => {
      const descriptor:
        | {
            enumerable?: boolean;
            get?: (this: HTMLMediaElement) => string;
            set?: (this: HTMLMediaElement, url: string) => void;
          }
        | undefined = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
      const get = descriptor?.get,
        set = descriptor?.set;
      if (!get || !set) throw new Error('Media source interception unavailable');
      Object.defineProperty(HTMLMediaElement.prototype, 'src', {
        configurable: true,
        enumerable: descriptor.enumerable,
        get(this: HTMLMediaElement) {
          return get.call(this);
        },
        set(this: HTMLMediaElement, url: string) {
          if (this.dataset['mediaId'] !== id || !url) set.call(this, url);
        },
      });
    }, incoming);
    await win.evaluate(() => {
      const notices: string[] = [];
      (globalThis as { a30CutNotices?: string[] }).a30CutNotices = notices;
      (globalThis as PageGlobals).drashti.app.onNotice((text) => notices.push(text));
    });
    const made = await win.evaluate(async (mediaIds) => {
      const d = (globalThis as PageGlobals).drashti;
      const created = await d.playlists.create('Placeholder automatic priming', null, false);
      if (!created.ok) throw new Error(created.message);
      const id = created.ids[0] ?? '';
      const added = await d.playlists.addItems(
        id,
        null,
        mediaIds.map((mediaId) => ({ kind: 'media', mediaId })),
      );
      if (!added.ok) throw new Error(added.message);
      await d.playlists.setWhenEnds(added.ids[0] ?? '', 'next');
      return { id, first: added.ids[0] ?? '' };
    }, ids);
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder automatic priming' }).click();
    await win.getByRole('button', { name: 'Playlist actions' }).click();
    await openPlaylistDoor(win, 'How it plays');
    await win.getByRole('menuitem', { name: 'Crossfade…', exact: true }).click();
    await win.getByLabel('Crossfade seconds', { exact: true }).fill('2');
    await win.getByRole('button', { name: 'Save crossfade', exact: true }).click();
    for (const [role, page] of [
      ['hall', hall],
      ['stream', stream],
    ] as const) {
      await watchU4Media(page, ids[0] ?? '');
      captures.push(await captureU4Compositor(app, page, role));
    }
    expect((await dispatch(win, { type: 'playItem', playlistId: made.id, itemId: made.first })).ok).toBe(
      true,
    );
    await expect.poll(async () => (await snapshot(win)).videoCue?.automatic ?? null).not.toBeNull();
    const cue = (await snapshot(win)).videoCue;
    if (!cue?.automatic) throw new Error('No automatic cue');
    for (const page of [hall, stream])
      await expect
        .poll(() =>
          page
            .locator(`video[data-media-id="${ids[0]}"]`)
            .evaluateAll((videos) =>
              videos.some(
                (video) =>
                  (video as HTMLVideoElement).readyState >= 2 && Number(getComputedStyle(video).opacity) > 0,
              ),
            ),
        )
        .toBe(true);
    await stream.evaluate(
      (cueId) => (globalThis as PageGlobals).drashti.engine.videoCueReady(cueId, 'picture', true),
      cue.id,
    );
    await cueReady(win);
    await stream.evaluate(
      (cueId) => (globalThis as PageGlobals).drashti.engine.videoCueReady(cueId, 'picture', 'withdrawn'),
      cue.id,
    );
    await expect.poll(() => stream.locator(`video[data-media-id="${incoming}"]`).count()).toBeGreaterThan(0);
    expect(
      await stream
        .locator(`video[data-media-id="${incoming}"]`)
        .evaluateAll((videos) => videos.every((v) => (v as HTMLVideoElement).readyState < 2)),
    ).toBe(true);
    // Eight-second outgoing fixture, two-second crossfade: auto moment + fade + K24c hold.
    expectedCutAt = cue.automatic.at + cue.automatic.durationMs + 2000;
    witnessAt = Date.now();
    for (const page of [hall, stream])
      await page.evaluate(
        ({ outgoing, until }) => {
          const frames: (U4MediaFrame & { retainedPresented: boolean; sourceStable: boolean })[] = [];
          (globalThis as { a30OutgoingFrames?: typeof frames }).a30OutgoingFrames = frames;
          const presented = (globalThis as { a30U4LastPresented?: WeakMap<HTMLVideoElement, U4Presented> })
            .a30U4LastPresented;
          let held: { video: HTMLVideoElement; src: string; frame: U4Presented } | null = null;
          const invalidated = new WeakMap<HTMLVideoElement, U4Presented | null>();
          const reset = (event: Event) => {
            const video = event.target;
            if (!(video instanceof HTMLVideoElement) || video.dataset['mediaId'] !== outgoing) return;
            invalidated.set(video, presented?.get(video) ?? null);
            if (held?.video === video) held = null;
          };
          for (const event of ['loadstart', 'emptied']) document.addEventListener(event, reset, true);
          const tick = () => {
            if (Date.now() >= until) {
              for (const event of ['loadstart', 'emptied']) document.removeEventListener(event, reset, true);
              return;
            }
            const video = document.querySelector<HTMLVideoElement>(`video[data-media-id="${outgoing}"]`);
            const quality = video?.getVideoPlaybackQuality();
            const receipt = video ? presented?.get(video) : undefined;
            const opacity = video ? Number(getComputedStyle(video).opacity) : 0;
            if (
              video &&
              video.readyState >= 2 &&
              receipt &&
              receipt !== invalidated.get(video) &&
              video.currentSrc
            )
              held = { video, src: video.currentSrc, frame: receipt };
            const sourceStable = !!video && held?.video === video && held.src === video.currentSrc;
            // The focused native readback below proves that HAVE_METADATA during a genuine correction seek
            // retains the already-presented texture. Never accept an unpresented/reset/replaced source,
            // HAVE_NOTHING, a hidden element, or dimensions lost with its decoded picture.
            const retainedPresented =
              !!video &&
              video.readyState === 1 &&
              video.seeking &&
              sourceStable &&
              !!receipt &&
              receipt !== invalidated.get(video) &&
              receipt.wall >= (held?.frame.wall ?? Infinity) &&
              video.isConnected &&
              video.videoWidth > 0 &&
              video.videoHeight > 0 &&
              opacity > 0;
            frames.push({
              at: Date.now(),
              ready: !!video && (video.readyState >= 2 || retainedPresented),
              retainedPresented,
              sourceStable,
              opacity,
              readyState: video?.readyState ?? null,
              seeking: video?.seeking ?? null,
              currentSrc: video?.currentSrc ?? null,
              currentTime: video?.currentTime ?? null,
              paused: video?.paused ?? null,
              ended: video?.ended ?? null,
              quality: quality
                ? {
                    total: quality.totalVideoFrames,
                    dropped: quality.droppedVideoFrames,
                    createdAt: quality.creationTime,
                  }
                : null,
              presented: video ? (presented?.get(video) ?? null) : null,
            });
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        },
        { outgoing: ids[0], until: expectedCutAt },
      );
    while (Date.now() < expectedCutAt) {
      const state = await snapshot(win);
      const bg = state.layers.background;
      decisions.push({
        at: Date.now(),
        mediaId: bg?.kind === 'media' ? bg.mediaId : null,
        fade: !!state.videoCrossfade,
      });
      for (const [role, page] of [
        ['hall', hall],
        ['stream', stream],
      ] as const) {
        const png = await page.getByTestId(role === 'hall' ? 'output-root' : 'program-root').screenshot();
        if (pixels.length % 10 < 2)
          await test
            .info()
            .attach(`a30-${role}-outgoing-${pixels.length}`, { body: png, contentType: 'image/png' });
        const image = decodePng(png);
        // Mean of a 3x3 interior grid stays red-dominant even when the fixture's narrow white bar
        // crosses one column. A lit incoming blue image must not pass as the retained outgoing red.
        let red = 0,
          blue = 0;
        for (const x of [0.25, 0.5, 0.75])
          for (const y of [0.25, 0.5, 0.75]) {
            const at = (Math.floor(image.height * y) * image.width + Math.floor(image.width * x)) * 4;
            red += image.rgba[at] ?? 0;
            blue += image.rgba[at + 2] ?? 0;
          }
        pixels.push({ role, at: Date.now(), red: red / 9, blue: blue / 9 });
      }
      await letTimePass(win, 100, 'sample the retained outgoing picture throughout the real automatic wait');
    }
    await expect
      .poll(
        async () => {
          const bg = (await snapshot(win)).layers.background;
          return bg?.kind === 'media' ? bg.mediaId : null;
        },
        { intervals: [16] },
      )
      .toBe(incoming);
    const frameTraces = await Promise.all(
      [hall, stream].map((page) =>
        page.evaluate(
          () =>
            (globalThis as { a30OutgoingFrames?: { at: number; ready: boolean; opacity: number }[] })
              .a30OutgoingFrames ?? [],
        ),
      ),
    );
    await retainCompositors();
    const mediaEvents = await Promise.all(
      [hall, stream].map((page) =>
        page.evaluate(() => ({
          events:
            (globalThis as { a30OutgoingEvents?: { at: number; event: string }[] }).a30OutgoingEvents ?? [],
          overflow: (globalThis as { a30U4EventOverflow?: number }).a30U4EventOverflow ?? 0,
          coverage:
            (
              globalThis as {
                a30U4MediaCoverage?: {
                  installedAt: number;
                  until: number;
                  expiredAt: number | null;
                  errors: string[];
                };
              }
            ).a30U4MediaCoverage ?? null,
        })),
      ),
    );
    const final = await snapshot(win);
    const bg = final.layers.background;
    const notices = await win.evaluate(
      () => (globalThis as { a30CutNotices?: string[] }).a30CutNotices ?? [],
    );
    await test.info().attach('a30-automatic-private-priming', {
      body: JSON.stringify({
        expectedCutAt,
        witnessAt,
        decisions,
        pixels,
        frameTraces,
        mediaEvents,
        compositorPixels,
        compositorHealth,
        evidenceErrors,
        final,
        notices,
      }),
      contentType: 'application/json',
    });
    expect(evidenceErrors, 'evidence retention/decoding must not fail quietly').toEqual([]);
    expect(compositorHealth).toHaveLength(2);
    for (const health of compositorHealth) {
      expect(health['available'], `${String(health['role'])} compositor capture available`).toBe(true);
      expect(health['startFailure']).toBeNull();
      expect(health['overflow']).toBe(0);
      expect(health['errors']).toEqual([]);
      const frames = compositorPixels.filter((frame) => frame.role === health['role']);
      expect(
        frames.filter((frame) => frame.at === null),
        'all compositor timestamps classified',
      ).toEqual([]);
      expect(
        frames.filter(
          (frame) =>
            frame.at !== null && frame.at >= (witnessAt ?? Infinity) && frame.at < (expectedCutAt ?? 0),
        ).length,
        `${String(health['role'])} has actual in-window compositor evidence`,
      ).toBeGreaterThan(0);
    }
    for (const media of mediaEvents) {
      expect(media.overflow).toBe(0);
      expect(media.coverage?.errors).toEqual([]);
      expect(media.coverage?.until ?? 0, 'media watcher covers the whole hold').toBeGreaterThanOrEqual(
        expectedCutAt,
      );
      if (media.coverage?.expiredAt !== null && media.coverage?.expiredAt !== undefined)
        expect(media.coverage.expiredAt).toBeGreaterThanOrEqual(expectedCutAt);
      expect(
        media.events.some(
          (event) =>
            event.event === 'video-frame' &&
            event.at >= (witnessAt ?? Infinity) &&
            event.at < (expectedCutAt ?? 0),
        ),
        'native video presentation evidence exists in the hold',
      ).toBe(true);
    }
    for (const trace of frameTraces) {
      expect(trace.length).toBeGreaterThan(20);
      for (const frame of trace) {
        expect(frame.ready, `outgoing frame available at ${frame.at}`).toBe(true);
        expect(frame.opacity).toBeGreaterThan(0);
      }
    }
    for (const pixel of compositorPixels.filter(
      (sample) =>
        sample.at !== null && sample.at >= (witnessAt ?? Infinity) && sample.at < (expectedCutAt ?? 0),
    )) {
      expect(pixel.red + pixel.blue, `${pixel.role} compositor picture at ${pixel.at}`).toBeGreaterThan(140);
      expect(pixel.red - pixel.blue, `${pixel.role} compositor retains outgoing red`).toBeGreaterThan(40);
    }
    expect(decisions.length).toBeGreaterThan(5);
    for (const decision of decisions.filter((sample) => sample.at < (expectedCutAt ?? 0))) {
      expect(decision.mediaId).toBe(ids[0]);
      expect(decision.fade).toBe(false);
    }
    for (const pixel of pixels.filter((sample) => sample.at < (expectedCutAt ?? 0))) {
      expect(pixel.red + pixel.blue, `${pixel.role} retained picture at ${pixel.at}`).toBeGreaterThan(140);
      expect(pixel.red - pixel.blue, `${pixel.role} retains outgoing red, not incoming blue`).toBeGreaterThan(
        40,
      );
    }
    expect(bg?.kind === 'media' ? bg.startedAt : null).toBeGreaterThanOrEqual(expectedCutAt);
    expect(
      bg?.kind === 'media' ? bg.seek : undefined,
      'the existing step/cut schedules no seek',
    ).toBeUndefined();
    expect((bg?.kind === 'media' ? bg.startedAt : Infinity) - expectedCutAt).toBeLessThanOrEqual(34);
    expect(final.videoCrossfade).toBeFalsy();
    expect(notices.filter((text) => text.includes('came in with a cut'))).toHaveLength(1);
  } finally {
    try {
      await retainCompositors();
      const mediaEvents = await Promise.all(
        [hall, stream].map((page) =>
          page
            .evaluate(() => ({
              events:
                (globalThis as { a30OutgoingEvents?: { at: number; event: string }[] }).a30OutgoingEvents ??
                [],
              overflow: (globalThis as { a30U4EventOverflow?: number }).a30U4EventOverflow ?? 0,
              coverage:
                (
                  globalThis as {
                    a30U4MediaCoverage?: {
                      installedAt: number;
                      until: number;
                      expiredAt: number | null;
                      errors: string[];
                    };
                  }
                ).a30U4MediaCoverage ?? null,
            }))
            .catch((error: unknown) => ({ unavailable: String(error) })),
        ),
      );
      const frameTraces = await Promise.all(
        [hall, stream].map((page) =>
          page
            .evaluate(
              () =>
                (globalThis as { a30OutgoingFrames?: { at: number; ready: boolean; opacity: number }[] })
                  .a30OutgoingFrames ?? [],
            )
            .catch((error: unknown) => ({ unavailable: String(error) })),
        ),
      );
      await test.info().attach('a30-automatic-private-priming-partial', {
        body: JSON.stringify({
          expectedCutAt,
          witnessAt,
          decisions,
          pixels,
          frameTraces,
          mediaEvents,
          compositorPixels,
          compositorHealth,
          compositorReceipts,
          evidenceErrors,
        }),
        contentType: 'application/json',
      });
    } finally {
      await app.close();
    }
  }
});

// readyState describes the decoder's current seek target, not the already-presented
// texture. Freeze a genuine post-presentation seek and read the native compositor
// independently, outside the automatic-cut timing case above.
test('a real correction seek retains the already-presented stream texture while its decoder has only metadata', async () => {
  test.setTimeout(120_000);
  const { app, win, stream, ids } = await setupVideoCue();
  const native = await app.browserWindow(stream);
  try {
    const outgoing = ids[0] ?? '';
    await watchU4Media(stream, outgoing);
    const box = await stream.getByTestId('program-root').boundingBox();
    if (!box) throw new Error('No stream surface');
    await native.evaluate(async (window: BrowserWindow) => {
      const owned = window as BrowserWindow & { a30SeekCapture?: unknown };
      const debug = window.webContents.debugger;
      if (debug.isAttached()) throw new Error('Correction proof debugger already attached');
      debug.attach('1.3');
      debug.on('message', (_event, method, params) => {
        if (method !== 'Debugger.paused') return;
        void (async () => {
          try {
            const callFrames = (params as { callFrames: { callFrameId: string }[] }).callFrames;
            const state = (await debug.sendCommand('Debugger.evaluateOnCallFrame', {
              callFrameId: callFrames[0]?.callFrameId,
              expression: 'JSON.stringify(globalThis.a30SeekWitness)',
              returnByValue: true,
            })) as { result: { value: string } };
            const before = Date.now();
            const image = await window.webContents.capturePage();
            const afterState = (await debug.sendCommand('Debugger.evaluateOnCallFrame', {
              callFrameId: callFrames[0]?.callFrameId,
              expression:
                "JSON.stringify({readyState:globalThis.a30SeekIdentity.video.readyState,seeking:globalThis.a30SeekIdentity.video.seeking,sameNode:document.querySelector('video[data-media-id]') === globalThis.a30SeekIdentity.video,currentSrc:globalThis.a30SeekIdentity.video.currentSrc,resets:globalThis.a30SeekIdentity.resets})",
              returnByValue: true,
            })) as { result: { value: string } };
            owned.a30SeekCapture = {
              afterState: JSON.parse(afterState.result.value) as unknown,
              state: JSON.parse(state.result.value) as unknown,
              before,
              after: Date.now(),
              png: image.toPNG().toString('base64'),
            };
          } catch (error) {
            owned.a30SeekCapture = { error: String(error) };
          } finally {
            await debug.sendCommand('Debugger.resume');
          }
        })();
      });
      await debug.sendCommand('Debugger.enable');
    });
    await stream.evaluate((outgoing) => {
      let captured = false;
      document.addEventListener(
        'seeking',
        (event) => {
          const video = event.target;
          if (captured || !(video instanceof HTMLVideoElement) || video.dataset['mediaId'] !== outgoing)
            return;
          const presented = (
            globalThis as { a30U4LastPresented?: WeakMap<HTMLVideoElement, U4Presented> }
          ).a30U4LastPresented?.get(video);
          if (!presented || presented.mediaTime <= 0.3 || video.readyState !== 1 || !video.seeking) return;
          const identity = (
            globalThis as { a30SeekIdentity?: { video: HTMLVideoElement; src: string; resets: number } }
          ).a30SeekIdentity;
          if (!identity) return;
          captured = true;
          (globalThis as { a30SeekWitness?: unknown }).a30SeekWitness = {
            at: Date.now(),
            sameNode: identity.video === video,
            sameSource: identity.src === video.currentSrc,
            resets: identity.resets,
            connected: video.isConnected,
            readyState: video.readyState,
            seeking: video.seeking,
            currentTime: video.currentTime,
            currentSrc: video.currentSrc,
            width: video.videoWidth,
            height: video.videoHeight,
            opacity: Number(getComputedStyle(video).opacity),
            presented,
          };
          // The native readback must occur while this genuine seek remains pending.
          // eslint-disable-next-line no-debugger
          debugger;
        },
        true,
      );
    }, outgoing);
    expect((await dispatch(win, { type: 'cueVideo', mediaId: outgoing })).ok).toBe(true);
    await cueReady(win);
    const cue = (await snapshot(win)).videoCue;
    if (!cue) throw new Error('No outgoing cue');
    expect((await dispatch(win, { type: 'goVideoCue', cueId: cue.id })).ok).toBe(true);
    const outgoingVideo = stream.locator(`video[data-media-id="${outgoing}"]`).first();
    await expect
      .poll(() => outgoingVideo.evaluate((video: HTMLVideoElement) => video.currentTime))
      .toBeGreaterThan(0.4);
    const current = await outgoingVideo.evaluate((video: HTMLVideoElement) => {
      const identity = { video, src: video.currentSrc, resets: 0 };
      (globalThis as { a30SeekIdentity?: typeof identity }).a30SeekIdentity = identity;
      for (const event of ['loadstart', 'emptied']) video.addEventListener(event, () => identity.resets++);
      return video.currentTime;
    });
    expect(
      (
        await dispatch(win, {
          type: 'moveTo',
          playing: { layer: 'background' },
          toMs: Math.round((current + 0.2) * 1000),
        })
      ).ok,
    ).toBe(true);
    const capture = async () =>
      native.evaluate(
        (window: BrowserWindow) =>
          (window as BrowserWindow & { a30SeekCapture?: unknown }).a30SeekCapture ?? null,
      );
    await expect
      .poll(capture, {
        timeout: 15_000,
        message: 'native pixels captured during a genuine post-presentation correction seek',
      })
      .not.toBeNull();
    const evidence = (await capture()) as {
      error?: string;
      state: {
        sameNode: boolean;
        sameSource: boolean;
        resets: number;
        connected: boolean;
        readyState: number;
        seeking: boolean;
        currentTime: number;
        currentSrc: string;
        width: number;
        height: number;
        opacity: number;
        presented: U4Presented;
      };
      afterState: {
        readyState: number;
        seeking: boolean;
        sameNode: boolean;
        currentSrc: string;
        resets: number;
      };
      before: number;
      after: number;
      png: string;
    };
    expect(evidence.error).toBeUndefined();
    expect(evidence.state.sameNode).toBe(true);
    expect(evidence.state.sameSource).toBe(true);
    expect(evidence.state.resets).toBe(0);
    expect(evidence.state.connected).toBe(true);
    expect(evidence.afterState.readyState).toBe(1);
    expect(evidence.afterState.seeking).toBe(true);
    expect(evidence.afterState.sameNode).toBe(true);
    expect(evidence.afterState.currentSrc).toBe(evidence.state.currentSrc);
    expect(evidence.afterState.resets).toBe(0);
    expect(evidence.state.readyState).toBe(1);
    expect(evidence.state.seeking).toBe(true);
    expect(evidence.state.currentSrc).not.toBe('');
    expect(evidence.state.width).toBeGreaterThan(0);
    expect(evidence.state.height).toBeGreaterThan(0);
    expect(evidence.state.opacity).toBeGreaterThan(0);
    expect(evidence.state.presented.presentedFrames).toBeGreaterThan(0);
    expect(evidence.state.currentTime - evidence.state.presented.mediaTime).toBeGreaterThan(2 / 30);
    const png = Buffer.from(evidence.png, 'base64');
    writeFileSync(test.info().outputPath('correction-seek-native.png'), png);
    writeFileSync(
      test.info().outputPath('correction-seek-native.json'),
      JSON.stringify({ ...evidence, png: undefined }, null, 2),
    );
    await test.info().attach('correction-seek-native-pixels', { body: png, contentType: 'image/png' });
    await test.info().attach('correction-seek-native-state', {
      body: JSON.stringify({ ...evidence, png: undefined }),
      contentType: 'application/json',
    });
    const image = decodePng(png);
    const viewport = await stream.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    let red = 0,
      blue = 0;
    for (const x of [0.25, 0.5, 0.75])
      for (const y of [0.25, 0.5, 0.75]) {
        const px = Math.floor(((box.x + box.width * x) / viewport.width) * image.width);
        const py = Math.floor(((box.y + box.height * y) / viewport.height) * image.height);
        const offset = (py * image.width + px) * 4;
        red += image.rgba[offset] ?? 0;
        blue += image.rgba[offset + 2] ?? 0;
      }
    expect(
      (red + blue) / 9,
      'native compositor has neither a black nor white missing-video frame',
    ).toBeGreaterThan(140);
    expect((red - blue) / 9, 'native compositor retains the actual outgoing red texture').toBeGreaterThan(40);
  } finally {
    await native
      .evaluate(async (window: BrowserWindow) => {
        const debug = window.webContents.debugger;
        if (debug.isAttached()) {
          await debug.sendCommand('Debugger.resume').catch(() => undefined);
          debug.detach();
        }
      })
      .catch(() => undefined);
    await app.close();
  }
});
