import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from './a11y';
import { importAndGetIds, type PageGlobals } from './helpers';
import { makeTestTone } from './test-media';
import { launchQaApp } from './ui29-arrangement-helpers';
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
    test(`Sounddesk owns playback and keeps its fixed room in ${base} at ${size.width} × ${size.height}`, async ({
      browserName: _browserName,
    }, info) => {
      const choice = process.env[`UI29_SOUND_${base.toUpperCase()}_COMBINATION`];
      expect(choice, `The root must supply Console's own validated ${base} combination ID`).toBeTruthy();
      if (!choice) throw new Error('The required validated combination was not supplied');
      const dir = mkdtempSync(join(tmpdir(), 'ui29-sound-'));
      const { app, win } = await launchQaApp(info, join(dir, 'data'), {
        appearance: choice,
        seedPlaceholders: false,
      });
      try {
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
        const originalAudioRow = win.locator('[data-testid="time-bar-row"][data-playing="audio"]');
        await expect(originalAudioRow).toHaveCount(1);
        await expect(desk.locator('[data-testid="time-bar-row"][data-playing="audio"]')).toHaveCount(1);
        const time = originalAudioRow.getByRole('slider');
        await expect(time).toHaveAttribute('role', 'slider');
        for (const id of [
          'sound-desk-fade',
          'sound-desk-stop',
          'sound-desk-volume',
          'sound-desk-meter',
          'sound-desk-readout',
          'sound-desk-effects',
        ])
          await expect(desk.getByTestId(id)).toHaveCount(0);
        await expect(desk.locator('.sound-desk__actions')).toHaveCount(0);

        const volume = desk.getByTestId('sound-level-audio-slider');
        await expect(desk.getByTestId('sound-level-video-slider')).toBeVisible();
        await expect(volume).toHaveAttribute('type', 'range');
        await volume.focus();
        await volume.press('Home');
        await expect.poll(async () => (await snapshot(win)).sound?.levels?.audio.level).toBe(0);
        await volume.press('ArrowRight');
        await expect.poll(async () => (await snapshot(win)).sound?.levels?.audio.level).toBe(0.01);
        await desk.getByRole('button', { name: /^(Play|Pause)$/u }).click();
        await expect
          .poll(async () => (await snapshot(win)).layers.audio?.pausedAtMs !== undefined)
          .toBe(true);
        await time.press('Home');
        await time.press('ArrowRight');
        await expect.poll(async () => (await snapshot(win)).layers.audio?.pausedAtMs).toBe(5000);

        if (!(await win.getByTestId('tool-slot-audio').isVisible())) await openRegionTool(win, 'audio');
        const audio = win.getByTestId('audio-group');
        await expect(audio).toBeVisible();
        await expect(desk.getByTestId('sound-level-video-slider')).toBeVisible();
        await expect(desk.getByTestId('sound-mute-audio')).toBeVisible();
        await expect(desk.getByTestId('sound-mute-video')).toBeVisible();
        await expect(audio.getByTestId('music-playlists')).toBeVisible();
        await expect(audio.getByTestId('music-now')).toContainText('Placeholder sound');
        await expect(audio.getByTestId('music-time-bar')).toBeVisible();
        await expect(audio.getByTestId('music-play')).toBeVisible();
        await expect(audio).toContainText('Placeholder sound list');
        await expect(win.getByTestId('sound-level-audio-slider')).toHaveCount(1);
        await expect(win.getByTestId('sound-level-video-slider')).toHaveCount(1);
        await expect(originalAudioRow).toHaveCount(1);
        const output = desk.getByTestId('sound-status').or(desk.getByTestId('sound-warning'));
        await output.click();
        const screens = win.getByRole('dialog', { name: 'Screens', exact: true });
        await expect(screens).toBeVisible();
        await win.keyboard.press('Escape');
        await expect(screens).toHaveCount(0);
        await expect(output).toBeFocused();
        const open = await desk.boundingBox();
        expect(open).toEqual(before);

        await desk.getByTestId('sound-mute-video').click();
        await expect.poll(async () => (await snapshot(win)).sound?.levels?.video.muted).toBe(true);
        await desk.getByTestId('sound-mute-audio').click();
        await expect.poll(async () => (await snapshot(win)).sound?.levels?.audio.muted).toBe(true);
        await expect(desk.getByTestId('sound-mute-audio')).toHaveAttribute('data-muted', 'true');
        await expectNoSeriousA11yIssues(
          win,
          'Sounddesk and its secondary Audio controls',
          '[data-testid="sound-desk"], [data-testid="audio-group"]',
        );
        await win.getByTestId('layer-bar').locator('[data-clear-room="audio"] > button').click();
        await expect.poll(async () => (await snapshot(win)).layers.audio).toBeNull();
        expect(await desk.boundingBox()).toEqual(before);
      } finally {
        await app.close();
      }
    });
  }
}
