import { expect, test } from '@playwright/test';
import { decodePng } from './png-decode';
import { letTimePass, type PageGlobals } from './helpers';
import { dispatch, snapshot } from './time-bar-helpers';
import { cueReady, setupVideoCue } from './video-cue-helpers';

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
    await win.getByRole('menuitem', { name: 'Crossfade…', exact: true }).click();
    await win.getByLabel('Crossfade seconds', { exact: true }).fill('2');
    await win.getByRole('button', { name: 'Save crossfade', exact: true }).click();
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
    for (const page of [hall, stream])
      await page.evaluate(
        ({ outgoing, until }) => {
          const frames: { at: number; ready: boolean; opacity: number }[] = [];
          (globalThis as { a30OutgoingFrames?: typeof frames }).a30OutgoingFrames = frames;
          const tick = () => {
            if (Date.now() >= until) return;
            const video = document.querySelector<HTMLVideoElement>(`video[data-media-id="${outgoing}"]`);
            frames.push({
              at: Date.now(),
              ready: !!video && video.readyState >= 2,
              opacity: video ? Number(getComputedStyle(video).opacity) : 0,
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
    const final = await snapshot(win);
    const bg = final.layers.background;
    const notices = await win.evaluate(
      () => (globalThis as { a30CutNotices?: string[] }).a30CutNotices ?? [],
    );
    await test.info().attach('a30-automatic-private-priming', {
      body: JSON.stringify({ expectedCutAt, decisions, pixels, frameTraces, final, notices }),
      contentType: 'application/json',
    });
    for (const trace of frameTraces) {
      expect(trace.length).toBeGreaterThan(20);
      for (const frame of trace) {
        expect(frame.ready, `outgoing frame available at ${frame.at}`).toBe(true);
        expect(frame.opacity).toBeGreaterThan(0);
      }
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
    expect((bg?.kind === 'media' ? bg.startedAt : Infinity) - expectedCutAt).toBeLessThanOrEqual(34);
    expect(final.videoCrossfade).toBeFalsy();
    expect(notices.filter((text) => text.includes('came in with a cut'))).toHaveLength(1);
  } finally {
    try {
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
        body: JSON.stringify({ expectedCutAt, decisions, pixels, frameTraces }),
        contentType: 'application/json',
      });
    } finally {
      await app.close();
    }
  }
});
