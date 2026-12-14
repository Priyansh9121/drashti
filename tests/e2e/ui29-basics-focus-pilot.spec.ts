import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';
import { launchQaApp } from './ui29-arrangement-helpers';
import { chooseBasicsCellForQa, readBasicsRun, runBasicsStepForQa } from './ui29-basics';
import { measureBasicsDom, measureBasicsFocus } from './ui29-basics-dom';
import type { BasicsCell } from './ui29-basics-contract';

test.use({ screenshot: 'off', video: 'off', trace: 'off' });
const cell: BasicsCell = {
  arrangement: 'console',
  core: 'black',
  size: '1024x645',
  motion: 'off',
  language: 'en',
  mode: 'pro',
};

test('one granted integrated native More/rename/Find collector pilot', async ({
  browserName: _browserName,
}, info) => {
  const candidate = process.env['UI29_BASICS_PILOT_CANDIDATE'];
  assert(
    candidate && /^[0-9a-f]{40}$/u.test(candidate),
    'Pin the posted integrated candidate before the granted launch',
  );
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), candidate);
  assert.equal(
    execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' }).trim(),
    '',
    'Actual allocated candidate must be clean and committed',
  );
  const run = readBasicsRun();
  assert.equal(run.candidate, candidate, 'Use the actual candidate/current own checked catalogue handoff');
  const running = await launchQaApp(info, undefined, { classicScrollbars: run.scrollbars === 'classic11' });
  const { app, win, userData } = running;
  const evidence: unknown[] = [];
  const failures: { state: string; name: string; message: string; code: string | null }[] = [];
  const probe = async (state: string, selector: string) => {
    const root = win.locator(selector);
    await expect(root).toBeVisible();
    const measured = await measureBasicsDom(win, 'sound-native-focus-pilot', [selector], run.scrollbars);
    const targetsBefore = measured.focusTargets;
    let afterEntrance: { root: number; targets: { selector: string; count: number }[] } | null = null;
    try {
      assert(targetsBefore.length > 0, 'Actual native keyboard targets required');
      await measureBasicsFocus(win, measured, async () => {
        await win.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
        afterEntrance = {
          root: await root.count(),
          targets: await Promise.all(
            targetsBefore.map(async (target) => ({
              selector: target,
              count: await win.locator(target).count(),
            })),
          ),
        };
        // Actual AssertionError before .focus could wait on a vanished target. Native UI behavior is not changed.
        assert.equal(
          afterEntrance.root,
          1,
          `${state}: collector keyboard entrance must retain its measured native root`,
        );
        for (const target of afterEntrance.targets)
          assert.equal(target.count, 1, `${state}: collector lost ${target.selector}`);
      });
      const rings = measured.observation.checks.filter((check) => check.kind === 'focus-ring');
      const clips = measured.observation.checks.filter((check) => check.kind === 'focus-clipping');
      assert.equal(
        rings.length,
        targetsBefore.length,
        `${state}: every native target needs an actual ring measurement`,
      );
      assert.equal(clips.length, targetsBefore.length, `${state}: every native target needs clipping bounds`);
      for (const ring of rings)
        assert.equal(ring.actual, 1, `${state}: ${ring.element} has no visible keyboard ring`);
      for (const clip of clips)
        assert.equal(clip.actual, 0, `${state}: ${clip.element} keyboard ring clipped by${clip.actual}px`);
    } catch (error) {
      failures.push({
        state,
        name: error instanceof Error ? error.name : typeof error,
        message: error instanceof Error ? error.message : 'Unknown actual probe error',
        code: error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : null,
      });
    } finally {
      evidence.push({ state, selector, targetsBefore, afterEntrance, measured });
    }
  };
  try {
    await chooseBasicsCellForQa(app, win, run, cell);
    await runBasicsStepForQa(win, app, { action: 'seed-sound' }, cell, userData);
    await runBasicsStepForQa(win, app, { action: 'open-tool', id: 'audio' }, cell, userData);
    await expect(win.getByTestId('music-now')).toBeVisible();
    const row = win.getByTestId('sound-desk').locator('[data-testid="time-bar-row"][data-playing="audio"]');
    await expect(row).toHaveAttribute('data-paused', 'true');
    await row.getByTestId('time-bar-more').click();
    const menu = '[role="menu"][aria-label="More for Music"]';
    await probe('More menu', menu);
    if (await win.locator(menu).count()) await win.keyboard.press('Escape');
    await expect(win.locator(menu)).toHaveCount(0);

    const rename = win.getByRole('button', { name: 'Rename “Placeholder music”', exact: true });
    await rename.click();
    const field = 'input[aria-label="Name of the audio playlist"]';
    await expect(win.locator(field)).toHaveValue('Placeholder music');
    await probe('Native playlist rename', field);
    if (await win.locator(field).count()) await win.locator(field).press('Escape');
    await expect(win.locator(field)).toHaveCount(0);
    await expect(rename).toBeVisible();

    await win.getByRole('button', { name: 'Find in audio playlist', exact: true }).click();
    const find = '[role="search"][aria-label="Find in audio playlist"]';
    await win.locator(`${find} input`).fill('Placeholder');
    await probe('Native playlist Find', find);
    await expect(win.locator(`${find} input`)).toHaveValue('Placeholder');
    await win.getByRole('button', { name: 'Close find in audio playlist', exact: true }).click();
    assert.equal(failures.length, 0, `Actual collector failures: ${JSON.stringify(failures)}`);
  } finally {
    await info.attach('native-focus-pilot.json', {
      body: JSON.stringify(
        {
          candidate,
          cell,
          userData,
          evidence,
          failures,
          note: 'Actual focus/lifetime pilot only. Raw geometry/unmeasured fields retained; this is not full BASICS/AA clearance.',
        },
        null,
        2,
      ),
      contentType: 'application/json',
    });
    await app.close();
  }
});
