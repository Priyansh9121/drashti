import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { decodePng } from '../helpers/seeing/png-decode';
import { dispatch } from '../helpers/seeing/time-bar-helpers';
import { cueReady, setupVideoCue } from '../helpers/shows/video-cue-helpers';
import { beginCueDiagnostics, retainCueDiagnostics } from '../helpers/shows/video-cue-diagnostics';

test('Cue ready includes a native trimmed frame on every picture page while the audience picture stays unchanged', async () => {
  // Every picture page draws in sRGB, the colour space the audience colour below is worked out in, whatever the
  // computer's own screen is: a Display P3 Mac read 32,80,32 back as 45,79,38 (alpha.28's local F15,
  // h28-failures.md:384; C066). As transition-pixels.spec.ts pins it; the application's own defaults stay.
  const { app, win, hall, stream, ids } = await setupVideoCue(false, false, ['--force-color-profile=srgb']);
  expect(await app.evaluate(({ app }) => app.commandLine.getSwitchValue('force-color-profile'))).toBe('srgb');
  // Diagnostics only (QA23-CUEPRIME-1; alpha.22 gate 5, LIVE's cue never confirmed on CI's Windows): each picture
  // page's presented frames, frame reads, media events and visibility, and every window's own state as Cue readiness is
  // waited for. Recorded; no check changes.
  await beginCueDiagnostics([hall, win, stream]);
  const windows: unknown[] = [];
  const windowsNow = async (moment: string) => ({
    moment,
    at: Date.now(),
    windows: await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((w) => ({
        id: w.webContents.id,
        page: w.webContents.getURL().split('/').pop()?.split('?')[0],
        visible: w.isVisible(),
        focused: w.isFocused(),
        minimized: w.isMinimized(),
        bounds: w.getBounds(),
      })),
    ),
    pages: await Promise.all(
      [hall, win, stream].map((p) =>
        p.evaluate(() => ({ visibility: document.visibilityState, focus: document.hasFocus() })),
      ),
    ),
  });
  try {
    const id = ids[1] ?? '';
    await win.evaluate(
      (id) =>
        (globalThis as PageGlobals).drashti.media.setMarkers(id, {
          startMs: 1000,
          endMs: 7000,
          markers: [],
        }),
      id,
    );
    await dispatch(win, { type: 'setBackground', background: { kind: 'color', color: '#205020' } });
    for (const page of [hall, win, stream])
      await page.evaluate((id) => {
        const source = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
        if (!source?.set) throw new Error('No native media source setter');
        const observe = (v: HTMLVideoElement) => {
          const frames: number[] = [];
          const presented: VideoFrameRequestCallback = (_now, frame) => {
            frames.push(frame.mediaTime);
            v.dataset['privateNativeFrames'] = JSON.stringify(frames);
            if (Math.abs(frame.mediaTime - 1) < 0.001)
              v.dataset['privateNativeFrame'] = String(frame.mediaTime);
            else v.requestVideoFrameCallback(presented);
          };
          // Arm before src loads: a paused native frame may arrive before loadeddata is dispatched.
          v.requestVideoFrameCallback(presented);
        };
        Object.defineProperty(HTMLMediaElement.prototype, 'src', {
          ...source,
          set(this: HTMLMediaElement, value: string) {
            if (this instanceof HTMLVideoElement && this.dataset['mediaId'] === id) observe(this);
            source.set?.call(this, value);
          },
        });
      }, id);
    expect((await dispatch(win, { type: 'cueVideo', mediaId: id })).ok).toBe(true);
    windows.push(await windowsNow('cue').catch((error: unknown) => String(error)));
    await cueReady(win);
    for (const page of [hall, win, stream]) {
      const v = page.locator(`video[data-media-id="${id}"]`).first();
      await expect(
        v,
        'ready must include a native frame before Go, rather than decoding behind opacity zero',
      ).toHaveAttribute('data-private-native-frame', '1');
      await expect(v).toHaveJSProperty('paused', true);
    }
    const picture = decodePng(await hall.screenshot());
    const at = (Math.floor(picture.height / 2) * picture.width + Math.floor(picture.width / 2)) * 4;
    expect(
      [...picture.rgba.subarray(at, at + 3)],
      'the audience keeps its exact current colour while Cue prepares',
    ).toEqual([32, 80, 32]);
  } finally {
    const frames = await Promise.all(
      [hall, win, stream].map((page) =>
        page.evaluate((id) => {
          const v = document.querySelector<HTMLVideoElement>(`video[data-media-id="${id}"]`);
          return {
            nativeFrames: JSON.parse(v?.dataset['privateNativeFrames'] ?? '[]') as unknown,
            ready: v?.dataset['state'],
            at: v?.currentTime,
            paused: v?.paused,
          };
        }, ids[1] ?? ''),
      ),
    );
    await test.info().attach('s5-private-frames.json', {
      body: Buffer.from(JSON.stringify(frames)),
      contentType: 'application/json',
    });
    windows.push(await windowsNow('end').catch((error: unknown) => String(error)));
    await test.info().attach('s5-cue-windows.json', {
      body: Buffer.from(JSON.stringify(windows)),
      contentType: 'application/json',
    });
    await retainCueDiagnostics([hall, win, stream], test.info());
    await app.close();
  }
});
