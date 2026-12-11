import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yIssues, settled } from './a11y';
import {
  importAndGetIds,
  launchApp,
  openSection,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';
import { drawPicture, engineState, goLive, makeSlides, plain } from './placeholder-slides';

/*
 * Taking Picture in Picture off (the owner's review, 8 Dec 2026, item 4: the owner could not find how to take the box
 * off). While a box is up, the Picture in Picture tool says On and its panel's first part, On the screens now, names
 * the box with Take off (alpha.27, pipux10: the panel beside LIVE); More choices… (the dialog) has Take off Picture in
 * Picture at its foot. Each takes ONLY the box off (the engine's hidePip):
 * the slide and the background stay up. With no box up, neither is there. Placeholder names only.
 *
 * In Simple Mode's chosen Picture in Picture section since the owner's look of 11 Dec 2026 ~18:27 ("remove picture in
 * picture from right side. only keep on top."): Pro Mode's tool and its panel are gone (its window's Go off takes the box
 * off there, a28-ui-pip-window.spec.ts), and Simple Mode's section is the one under LIVE that says On with Take off first,
 * its Picture in Picture… (the dialog) with Take off at its foot.
 */

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

const pipNow = async (win: Page) => (await engineState(win)).layers.pip;

test('Take off Picture in Picture where the box was set up: Simple Mode’s section says On with Take off first, Picture in Picture… has it at its foot, and only the box comes off', async () => {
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

  // Simple Mode with Picture in Picture chosen (Edit › Simple Mode Features…): its section under LIVE.
  expect(
    await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.app.setSimpleFeature('picture-in-picture', true),
    ),
  ).toMatchObject({ ok: true });
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await openSection(win, 'picture-in-picture');
  const section = win.getByTestId('section-picture-in-picture');
  await expect(section.getByTestId('pip-open')).toBeVisible();
  // No box up: no On, no Take off.
  await expect(section.getByTestId('pip-on-badge')).toHaveCount(0);
  await expect(section.getByTestId('pip-section-now')).toHaveCount(0);

  // A box up: the tool says On and names it, Take off first (before Picture in Picture…).
  await dispatch(win, { type: 'showPip', source: { kind: 'slides' } });
  await expect.poll(() => pipNow(win)).not.toBeNull();
  await expect(section.getByTestId('pip-on-badge')).toHaveText('On');
  const now = section.getByTestId('pip-section-now');
  await expect(now).toContainText('On the screens now');
  // The box's name as Simple Mode's section words it (PipLive.tsx PipSectionNow, render/pip.ts pipName: "the slides";
  // Pro's panel began its line with a capital until the owner's "only keep on top").
  await expect(now).toContainText('the slides');
  const takeOff = now.getByRole('button', { name: 'Take off Picture in Picture', exact: true });
  await expect(takeOff).toHaveAttribute('data-testid', 'pip-section-take-off');
  expect(
    await now.evaluate((line) => {
      // Within the whole section: On the screens now first, Picture in Picture… after it.
      const open = line
        .closest('[data-testid="section-picture-in-picture"]')
        ?.querySelector('[data-testid="pip-open"]');
      return open ? (line.compareDocumentPosition(open) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 : false;
    }),
    'Take off comes before Picture in Picture…',
  ).toBe(true);
  await settled(win);
  await expectNoSeriousA11yIssues(win, 'Picture in Picture tool with a box up');

  await takeOff.click();
  await expect.poll(() => pipNow(win)).toBeNull();
  let after = await engineState(win);
  expect(after.layers.slide?.presentationId ?? null, 'the slide stays up').toBe(slides);
  expect(after.layers.background, 'the background stays up').toMatchObject({
    kind: 'media',
    mediaId: backdrop,
  });
  await expect(section.getByTestId('pip-on-badge')).toHaveCount(0);
  await expect(section.getByTestId('pip-section-now')).toHaveCount(0);

  // Picture in Picture… (the dialog): Take off at its foot while a box is up; the dialog stays open to put up another.
  await dispatch(win, { type: 'showPip', source: { kind: 'slides' } });
  await expect.poll(() => pipNow(win)).not.toBeNull();
  await section.getByTestId('pip-open').click();
  const dialog = win.getByTestId('pip-dialog');
  await expect(dialog).toBeVisible();
  const foot = dialog.getByTestId('pip-take-off');
  await expect(foot).toHaveCount(1);
  await expect(foot).toHaveText('Take off Picture in Picture');
  await settled(win);
  await expectNoSeriousA11yIssues(win, 'Picture in Picture… with a box up');
  await foot.click();
  await expect.poll(() => pipNow(win)).toBeNull();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('pip-take-off')).toHaveCount(0);
  after = await engineState(win);
  expect(after.layers.slide?.presentationId ?? null, 'the slide stays up').toBe(slides);
  expect(after.layers.background, 'the background stays up').toMatchObject({
    kind: 'media',
    mediaId: backdrop,
  });

  await app.close();
});
