import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { EngineCommand } from '../../../src/shared/engine/commands';
import { builtInPipLayout, pipBoxPixels, type PipLayoutBoxKind } from '../../../src/shared/pip/pip-layouts';
import { pipShowTransform } from '../../../src/renderer/src/render/pip-box/pip-layout';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  type PageGlobals,
} from '../helpers/helpers';
import { engineState, goLive, makeSlides } from '../helpers/shows/placeholder-slides';

/*
 * Picture in Picture's layouts (alpha.28, P10; the owner: three built in, "Slides big, speaker small", "Side by side"
 * and "Speaker big, slides small", plus Edit layouts… for his own, editable like the stage screen's layouts). The
 * editor: the built-in ones read only, his own made by Duplicate, changed with one step to undo, saved, and chosen for
 * the next box. The hall's screen: in a layout the speaker's box where the layout puts it and the slides made smaller
 * whole into theirs, a swap exchanging the two places, and Slides big the box as before. Placeholder words only.
 */

const run = async (win: Page, command: EngineCommand) => {
  const result = await win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c), command);
  expect(result.ok).toBe(true);
};

/** "x,y,width,height" as numbers (none: null). */
const rectOf = (text: string | null) => {
  if (!text) return null;
  const [x = 0, y = 0, width = 0, height = 0] = text.split(',').map(Number);
  return { x, y, width, height };
};

/** On the hall's screen: its canvas, the box's laid-out place, its layout, and the slides' drawn place. */
const drawnOn = (page: Page) =>
  page.evaluate(() => {
    const scene = document.querySelector<HTMLElement>('[data-testid="scene"]');
    const canvas = scene?.dataset['canvas'] ?? '';
    const box = scene?.querySelector<HTMLElement>('[data-testid="pip-box"]');
    const show = scene?.querySelector<HTMLElement>('[data-pip-show]');
    const [width = 0, height = 0] = canvas.split('x').map(Number);
    return {
      canvas: { width, height },
      phase: box?.dataset['pipPhase'] ?? null,
      layout: box?.dataset['pipLayout'] ?? null,
      box: box?.dataset['pipRect'] ?? null,
      show: show?.dataset['pipShowRect'] ?? null,
      transform: show?.style.transform ?? null,
      background: scene?.querySelector('[data-pip-layout-background]') !== null,
    };
  });

/** Within a pixel, each side (canvas pixels). */
const near = (
  a: { x: number; y: number; width: number; height: number } | null,
  b: { x: number; y: number; width: number; height: number },
) =>
  a !== null &&
  Math.abs(a.x - b.x) <= 1 &&
  Math.abs(a.y - b.y) <= 1 &&
  Math.abs(a.width - b.width) <= 1 &&
  Math.abs(a.height - b.height) <= 1;

