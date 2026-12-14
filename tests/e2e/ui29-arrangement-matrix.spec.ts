import assert from 'node:assert/strict';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yIssues } from './a11y';
import { EXPECTED_LIVE_TOOLS, messagesArrived } from './live-tools';
import { assertChosenToolRegion, openRegionTool } from './ui29-tool-regions';
import { makeTestTone } from './test-media';
import type { PageGlobals } from './helpers';
import { QA_ARRANGEMENTS, QA_DENSITIES, matrixCells, type QaCoverage } from './ui29-arrangement-contract';
import {
  boxOf,
  chooseQaSample,
  engineSnapshot,
  expectArrangedWallpaperToggle,
  expectProGeometry,
  expectSimpleGeometry,
  expectNativeMenuParity,
  exerciseArrangementBottom,
  exerciseHeader,
  importAndGetIds,
  launchQaApp,
  qaSlot,
  readQaRun,
  requireAllParityRows,
  runParityRecipes,
  seedLive,
  setMode,
  setQaDensity,
  sizeQaWindow,
  type QaRun,
} from './ui29-arrangement-helpers';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
let run: QaRun;
test.beforeAll(() => {
  run = readQaRun();
});

for (const cell of matrixCells())
  test(`${cell.arrangement}/${cell.colour.name}/${cell.width}x${cell.height}/${cell.mode}: alpha.28 parity, live switch and AA`, async ({
    browserName: _browserName,
  }, info) => {
    const { app, win, userData } = await launchQaApp(info);
    try {
      expect(
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setSingleKeys(true)),
      ).toMatchObject({ ok: true, on: true });
      const from = cell.arrangement === 'console' ? 'night' : 'console';
      await chooseQaSample(app, win, run, from, cell.colour);
      await sizeQaWindow(app, win, cell);
      const presentation = await seedLive(win);
      const before = await engineSnapshot(win);
      await chooseQaSample(app, win, run, cell.arrangement, cell.colour);
      expect(
        await engineSnapshot(win),
        'arrangement/colour changes preserve the complete live engine snapshot',
      ).toEqual(before);
      const coverage: QaCoverage[] = [];
      for (const density of QA_DENSITIES) {
        await setMode(win, 'pro');
        await setQaDensity(win, density);
        await setMode(win, cell.mode);
        if (cell.mode === 'pro') await expectProGeometry(win, cell);
        else await expectSimpleGeometry(win);
        await expectNoSeriousA11yIssues(
          win,
          `UI29 ${cell.arrangement}/${cell.colour.name}/${cell.mode}/${density} ${cell.width}x${cell.height}`,
        );
      }
      // Real show commands retain their original Next/Back/Oops effects after switching the arrangement live.
      const live = cell.mode === 'pro' ? qaSlot(win, 'live') : win.getByTestId('simple-mode');
      await live.getByTestId('show-next').click();
      await expect
        .poll(async () => (await engineSnapshot(win)).state.live)
        .toMatchObject({ presentationId: presentation, slideIndex: 1 });
      await live.getByTestId('show-back').click();
      await expect.poll(async () => (await engineSnapshot(win)).state.live.slideIndex).toBe(0);
      await live.getByTestId('show-oops').click();
      await expect.poll(async () => (await engineSnapshot(win)).state.live.slideIndex).toBe(1);
      if (cell.mode === 'pro') {
        coverage.push(await exerciseHeader(win, app, cell));
        const placement = QA_ARRANGEMENTS.find((a) => a.id === cell.arrangement)?.tools;
        assert(placement);
        const toolbar = win.getByRole('toolbar', { name: 'Tools', exact: true });
        await expect(toolbar).toHaveCount(1);
        await expect(toolbar.locator('..')).toHaveAttribute('data-tool-placement', placement);
        await expect(toolbar).toHaveAttribute(
          'aria-orientation',
          placement === 'rail' ? 'vertical' : 'horizontal',
        );
        expect(
          await toolbar.evaluate((node) =>
            node.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot'),
          ),
        ).toBe(placement === 'topbar' ? 'top' : placement === 'grid' ? 'live' : 'rail');
        for (const tool of EXPECTED_LIVE_TOOLS) {
          const slot = win.getByTestId(`tool-slot-${tool.id}`);
          const trigger = win.getByTestId(`tool-rail-${tool.id}`);
          const throughMore = !(await trigger.isVisible());
          if (throughMore) {
            await win.getByTestId('tool-more').focus();
            await win.getByTestId('tool-more').press('Enter');
          }
          await expect(trigger).toHaveAccessibleName(tool.name);
          if (!(await slot.isVisible())) await openRegionTool(win, tool.id);
          else if (throughMore) await win.keyboard.press('Escape');
          await expect(win.locator('[data-tool-body]')).toHaveCount(1);
          await expect(win.locator('[data-tool-body]')).toHaveAttribute('data-tool-body', tool.id);
          for (const id of tool.body) await expect(slot.getByTestId(id)).toBeVisible();
          if (tool.id === 'messages') await messagesArrived(slot);
          await assertChosenToolRegion(win, tool.id);
        }
        coverage.push({
          journey: 'all ten original Pro tool names, real bodies, chosen regions and More access',
          mode: 'pro',
          rows: ['P2147', 'P2151', 'P2152'],
          assertions: 1,
        });
        await exerciseArrangementBottom(win);
        await expectArrangedWallpaperToggle(win);
        await win.getByTestId('wallpaper-picker-close').click();
        coverage.push({
          journey: 'original bottom/Help/Wallpaper actions and guards',
          mode: 'pro',
          rows: ['P1096', 'P1763', 'P1764', 'P1765', 'P1766', 'P1767', 'P1768', 'P1769', 'P1770', 'P1771'],
          assertions: 1,
        });
        // The desk never moves when the real Messages body opens or scrolls.
        const desk = win.getByTestId('sound-desk');
        const fixed = await boxOf(desk);
        if (!(await win.getByTestId('tool-slot-messages').isVisible())) await openRegionTool(win, 'messages');
        await messagesArrived(win.getByTestId('tool-slot-messages'));
        expect(await boxOf(desk)).toEqual(fixed);
        await qaSlot(win, 'tool').evaluate((root) => {
          for (const node of [root, ...root.querySelectorAll('*')])
            if (node instanceof HTMLElement && getComputedStyle(node).overflowY === 'auto')
              node.scrollTop = node.scrollHeight;
        });
        expect(await boxOf(desk)).toEqual(fixed);
        const [mediaId] = await importAndGetIds(win, [
          makeTestTone(join(userData, 'Placeholder parity sound.wav'), { seconds: 60 }),
        ]);
        assert(mediaId);
        await win.evaluate(async (id) => {
          const d = (globalThis as PageGlobals).drashti;
          await d.sound.setLevel('audio', 0);
          const made = await d.music.create('Placeholder parity sound list');
          if (!made.ok || !made.id) throw new Error('Could not create disposable audio list');
          const added = await d.music.addTracks(made.id, [id], null);
          if (!added.ok) throw new Error(added.message);
          const played = await d.music.play(made.id);
          if (!played.ok) throw new Error(played.message);
        }, mediaId);
        const originalAudioRow = win.locator('[data-testid="time-bar-row"][data-playing="audio"]');
        await expect(originalAudioRow).toHaveCount(1);
        await expect(desk.locator('[data-testid="time-bar-row"][data-playing="audio"]')).toHaveCount(1);
        await desk.getByRole('button', { name: /^(Play|Pause)$/u }).click();
        await expect
          .poll(async () => (await engineSnapshot(win)).state.layers.audio?.pausedAtMs !== undefined)
          .toBe(true);
        if (!(await win.getByTestId('tool-slot-audio').isVisible())) await openRegionTool(win, 'audio');
        const audio = win.getByTestId('audio-group');
        await expect(audio.getByTestId('audio-time-options')).toHaveCount(0);
        await expect(desk.getByTestId('sound-level-audio-slider')).toBeVisible();
        await expect(desk.getByTestId('sound-level-video-slider')).toBeVisible();
        await expect(audio.getByTestId('music-now')).toContainText('Placeholder parity sound');
        await expect(audio.getByTestId('music-time-bar')).toBeVisible();
        await expect(audio.getByTestId('music-play')).toBeVisible();
        const output = desk.getByTestId('sound-status').or(desk.getByTestId('sound-warning'));
        await output.click();
        const screens = win.getByRole('dialog', { name: 'Screens', exact: true });
        await expect(screens).toBeVisible();
        await win.keyboard.press('Escape');
        await expect(screens).toHaveCount(0);
        await expect(output).toBeFocused();
        const time = originalAudioRow.getByRole('slider');
        await time.press('Home');
        await time.press('ArrowRight');
        await expect.poll(async () => (await engineSnapshot(win)).state.layers.audio?.pausedAtMs).toBe(5000);
        const more = originalAudioRow.getByTestId('time-bar-more');
        await more.click();
        await win.getByRole('menuitem', { name: 'Repeat from here (A)', exact: true }).click();
        await more.click();
        await expect(win.getByRole('menuitem', { name: '…to here (B)', exact: true })).toBeEnabled();
        await win.keyboard.press('Escape');
        await time.press('ArrowRight');
        await expect.poll(async () => (await engineSnapshot(win)).state.layers.audio?.pausedAtMs).toBe(10000);
        await more.click();
        await win.getByRole('menuitem', { name: '…to here (B)', exact: true }).click();
        await expect
          .poll(async () => (await engineSnapshot(win)).state.layers.audio?.ab?.clip)
          .toEqual({ startMs: 5000, endMs: 10000 });
        await expect(originalAudioRow.getByTestId('time-bar-ab')).toBeVisible();
        await more.click();
        await win.getByRole('menuitem', { name: 'Stop repeating A-B', exact: true }).click();
        await expect.poll(async () => (await engineSnapshot(win)).state.layers.audio?.ab ?? null).toBeNull();
        await more.click();
        await win.getByRole('menuitem', { name: 'Media information…', exact: true }).click();
        const details = win.getByRole('dialog');
        await expect(details).toContainText('Placeholder parity sound');
        await win.keyboard.press('Escape');
        await expect(details).toHaveCount(0);
        coverage.push({
          journey:
            'P0004 original audio row More/A-B/media targets, native Audio controls and Sound-to-Screens',
          mode: 'pro',
          rows: ['P0004', 'P1443', 'P1444', 'P1445', 'P1449', 'P1450', 'P1454'],
          assertions: 1,
        });
        expect(await boxOf(desk), 'Sound stays fixed through its full secondary action path').toEqual(fixed);
        await expectNoSeriousA11yIssues(
          win,
          `UI29 ${cell.arrangement}/${cell.colour.name} audio secondary ${cell.width}x${cell.height}`,
        );
        await win.getByTestId('layer-bar').locator('[data-clear-room="audio"] > button').click();
        await expect.poll(async () => (await engineSnapshot(win)).state.layers.audio).toBeNull();
      } else {
        // Original Simple layout/feature guards remain, including the real lower-thirds/messages absence.
        await expect(win.getByTestId('sound-desk')).toHaveCount(0);
        await expect(win.getByTestId('audio-time-options')).toHaveCount(0);
        const simple = win.getByTestId('simple-mode');
        await simple.getByTestId('simple-clear-all').click();
        await expect.poll(async () => (await engineSnapshot(win)).state.layers.slide).toBeNull();
        await simple.getByTestId('simple-put-back').click();
        await expect.poll(async () => (await engineSnapshot(win)).state.layers.slide).not.toBeNull();
        const cover = (await engineSnapshot(win)).state.blackout;
        await simple.getByTestId('simple-blackout').click();
        await expect.poll(async () => (await engineSnapshot(win)).state.blackout).toBe(!cover);
        await win.keyboard.press('b');
        await expect.poll(async () => (await engineSnapshot(win)).state.blackout).toBe(cover);
        coverage.push({
          journey: 'original Simple bottom actions and Pro-only guards',
          mode: 'simple',
          rows: ['P1096', 'P1765', 'P1766', 'P1767', 'P1768', 'P1771', 'P2742'],
          assertions: 1,
        });
      }
      coverage.push(...(await runParityRecipes(win, app, run, cell.mode)));
      await setMode(win, cell.mode);
      coverage.push(await expectNativeMenuParity(app, cell.mode));
      await requireAllParityRows(run, coverage, cell.mode, info);
    } finally {
      await app.close();
    }
  });
