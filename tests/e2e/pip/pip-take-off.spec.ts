import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yIssues, settled } from '../helpers/a11y';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
  windowShowing,
} from '../helpers/helpers';
import { isPipWindow, pipWindows, simpleModeWithPip } from './pip-window';
import { drawPicture, engineState, goLive, makeSlides, plain } from '../helpers/shows/placeholder-slides';

/*
 * Taking Picture in Picture off (the owner's review, 8 Dec 2026, item 4: the owner could not find how to take the box
 * off). While a box is up, the button at the top of the window is lit, LIVE's line under the picture names the box with
 * Take off, and its own window (which the button and the line's Change… open) has Go off. Each takes ONLY the box off
 * (the engine's hidePip): the slide and the background stay up. With no box up, the button is unlit, the line is not
 * there and Go off cannot be pressed. Placeholder names only.
 *
 * In Simple Mode, which has Picture in Picture until Pro Mode changes it (Pro Mode's: ui-pip-window.spec.ts). Until
 * alpha.31 Simple Mode had a section for it under LIVE, saying On with Take off Picture in Picture first, and a dialog
 * with Take off at its foot: both went, as Pro Mode's tool had (the owner, 10 Dec 2026: "only on top, i click and a new
 * window opens"), and the same is checked where each job is now.
 */

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

const pipNow = async (win: Page) => (await engineState(win)).layers.pip;

test('Take off Picture in Picture in Simple Mode: the button at the top is lit while a box is up, LIVE’s line names it with Take off, its window has Go off, and only the box comes off', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);

  // A placeholder picture as the background and a slide up, so "only the box comes off" can be seen.
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pip-off-'));
  const file = await drawPicture(win, join(dir, 'Placeholder backdrop.png'), plain('29,78,216'));
  const [backdrop = ''] = await importAndGetIds(win, [file]);
  const slides = await makeSlides(win, 'Placeholder take-off words', [{ words: 'Placeholder words one' }], {
    kind: 'cut',
    durationMs: 0,
  });
  await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId: backdrop, media: 'image', fit: 'fill', loop: false },
  });
  await goLive(win, slides, 0);

  const theRestStays = async () => {
    const after = await engineState(win);
    expect(after.layers.slide?.presentationId ?? null, 'the slide stays up').toBe(slides);
    expect(after.layers.background, 'the background stays up').toMatchObject({
      kind: 'media',
      mediaId: backdrop,
    });
  };

  await simpleModeWithPip(win);
  const top = win.getByTestId('open-pip');
  const line = win.getByTestId('live-pip');
  await expect(top).toBeVisible();
  // One place alone: no section, no rail button and no dialog of its own.
  await expect(win.getByTestId('tool-rail-picture-in-picture')).toHaveCount(0);
  await expect(win.getByTestId('section-picture-in-picture')).toHaveCount(0);
  await expect(win.getByTestId('pip-dialog')).toHaveCount(0);
  // No box up: the button unlit, no line, no Take off.
  await expect(top).not.toHaveAttribute('data-live', 'true');
  await expect(line).toHaveCount(0);
  await expect(win.getByTestId('live-pip-take-off')).toHaveCount(0);

  // A box up: the button is lit, and LIVE's line names the box, Take off before Change….
  await dispatch(win, { type: 'showPip', source: { kind: 'slides' } });
  await expect.poll(() => pipNow(win)).not.toBeNull();
  await expect(top).toHaveAttribute('data-live', 'true');
  await expect(line).toContainText('Picture in picture · the slides');
  const takeOff = line.getByRole('button', { name: 'Take off', exact: true });
  await expect(takeOff).toHaveAttribute('data-testid', 'live-pip-take-off');
  await expect(takeOff).toHaveAccessibleDescription('Take off Picture in Picture: only the box comes off');
  expect(
    await takeOff.evaluate((off) => {
      const change = off
        .closest('[data-testid="live-pip"]')
        ?.querySelector('[data-testid="live-pip-change"]');
      return change ? (off.compareDocumentPosition(change) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 : false;
    }),
    'Take off comes before Change…',
  ).toBe(true);
  await settled(win);
  await expectNoSeriousA11yIssues(win, 'Simple Mode with a box up');

  await takeOff.click();
  await expect.poll(() => pipNow(win)).toBeNull();
  await theRestStays();
  await expect(top).not.toHaveAttribute('data-live', 'true');
  await expect(line).toHaveCount(0);

  // Its window, from LIVE's line: Go off while a box is up; the window stays open to put up another.
  await dispatch(win, { type: 'showPip', source: { kind: 'slides' } });
  await expect.poll(() => pipNow(win)).not.toBeNull();
  await win.getByTestId('live-pip-change').click();
  const pip = await windowShowing(app, isPipWindow, 'Picture in Picture');
  const state = pip.getByTestId('pip-window-state');
  await expect(state).toHaveAttribute('data-live', 'true');
  await expect(state).toContainText('The slides');
  const goOff = pip.getByTestId('pip-window-go-off');
  await expect(goOff).toHaveText('Go off');
  await expect(goOff).toBeEnabled();
  await expect(pip.getByTestId('pip-window-line')).toHaveText(
    'Go off takes only the box off: the picture, background and sound stay.',
  );
  await settled(pip);
  await expectNoSeriousA11yIssues(pip, 'the Picture in Picture window with a box up');
  await goOff.click();
  await expect.poll(() => pipNow(win)).toBeNull();
  await expect(state).not.toHaveAttribute('data-live', 'true');
  expect(pipWindows(app), 'its window stays open').toHaveLength(1);
  await expect(goOff).toBeDisabled();
  await theRestStays();

  await app.close();
});
