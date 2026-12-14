import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import type { PageGlobals } from './helpers';

/** Acceptance checks for the actual joined grid; this helper creates no UI or palette fixture. */
export function arrangementBottomParts(win: Page): {
  bar: Locator;
  room: Locator;
  wallpaper: Locator;
  blackout: Locator;
  help: Locator;
} {
  const bar = win.getByTestId('layer-bar');
  return {
    bar,
    room: bar.locator('[data-bar-room="clear-all"]'),
    wallpaper: win.locator('[data-arrangement-slot="wallpaper"]'),
    blackout: bar.getByTestId('blackout-button'),
    help: bar.getByTestId('help-toggle'),
  };
}

/** Run under each arrangement's own validated dark/light combination, selected by the joined QA caller. */
export async function expectArrangementBottom(win: Page): Promise<void> {
  const { bar, room, wallpaper, help } = arrangementBottomParts(win);
  await expect(bar).toHaveAttribute('data-arrangement-bottom', 'true');
  await expect(bar.locator('[data-testid="wallpaper-button"]')).toHaveCount(0);
  await expect(wallpaper).toBeVisible();
  await expect(bar.getByTestId('bar-lower-thirds')).toHaveText('Lower Thirds');
  await expect(bar.getByTestId('bar-lower-thirds')).toHaveAttribute('data-opener', '');
  await expect(bar.getByTestId('bar-lower-thirds')).toHaveAttribute('data-clear-identity', 'lower-thirds');
  for (const layer of ['slide', 'background', 'audio', 'messages']) {
    await expect(bar.locator(`[data-clear-room="${layer}"] > button`)).toBeVisible();
    await expect(bar.locator(`[data-clear-room="${layer}"] > button`)).toHaveAccessibleName(
      new RegExp(`^Clear ${layer}(?: \\(on screen\\))?$`, 'u'),
    );
  }

  const geometry = await bar.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return {
      x: box.x,
      y: box.y,
      right: box.right,
      bottom: box.bottom,
      height: box.height,
      overflow: element.scrollWidth - element.clientWidth,
      leftPadding: Number.parseFloat(getComputedStyle(element).paddingLeft),
      rightPadding: Number.parseFloat(getComputedStyle(element).paddingRight),
      viewWidth: window.innerWidth,
      viewHeight: window.innerHeight,
      clipped: Array.from(element.querySelectorAll('button')).flatMap((button) => {
        const rect = button.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return [];
        const outside =
          rect.left < box.left || rect.right > box.right || rect.top < box.top || rect.bottom > box.bottom;
        return outside || button.scrollWidth > button.clientWidth
          ? [button.getAttribute('aria-label') ?? button.textContent]
          : [];
      }),
    };
  });
  expect(geometry.height).toBe(42);
  expect(geometry.overflow).toBeLessThanOrEqual(0);
  expect(geometry.clipped).toEqual([]);
  expect(geometry.x).toBeGreaterThanOrEqual(0);
  expect(geometry.right).toBeLessThanOrEqual(geometry.viewWidth);
  expect(geometry.bottom).toBeLessThanOrEqual(geometry.viewHeight);
  expect(geometry.bottom).toBe(geometry.viewHeight);
  const clearBox = await room.boundingBox();
  const wallBox = await wallpaper.boundingBox();
  expect(clearBox).not.toBeNull();
  expect(wallBox).not.toBeNull();
  if (clearBox && wallBox) {
    expect(clearBox.x).toBe(wallBox.x + geometry.leftPadding);
    expect(clearBox.width + geometry.leftPadding + geometry.rightPadding).toBeCloseTo(wallBox.width, 5);
    expect(wallBox.y + wallBox.height).toBe(geometry.y);
  }
  expect((await help.boundingBox())?.height).toBe(32);
  await expectBottomEndCell(bar, false);
  await expect(win.getByRole('region', { name: 'Status', exact: true })).toHaveCount(0);
}

