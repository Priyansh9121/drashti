import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from './a11y';
import { importAndGetIds, launchApp, NO_PLACEHOLDERS, operatorPage, type PageGlobals } from './helpers';
import { makeTestTone } from './test-media';
import { openRegionTool } from './ui29-tool-regions';
import { snapshot } from './time-bar-helpers';
import { sizeOperatorWindow } from './window-size';

// Run only against the assembled actual Sounddesk and its own validated Console dark/light combinations.
// These required IDs come from the root's new catalogue handoff; a core's display name is no proof of its colours.
test.use({ screenshot: 'off', trace: 'off', video: 'off' });

for (const base of ['dark', 'light'] as const) {
  for (const size of [
    { width: 1024, height: 645 },
    { width: 1280, height: 720 },
  ]) {
    test(`Sounddesk owns playback and keeps its fixed room in ${base} at ${size.width} × ${size.height}`, async () => {
      const choice = process.env[`UI29_SOUND_${base.toUpperCase()}_COMBINATION`];
      expect(choice, `The root must supply Console's own validated ${base} combination ID`).toBeTruthy();
      if (!choice) throw new Error('The required validated combination was not supplied');
      const dir = mkdtempSync(join(tmpdir(), 'ui29-sound-'));
      const { app } = await launchApp(
        { ...NO_PLACEHOLDERS, DRASHTI_TEST_APPEARANCE: choice },
        join(dir, 'data'),
      );
      try {
        const win = await operatorPage(app);
        const desk = win.getByTestId('sound-desk');
        await expect(desk).toBeVisible();
        await sizeOperatorWindow(app, win, size);
        await expect(win.locator('html')).toHaveAttribute('data-base', base);
        expect((await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.view())).choice).toBe(
          choice,
        );
        expect(
          await desk.evaluate((node) => node.closest('[data-arrangement]')?.getAttribute('data-arrangement')),
        ).toBe('console');
        const before = await desk.boundingBox();
        expect(before?.height).toBe(116);
        expect(before?.width).toBeGreaterThanOrEqual(250);

        const [mediaId] = await importAndGetIds(win, [
          makeTestTone(join(dir, 'Placeholder sound.wav'), { seconds: 120 }),
        ]);
        expect(mediaId).toBeTruthy();
        if (!mediaId) throw new Error('The placeholder tone was not imported');
        await win.evaluate(async (id) => {
          const d = (globalThis as PageGlobals).drashti;
          const made = await d.music.create('Placeholder sound list');
          if (!made.ok || !made.id) throw new Error('The placeholder audio playlist was not created');
          const added = await d.music.addTracks(made.id, [id], null);
          if (!added.ok) throw new Error(added.message);
          const played = await d.music.play(made.id);
          if (!played.ok) throw new Error(played.message);
        }, mediaId);
        await expect(desk).toContainText('Placeholder sound list');
        await expect(desk).toContainText('Placeholder sound');
        await expect(desk.getByTestId('sound-desk-time')).toHaveAttribute('role', 'slider');
        for (const id of ['sound-desk-fade', 'sound-desk-meter', 'sound-desk-readout', 'sound-desk-effects'])
          await expect(desk.getByTestId(id)).toHaveCount(0);
        await expect(desk.locator('.sound-desk__actions button')).toHaveCount(1);
        await expect(desk.locator('.sound-desk__actions button')).toHaveText('Stop');

        const volume = desk.getByTestId('sound-desk-volume');
        await expect(volume).toHaveAttribute('type', 'range');
        await volume.focus();
        await volume.press('Home');
        await expect.poll(async () => (await snapshot(win)).sound?.levels?.audio.level).toBe(0);
        await volume.press('ArrowRight');
        await expect.poll(async () => (await snapshot(win)).sound?.levels?.audio.level).toBe(0.01);
        await desk.getByTestId('sound-desk-play').click();
        await expect
          .poll(async () => (await snapshot(win)).layers.audio?.pausedAtMs !== undefined)
          .toBe(true);
        await desk.getByTestId('sound-desk-time').press('Home');
        await desk.getByTestId('sound-desk-time').press('ArrowRight');
        await expect.poll(async () => (await snapshot(win)).layers.audio?.pausedAtMs).toBe(5000);

        if (!(await win.getByTestId('tool-slot-audio').isVisible())) await openRegionTool(win, 'audio');
        const audio = win.getByTestId('audio-group');
        await expect(audio).toBeVisible();
        await expect(audio.getByTestId('sound-level-video-slider')).toBeVisible();
        await expect(audio.getByTestId('sound-mute-audio')).toBeVisible();
        await expect(audio.getByTestId('sound-mute-video')).toBeVisible();
        await expect(audio.getByTestId('music-playlists')).toBeVisible();
        await expect(audio.getByTestId('music-now')).toHaveCount(0);
        await expect(audio.getByTestId('music-time-bar')).toHaveCount(0);
        await expect(audio.getByTestId('music-play')).toHaveCount(0);
        await expect(audio.getByTestId('music-pause')).toHaveCount(0);
        await expect(win.getByTestId('sound-level-audio-slider')).toHaveCount(0);
        await expect(win.locator('[data-testid="time-bar-row"][data-playing="audio"]')).toHaveCount(0);
        const open = await desk.boundingBox();
        expect(open).toEqual(before);

        await audio.getByTestId('sound-mute-video').click();
        await expect.poll(async () => (await snapshot(win)).sound?.levels?.video.muted).toBe(true);
        await audio.getByTestId('sound-mute-audio').click();
        await expect.poll(async () => (await snapshot(win)).sound?.levels?.audio.muted).toBe(true);
        await expect(audio.getByTestId('sound-mute-audio')).toHaveAttribute('data-muted', 'true');
        await expectNoSeriousA11yIssues(
          win,
          'Sounddesk and its secondary Audio controls',
          '[data-testid="sound-desk"], [data-testid="audio-group"]',
        );
        await desk.getByTestId('sound-desk-stop').click();
        await expect.poll(async () => (await snapshot(win)).layers.audio).toBeNull();
        expect(await desk.boundingBox()).toEqual(before);
      } finally {
        await app.close();
      }
    });
  }
}