test('the layout editor: built-in layouts read only, his own made by Duplicate, one step to undo, saved, and chosen; the hall’s screen draws a layout, swaps its boxes, and Slides big as before', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);

    // Edit layouts… (the PiP window's place for it joins later): the editor at the one chosen, Slides big.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.pip.openLayoutEditor(null));
    const editor = win.getByTestId('pip-layout-editor');
    await expect(editor).toBeVisible();
    const items = editor.getByTestId('pip-layout-built-in').getByTestId('pip-layout-item');
    await expect(items).toHaveCount(3);
    await expect(items.nth(0)).toHaveAttribute('aria-current', 'true');
    await expect(items.nth(0).locator('xpath=..').getByTestId('pip-layout-in-use')).toBeVisible();
    await expect(editor.getByText('None yet. New or Duplicate makes one.')).toBeVisible();

    // A built-in one is read only: a picture of it, and why.
    await editor.locator('[data-layout-id="side-by-side"]').click();
    await expect(editor.getByTestId('pip-layout-preview')).toBeVisible();
    await expect(
      editor.getByText('Side by side is built in and cannot be changed.', { exact: false }),
    ).toBeVisible();
    await expect(editor.getByTestId('pip-layout-save')).toHaveCount(0);
    await expectNoSeriousA11yIssues(
      win,
      'the PiP layout editor at a built-in layout',
      '[data-testid="pip-layout-editor"]',
    );

    // Duplicate: his own copy, not saved yet, placed on the canvas.
    await editor.getByTestId('pip-layout-duplicate').click();
    await expect(editor.getByText('Side by side copy (not saved)')).toBeVisible();
    await expect(editor.getByTestId('pip-layout-canvas')).toBeVisible();
    await expect(editor.getByTestId('pip-layout-name')).toHaveValue('Side by side copy');

    // One change, one step to undo; undone, then made again.
    await editor.getByTestId('pip-layout-box-speaker').click();
    const width = editor.getByTestId('pip-layout-box-width');
    await expect(width).toHaveValue('32');
    await width.fill('30');
    await width.blur();
    await expect(editor.getByTestId('pip-layout-undo-line')).toContainText('Changed the speaker box’s width');
    await editor.getByTestId('pip-layout-undo').click();
    await expect(width).toHaveValue('32');
    await expect(editor.getByTestId('pip-layout-undo')).toHaveCount(0);
    await width.fill('30');
    await width.blur();
    await expect(width).toHaveValue('30');
    // The advertised shortcut works from a layout control, outside a native text field.
    await editor.getByTestId('pip-layout-box-speaker').focus();
    await win.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
    await expect(width).toHaveValue('32');
    await expect(editor.getByTestId('pip-layout-undo')).toHaveCount(0);
    await width.fill('30');
    await width.blur();
    await expect(width).toHaveValue('30');
    await expectNoSeriousA11yIssues(
      win,
      'the PiP layout editor at his own layout',
      '[data-testid="pip-layout-editor"]',
    );

    // Saved: in Yours, kept by the library.
    await editor.getByTestId('pip-layout-save').click();
    const own = editor.getByTestId('pip-layout-own').getByTestId('pip-layout-item');
    await expect(own).toHaveCount(1);
    await expect(own).toContainText('Side by side copy');
    const ownId = (await own.getAttribute('data-layout-id')) ?? '';
    expect(ownId).not.toBe('');
    const saved = await win.evaluate(() => (globalThis as PageGlobals).drashti.pip.layouts());
    expect(saved.own.map((l) => l.name)).toEqual(['Side by side copy']);
    expect(saved.own[0]?.boxes.find((b) => b.kind === 'speaker')?.width).toBeCloseTo(0.3, 6);
    expect(saved.chosenId).toBe('slides-big');

    // Use this layout: chosen for the next box, kept by the library.
    await editor.getByTestId('pip-layout-use').click();
    await expect(own.locator('xpath=..').getByTestId('pip-layout-in-use')).toBeVisible();
    await expect(editor.getByTestId('pip-layout-use')).toHaveCount(0);
    await expect
      .poll(
        async () => (await win.evaluate(() => (globalThis as PageGlobals).drashti.pip.layouts())).chosenId,
      )
      .toBe(ownId);
    await editor.getByRole('button', { name: 'Close Picture in Picture layouts' }).click();
    await expect(editor).toHaveCount(0);

    // The hall's screen: a box up comes in the chosen layout.
    await setUpScreen(win);
    const output = await outputPage(app);
    await outputReady(output);
    const slides = await makeSlides(win, 'Placeholder layouts', [{ words: 'Placeholder words one' }], {
      kind: 'cut',
      durationMs: 0,
    });
    await goLive(win, slides, 0);
    await run(win, { type: 'showPip', source: { kind: 'slides' } });
    expect((await engineState(win)).layers.pip?.layout?.id).toBe(ownId);
    await expect(output.getByTestId('pip-box')).toHaveAttribute('data-pip-layout', ownId);

    // Side by side: the speaker's box where the layout puts it, the slides made smaller whole into theirs, over the
    // layout's colour.
    const side = builtInPipLayout('side-by-side');
    const placeOf = (kind: PipLayoutBoxKind, canvas: { width: number; height: number }) => {
      const b = side.boxes.find((x) => x.kind === kind);
      if (!b) throw new Error(`no ${kind} box`);
      return pipBoxPixels(b, canvas);
    };
    const fitted = (
      r: { x: number; y: number; width: number; height: number },
      canvas: { width: number; height: number },
    ) => {
      const t = pipShowTransform(r, canvas);
      return {
        x: t.x,
        y: t.y,
        width: Math.round(canvas.width * t.scale),
        height: Math.round(canvas.height * t.scale),
      };
    };
    await run(win, { type: 'setPipLayout', layoutId: 'side-by-side' });
    expect((await engineState(win)).layers.pip?.swapped).toBe(false);
    await expect
      .poll(async () => {
        const d = await drawnOn(output);
        return (
          d.phase === 'still' &&
          d.layout === 'side-by-side' &&
          d.background &&
          near(rectOf(d.box), placeOf('speaker', d.canvas)) &&
          near(rectOf(d.show), fitted(placeOf('slides', d.canvas), d.canvas))
        );
      })
      .toBe(true);

    // Swap: the two boxes exchange places; the pictures stay in theirs.
    await run(win, { type: 'swapPip' });
    await expect
      .poll(async () => {
        const d = await drawnOn(output);
        return (
          d.phase === 'still' &&
          near(rectOf(d.box), placeOf('slides', d.canvas)) &&
          near(rectOf(d.show), fitted(placeOf('speaker', d.canvas), d.canvas))
        );
      })
      .toBe(true);

    // Slides big: the box as before, the slides the whole screen again, not swapped.
    await run(win, { type: 'setPipLayout', layoutId: 'slides-big' });
    const back = (await engineState(win)).layers.pip;
    expect(back?.layout).toBeUndefined();
    expect(back?.swapped).toBe(false);
    await expect
      .poll(async () => {
        const d = await drawnOn(output);
        return { phase: d.phase, layout: d.layout, transform: d.transform };
      })
      .toEqual({ phase: 'still', layout: '', transform: '' });
  } finally {
    await app.close();
  }
});
