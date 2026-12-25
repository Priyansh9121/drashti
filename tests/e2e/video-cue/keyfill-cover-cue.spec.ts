import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  testDisplays,
} from '../helpers/helpers';
import { makeTestVideo } from '../helpers/shows/test-media';
import { dispatch, snapshot } from '../helpers/seeing/time-bar-helpers';

/*
 * K27, K19's hall twin (alpha.29, bh-video; sc-rvmaxk-2's suspicion, the lead's probe): a key and fill group's two
 * outputs draw nothing of the show under Blackout or the Wallpaper (render/Scene.tsx `off`: no BackgroundPicture), so
 * nothing there primed or said a cued video's first frame, while Main waits for both (role keyfill is a hall group, not
 * Stage: engine/videos/cue-participants.ts). A video cued under the cover held its Go for good ("The video is still
 * preparing"), waiting on the fill and the key alone. Such a screen now says a cue ready at once while it draws none of
 * it (output/main.tsx, as during its warm-up). A key and fill pair draws the words and messages alone (looks.ts
 * roleLook: the switcher has the video), so it never shows the video: it primes it unseen to say its first frame. The
 * case with no cover is the control: the fill and the key say their own first frames, as before. Go takes the cover off
 * (one-at-a-time.ts), and LIVE plays the video. (A playlist's automatic crossfade never runs under a cover:
 * show-engine.ts automaticVideoCue.)
 */

const TWO_OUTPUTS = { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' };

async function outputFor(app: ElectronApplication, screenId: string): Promise<Page> {
  let found: Page | undefined;
  await expect
    .poll(async () => {
      for (const p of outputPages(app))
        if ((await p.getByTestId('output-root').getAttribute('data-screen')) === screenId) found = p;
      return found !== undefined;
    })
    .toBe(true);
  if (!found) throw new Error(`no output for ${screenId}`);
  return found;
}

/** A key and fill group on the two displays: its fill and key outputs (as keyfill.spec.ts). */
async function keyFillPair(app: ElectronApplication, win: Page): Promise<{ fill: Page; key: Page }> {
  const on = (await testDisplays(win)).map((x) => x.id);
  const screens = await win.evaluate(async (on) => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.screens.createGroup('Placeholder switcher');
    if (!made.ok) throw new Error(made.message);
    const group = made.snapshot.groups.find((g) => g.name === 'Placeholder switcher');
    const role = await d.screens.setGroupRole(group?.id ?? '', 'keyfill');
    if (!role.ok) throw new Error(role.message);
    for (const id of on) {
      const used = await d.screens.assignDisplay(group?.id ?? '', id, { coverOperator: true });
      if (!used.ok) throw new Error(used.message);
    }
    return (await d.screens.get()).groups.find((g) => g.id === group?.id)?.screens ?? [];
  }, on);
  expect(screens.map((s) => s.feed)).toEqual(['fill', 'key']);
  const fill = await outputFor(app, screens[0]?.id ?? '');
  const key = await outputFor(app, screens[1]?.id ?? '');
  for (const p of [fill, key]) await outputReady(p);
  return { fill, key };
}

for (const cover of ['none', 'Blackout', 'Wallpaper'] as const)
  test(`a key and fill group, ${cover === 'none' ? 'no cover' : `under ${cover === 'Blackout' ? 'Blackout' : 'the Wallpaper'}`}: a cued video is ready, and Go puts it up`, async () => {
    test.setTimeout(120_000);
    const { app } = await launchApp(TWO_OUTPUTS);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const dir = mkdtempSync(join(tmpdir(), 'drashti-keyfill-cue-'));
      const video = await makeTestVideo(win, join(dir, 'Placeholder red.webm'), {
        seconds: 8,
        hue: 0,
        tone: 440,
      });
      const [cued = ''] = await importAndGetIds(win, [video]);
      const { fill, key } = await keyFillPair(app, win);
      if (cover !== 'none') {
        await dispatch(
          win,
          cover === 'Blackout' ? { type: 'setBlackout', on: true } : { type: 'setWallpaper', on: true },
        );
        // The keyed Scene is off: nothing of the show there, BackgroundPicture not mounted.
        for (const p of [fill, key]) await expect(p.locator('[data-off="true"]')).toHaveCount(1);
      }
      await dispatch(win, { type: 'cueVideo', mediaId: cued });
      let waited: { id: string; required: string[]; ready: string[]; error?: string } | null = null;
      await expect
        .poll(
          async () => {
            const cue = (await snapshot(win)).videoCue;
            if (!cue) return false;
            waited = { id: cue.id, required: cue.required, ready: cue.ready, error: cue.error };
            return !cue.error && cue.required.every((p) => cue.ready.includes(p));
          },
          { timeout: 15_000 },
        )
        .toBe(true)
        .catch(() => undefined);
      const cue = waited as { id: string; required: string[]; ready: string[]; error?: string } | null;
      if (!cue) throw new Error('No cue');
      const go = await win.evaluate(
        (cueId) => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'goVideoCue', cueId }),
        cue.id,
      );
      expect(go, `Go, ${cover} (the cue waited: ${JSON.stringify(cue)})`).toMatchObject({ ok: true });
      await expect
        .poll(async () => {
          const s = await snapshot(win);
          return s.layers.background?.kind === 'media' ? s.layers.background.mediaId : null;
        })
        .toBe(cued);
      // Go took the cover off, and the fill and the key draw the show again (their words and messages).
      const after = await snapshot(win);
      expect({ blackout: after.blackout, wallpaper: after.wallpaper }).toEqual({
        blackout: false,
        wallpaper: false,
      });
      for (const p of [fill, key]) await expect(p.locator('[data-off="true"]')).toHaveCount(0);
      await expect(
        win
          .locator(`[data-testid="live-preview"] [data-layer="background"] video[data-media-id="${cued}"]`)
          .first(),
      ).toHaveJSProperty('paused', false);
    } finally {
      await app.close();
    }
  });
