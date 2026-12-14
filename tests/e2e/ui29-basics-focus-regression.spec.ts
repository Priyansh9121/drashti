import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { launchQaApp } from './ui29-arrangement-helpers';
import { chooseBasicsCellForQa, readBasicsRun, runBasicsStepForQa } from './ui29-basics';
import { measureBasicsDom, measureBasicsFocus } from './ui29-basics-dom';
import type { BasicsCell } from './ui29-basics-contract';

// Prepared regression, not the single granted diagnostic pilot. Actual execution needs its own allocated scope.
test.use({ screenshot: 'off', video: 'off', trace: 'off' });
const cell: BasicsCell = {
  arrangement: 'console',
  core: 'black',
  size: '1024x645',
  motion: 'off',
  language: 'en',
  mode: 'pro',
};

test('collector retains native transients and exact focus evidence without changing Tab or blur behavior', async ({
  browserName: _browserName,
}, info) => {
  const candidate = process.env['UI29_BASICS_REGRESSION_CANDIDATE'];
  assert(candidate && /^[0-9a-f]{40}$/u.test(candidate), 'Pin the allocated integrated regression SHA');
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), candidate);
  assert.equal(
    execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' }).trim(),
    '',
    'Actual allocated candidate must be clean and committed',
  );
  const run = readBasicsRun();
  assert.equal(run.candidate, candidate, 'Use the exact candidate/current own checked catalogue handoff');
  const { app, win, userData } = await launchQaApp(info, undefined, {
    classicScrollbars: run.scrollbars === 'classic11',
  });
  const evidence: unknown[] = [];
  const failures: { state: string; name: string; message: string; code: string | null }[] = [];
  const record = (state: string, error: unknown) => {
    failures.push({
      state,
      name: error instanceof Error ? error.name : typeof error,
      message: error instanceof Error ? error.message : 'Unknown actual probe error',
      code: error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : null,
    });
  };
  const probe = async (state: string, selector: string) => {
    const root = win.locator(selector);
    await expect(root).toBeVisible();
    const originalRoot = await root.elementHandle();
    assert(originalRoot, `${state}: actual native root required`);
    const measured = await measureBasicsDom(win, 'sound-native-focus-regression', [selector], run.scrollbars);
    const targets = measured.focusTargets;
    const snapshot = () =>
      root.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return {
          left: box.left,
          top: box.top,
          width: box.width,
          height: box.height,
          values: [element, ...element.querySelectorAll('input, textarea')]
            .filter(
              (node): node is HTMLInputElement | HTMLTextAreaElement =>
                node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement,
            )
            .map((node) => ({ label: node.getAttribute('aria-label'), value: node.value })),
        };
      });
    const before = await snapshot();
    let afterEntrance: unknown = null;
    let after: Awaited<ReturnType<typeof snapshot>> | null = null;
    try {
      assert(targets.length > 0, `${state}: actual enabled keyboard targets required`);
      await measureBasicsFocus(win, measured, async () => {
        await win.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
        const rootCount = await root.count();
        const originalConnected = await originalRoot.evaluate((element) => element.isConnected);
        const targetCounts = await Promise.all(
          targets.map(async (target) => ({ selector: target, count: await win.locator(target).count() })),
        );
        afterEntrance = { rootCount, originalConnected, targetCounts };
        // Fail with the actual lifetime AssertionError before .focus() can wait on a removed target.
        assert.equal(rootCount, 1, `${state}: collector must retain its measured native root`);
        assert.equal(originalConnected, true, `${state}: collector must retain the same native root`);
        for (const target of targetCounts)
          assert.equal(target.count, 1, `${state}: collector lost ${target.selector}`);
      });
      after = await snapshot();
      assert.equal(await originalRoot.evaluate((element) => element.isConnected), true);
      assert.deepEqual(after, before, `${state}: measuring focus must retain native bounds and draft words`);
      const rings = measured.observation.checks.filter((check) => check.kind === 'focus-ring');
      const clips = measured.observation.checks.filter((check) => check.kind === 'focus-clipping');
      assert.equal(rings.length, targets.length, `${state}: every target needs an actual ring measurement`);
      assert.equal(clips.length, targets.length, `${state}: every target needs actual clipping bounds`);
      for (const target of targets) {
        const ring = rings.filter((check) => check.element === target);
        const clip = clips.filter((check) => check.element === target);
        assert.equal(ring.length, 1, `${state}: missing or duplicate ring for ${target}`);
        assert.equal(clip.length, 1, `${state}: missing or duplicate bounds for ${target}`);
        assert.equal(ring[0]?.actual, 1, `${state}: ${target} has no visible keyboard ring`);
        assert.equal(clip[0]?.actual, 0, `${state}: ${target} keyboard ring is clipped`);
      }
    } catch (error) {
      record(state, error);
    } finally {
      evidence.push({ state, selector, targets, before, afterEntrance, after, measured });
      await originalRoot.dispose();
    }
  };
  try {
    await chooseBasicsCellForQa(app, win, run, cell);
    await runBasicsStepForQa(win, app, { action: 'seed-sound' }, cell, userData);
    await runBasicsStepForQa(win, app, { action: 'open-tool', id: 'audio' }, cell, userData);
    await expect(win.getByTestId('music-now')).toBeVisible();
    const row = win.getByTestId('sound-desk').locator('[data-testid="time-bar-row"][data-playing="audio"]');
    await expect(row).toHaveAttribute('data-paused', 'true');

    const more = row.getByTestId('time-bar-more');
    const menu = '[role="menu"][aria-label="More for Music"]';
    await more.click();
    await probe('More menu', menu);
    if (await win.locator(menu).count()) await win.keyboard.press('Escape');
    await expect(win.locator(menu)).toHaveCount(0);
    // A collector fix must not prevent the original Menu Tab-to-exit behavior.
    await more.click();
    await expect(win.locator(menu)).toBeVisible();
    await win.keyboard.press('Tab');
    await expect(win.locator(menu)).toHaveCount(0);
    evidence.push({ state: 'native Menu Tab exit', passed: true });

    const original = 'Placeholder music';
    const edited = 'Placeholder renamed music';
    const rename = (name: string) => win.getByRole('button', { name: `Rename “${name}”`, exact: true });
    const field = win.getByRole('textbox', { name: 'Name of the audio playlist', exact: true });
    await rename(original).click();
    await expect(field).toHaveValue(original);
    await probe('Native playlist rename', 'input[aria-label="Name of the audio playlist"]');
    if (await field.count()) await field.press('Escape');
    await expect(field).toHaveCount(0);
    await expect(rename(original)).toBeVisible();
    // Native Escape discards a draft; native Tab blur still commits an edited name.
    await rename(original).click();
    await field.fill(edited);
    await field.press('Escape');
    await expect(field).toHaveCount(0);
    await expect(rename(original)).toBeVisible();
    await rename(original).click();
    await field.fill(edited);
    await field.press('Tab');
    await expect(field).toHaveCount(0);
    await expect(rename(edited)).toBeVisible();
    await rename(edited).click();
    await field.fill(original);
    await field.press('Enter');
    await expect(field).toHaveCount(0);
    await expect(rename(original)).toBeVisible();
    evidence.push({ state: 'native rename Escape/Tab blur/Enter restoration', passed: true });

    const findButton = win.getByRole('button', { name: 'Find in audio playlist', exact: true });
    const find = '[role="search"][aria-label="Find in audio playlist"]';
    const query = win.locator(`${find} input`);
    await findButton.click();
    await query.fill('Placeholder');
    await probe('Native playlist Find', find);
    await expect(query).toHaveValue('Placeholder');
    await query.focus();
    await query.press('Tab');
    await expect(query).toHaveValue('Placeholder');
    await query.press('Escape');
    await expect(query).toHaveCount(0);
    await expect(findButton).toBeFocused();
    await findButton.click();
    await expect(query).toHaveValue('');
    await win.getByRole('button', { name: 'Close find in audio playlist', exact: true }).click();
    await expect(query).toHaveCount(0);
    evidence.push({ state: 'native Find Tab retention/Escape close/query reset', passed: true });
    assert.equal(failures.length, 0, `Actual collector regression failures: ${JSON.stringify(failures)}`);
  } finally {
    await info.attach('native-focus-regression.json', {
      body: JSON.stringify(
        {
          candidate,
          cell,
          userData,
          evidence,
          failures,
          note: 'Actual native regression only; raw geometry and unknowns retained. No full BASICS/AA/performance verdict.',
        },
        null,
        2,
      ),
      contentType: 'application/json',
    });
    await app.close();
  }
});
