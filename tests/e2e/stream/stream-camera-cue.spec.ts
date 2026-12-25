import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { dispatch, snapshot } from '../helpers/seeing/time-bar-helpers';
import { setupVideoCue } from '../helpers/shows/video-cue-helpers';
import { allowTestTime, STRICT, vmCapTimed, waitsFor } from '../helpers/ci-virtual-mac';

const CAMERA_CUE_VM_CAP = 'CAMERA-CUE-VM-CAP';
const timed = vmCapTimed(CAMERA_CUE_VM_CAP);

/*
 * The stream in the Camera layout, nothing full frame on it (alpha.29, bh-video, K19; the lead: "lyrics over a background
 * playlist while streaming in Camera layout is a likely Sabha setup"). Main waits for the stream's page for every cue
 * (index.ts videoCueParticipants), but only a Scene's BackgroundMedia says a cue's first frame, and the Camera layout draws
 * a Scene only with a picture full frame (shared/screens/program.ts programPicture): under a slide's words, Blackout or the
 * Wallpaper, the page drew none of a cued video and never said it ready, so its Go was refused until Cancel. The same in
 * alpha.27 and .28. The page now says a cue it draws none of ready at once (program/main.tsx drawsCue), as during its
 * warm-up: it shows none of it.
 *
 * A playlist's automatic crossfade is not held this way: it runs only with nothing over the video (show-engine.ts
 * automaticVideoCue: no slide, cover or PiP; under a slide the video holds at its end, videoEndFor), and then the Camera
 * layout draws that video full frame, so the page says its first frame as in the Slides layout.
 */

const video = (page: Page, id: string) => page.locator(`video[data-media-id="${id}"]`).first();

async function inCamera() {
  const set = await setupVideoCue();
  await set.win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('camera'));
  await expect(set.stream.getByTestId('program-root')).toHaveAttribute('data-layout', 'camera');
  return set;
}

/** The stream's page draws none of the background: the camera, nothing full frame. */
async function nothingFullFrame(stream: Page): Promise<void> {
  const picture = stream.getByTestId('program-picture');
  await expect(picture).toHaveAttribute('data-kind', 'camera');
  await expect(picture, 'nothing full frame: the stream draws none of the background').toHaveAttribute(
    'data-full',
    '',
  );
}

const over = { words: 'a slide’s words', Blackout: 'Blackout', Wallpaper: 'the Wallpaper' } as const;

for (const [what, named] of Object.entries(over) as [keyof typeof over, string][])
  test(`Camera layout under ${named}: a video cued under it is ready, and Go puts it up`, async () => {
    test.setTimeout(120_000);
    const { app, win, hall, stream, ids } = await inCamera();
    try {
      if (what === 'words') {
        const kirtan = await win.evaluate(
          async () =>
            (await (globalThis as PageGlobals).drashti.library.listPresentations()).find((p) =>
              p.name.startsWith('Sample kirtan'),
            )?.id ?? '',
        );
        if (!kirtan) throw new Error('No Sample kirtan');
        // O90 (the lead's ruling of 18 Dec 2026, O40's shape): on CI's virtual Mac alone the stream's page draws the
        // slide's words within its allowance (60 s) and the test's timeout widens by as much, said in a
        // CAMERA-CUE-VM-CAP line: GA29s's Mac part 9 (job 154494530039) had none at 20 s once (passed on retry). 20 s
        // everywhere else, as before.
        const waits = await waitsFor(win);
        allowTestTime(CAMERA_CUE_VM_CAP, waits, 1);
        await dispatch(win, { type: 'goLive', presentationId: kirtan, slideIndex: 0 });
        await timed(waits, 'the stream draws the slide’s words', STRICT.drawMs, () =>
          expect(stream.getByTestId('lower-third')).toBeVisible({ timeout: waits.drawMs }),
        );
      } else
        await dispatch(
          win,
          what === 'Blackout' ? { type: 'setBlackout', on: true } : { type: 'setWallpaper', on: true },
        );
      await nothingFullFrame(stream);
      const cued = ids[1] ?? '';
      await dispatch(win, { type: 'cueVideo', mediaId: cued });
      let waited: { id: string; required: string[]; ready: string[] } | null = null;
      await expect
        .poll(
          async () => {
            const cue = (await snapshot(win)).videoCue;
            if (!cue) return false;
            waited = { id: cue.id, required: cue.required, ready: cue.ready };
            return !cue.error && cue.required.every((p) => cue.ready.includes(p));
          },
          { timeout: 15_000 },
        )
        .toBe(true)
        .catch(() => undefined);
      const cue = waited as { id: string; required: string[]; ready: string[] } | null;
      if (!cue) throw new Error('No cue');
      const go = await win.evaluate(
        (cueId) => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'goVideoCue', cueId }),
        cue.id,
      );
      expect(go, `Go on the cue under ${named} (the cue waited: ${JSON.stringify(cue)})`).toMatchObject({
        ok: true,
      });
      await expect
        .poll(async () => {
          const s = await snapshot(win);
          return s.layers.background?.kind === 'media' ? s.layers.background.mediaId : null;
        })
        .toBe(cued);
      await expect(video(hall, cued)).toHaveJSProperty('paused', false);
    } finally {
      await app.close();
    }
  });