async function expectBottomEndCell(bar: Locator, simple: boolean): Promise<void> {
  const end = bar.locator('[data-bar-end]');
  await expect(end).toHaveCount(1);
  const order = await end
    .locator('button:visible')
    .evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute('data-testid') ?? button.getAttribute('aria-label')),
    );
  expect(order.at(-1)).toBe(simple ? 'simple-blackout' : 'blackout-button');
  expect(order.at(-2)).toBe('help-toggle');
  if (simple) expect(order.indexOf('simple-wallpaper')).toBeLessThan(order.indexOf('help-toggle'));
}

const showState = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);

/** Existing commands and real keys only; call in the disposable joined QA app, with single keys enabled. */
export async function exerciseArrangementBottom(win: Page): Promise<void> {
  const { bar, room, blackout, wallpaper } = arrangementBottomParts(win);
  const start = await showState(win);
  const before = await room.boundingBox();
  const presentationId = await win.evaluate(async () => {
    const [first] = await (globalThis as PageGlobals).drashti.library.listPresentations();
    return first?.id ?? null;
  });
  expect(presentationId, 'the disposable app supplies a placeholder presentation').not.toBeNull();
  const takeSlide = () =>
    win.evaluate(async (id) => {
      if (id === null) throw new Error('No placeholder presentation');
      await (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId: id,
        slideIndex: 0,
      });
    }, presentationId);
  try {
    await takeSlide();
    await expect(bar.getByRole('button', { name: 'Clear slide (on screen)', exact: true })).toBeEnabled();
    await win.keyboard.press('F2');
    await expect.poll(async () => (await showState(win)).layers.slide).toBeNull();
    await expect(bar.getByRole('button', { name: 'Clear slide', exact: true })).toBeDisabled();

    await takeSlide();
    await win.keyboard.press('F1');
    const putBack = bar.getByTestId('put-back');
    await expect(putBack).toBeVisible();
    expect(await room.boundingBox()).toEqual(before);
    await putBack.click();
    await expect.poll(async () => (await showState(win)).layers.slide).not.toBeNull();
    expect(await room.boundingBox()).toEqual(before);

    await win.keyboard.press('B');
    await expect.poll(async () => (await showState(win)).blackout).toBe(!start.blackout);
    await expect(blackout).toContainText(start.blackout ? 'Black-out' : 'Black-out is on');
    await win.keyboard.press('.');
    await expect.poll(async () => (await showState(win)).blackout).toBe(start.blackout);

    await win.keyboard.press('F12');
    await expect.poll(async () => (await showState(win)).wallpaper).toBe(!start.wallpaper);
    await expect(wallpaper).toContainText(start.wallpaper ? 'Wallpaper' : 'Wallpaper is on');
    await win.keyboard.press('F12');
    await expect.poll(async () => (await showState(win)).wallpaper).toBe(start.wallpaper);
    await expectArrangementBottom(win);
  } finally {
    await win.evaluate(async ({ blackout: on, wallpaper: wall }) => {
      const d = (globalThis as PageGlobals).drashti;
      await d.engine.dispatch({ type: 'setBlackout', on });
      await d.engine.dispatch({ type: 'setWallpaper', on: wall });
    }, start);
  }
}

/** The existing Simple bar keeps its Help Tab stop and its in-strip Wallpaper access. */
export async function expectSimpleBottomHelp(win: Page): Promise<void> {
  const bar = win.getByTestId('simple-buttons');
  const help = bar.getByTestId('help-toggle');
  await expect(help).toBeVisible();
  expect((await help.boundingBox())?.height).toBe(32);
  await expect(bar.getByTestId('simple-wallpaper')).toBeVisible();
  await expect(bar.getByTestId('simple-blackout')).toBeVisible();
  await expect(bar.locator('[data-testid="bar-lower-thirds"]')).toHaveCount(0);
  await expectBottomEndCell(bar, true);
  await expect(win.getByRole('region', { name: 'Status', exact: true })).toHaveCount(0);
}
