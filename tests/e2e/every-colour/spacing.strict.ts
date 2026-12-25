import { expect, test, type Locator } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dispatch } from '../helpers/seeing/hall-looks';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  setUpScreen,
  type PageGlobals,
} from '../helpers/helpers';

/*
 * alpha.31: room to breathe. At every size the window can have, in Pro and Simple: controls that do different things
 * stand apart, nothing is pressed against the window's edge or its own box, and nothing runs over.
 * A31_TRY_CSS names a style sheet to try first, before it is built into the app.
 */
/** Pixels between two boxes, and to the window's edge: less in the smallest window, where ten tools must fit. */
const ROOM = { APART: 6, EDGE: 8 };
const SMALL_ROOM = { APART: 4, EDGE: 4 };
const SIZES = [
  [1024, 700],
  [1280, 800],
  [1440, 860],
  [1920, 1080],
] as const;
const tryCss = process.env['A31_TRY_CSS'];

/** The share of a level slider's middle line that is drawn: its rail runs from end to end, so nearly all of it. */
const railDrawn = async (slider: Locator): Promise<number> => {
  const picture = (await slider.screenshot()).toString('base64');
  return slider.evaluate(async (_, data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height);
    const at = canvas.getContext('2d');
    if (!at) throw new Error('no canvas');
    at.drawImage(image, 0, 0);
    const line = (y: number) => at.getImageData(0, y, image.width, 1).data;
    const middle = line(Math.floor(image.height / 2));
    const bare = line(1);
    let drawn = 0;
    for (let i = 0; i < middle.length; i += 4)
      if ([0, 1, 2].some((c) => Math.abs((middle[i + c] ?? 0) - (bare[i + c] ?? 0)) > 12)) drawn++;
    return drawn / image.width;
  }, picture);
};

test('controls have room around them at every size, and nothing runs over', async () => {
  test.setTimeout(300_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 0);
    const presentationId = await win.evaluate(async () => {
      const { drashti } = globalThis as PageGlobals;
      const made = await drashti.library.newFromWords(
        'Placeholder slides for the evening sabha',
        'Placeholder one\n\nPlaceholder two\n\nPlaceholder three',
      );
      if (!made.ok) throw new Error(made.message);
      await drashti.appearance.choose('s58');
      return made.id;
    });
    expect(await dispatch(win, { type: 'goLive', presentationId, slideIndex: 0 })).toMatchObject({
      ok: true,
    });
    if (tryCss) await win.addStyleTag({ content: readFileSync(tryCss, 'utf8') });
    const rounds = (['pro', 'simple'] as const).flatMap((mode) =>
      SIZES.map((size) => [mode, ...size] as const),
    );
    for (const [mode, width, height] of rounds) {
      await win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode);
      await expect(win.getByTestId('simple-mode')).toHaveCount(mode === 'simple' ? 1 : 0);
      await app.evaluate(
        ({ BrowserWindow }, o) => {
          const one = BrowserWindow.getAllWindows().find((w) =>
            w.webContents.getURL().includes('index.html'),
          );
          one?.setContentSize(o.width, o.height);
        },
        { width, height },
      );
      await expect.poll(() => win.evaluate(() => innerWidth)).toBe(width);
      await letTimePass(win, 400, 'the layout has settled');
      await win.screenshot({
        path: join(
          'test-results',
          'a31-spacing-pictures',
          `${tryCss ? 'tried' : 'now'}-${mode}-${String(width)}.png`,
        ),
      });
      const found = await win.evaluate(
        ({ APART, EDGE }) => {
          const named = (e: Element) =>
            (e.getAttribute('data-testid') ?? e.getAttribute('aria-label') ?? e.textContent.trim()).slice(
              0,
              32,
            );
          const controls = [
            ...document.querySelectorAll(
              'button, a[href], input, select, [role="tab"], [role="switch"], [data-testid="arrangement-next-preview"]',
            ),
          ]
            .filter(
              (e) =>
                e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
                !e.closest('[inert]'),
            )
            .filter((e) => {
              // Only what is seen whole: a control scrolled out of its list is not beside anything.
              const r = e.getBoundingClientRect();
              for (let p = e.parentElement; p; p = p.parentElement) {
                if (getComputedStyle(p).overflowY === 'visible') continue;
                const box = p.getBoundingClientRect();
                if (r.bottom > box.bottom + 1 || r.top < box.top - 1) return false;
              }
              return true;
            })
            .map((e) => ({
              e,
              r: e.getBoundingClientRect(),
              group: e.closest(
                '[role="tablist"], [role="group"], [role="radiogroup"], ul, ol, .arrangement-list-head',
              ),
              // A button drawn without a box of its own may sit closer: its words keep their own room.
              boxed:
                e.matches('[role="img"]') ||
                ((s) =>
                  (s.borderTopWidth !== '0px' && !/[,/] 0\)$/.test(s.borderTopColor)) ||
                  s.boxShadow !== 'none' ||
                  !/[,/] 0\)$/.test(s.backgroundColor))(getComputedStyle(e)),
            }))
            .filter(({ r }) => r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight);
          const tight: string[] = [];
          const edge: string[] = [];
          const over: string[] = [];
          for (const [i, a] of controls.entries()) {
            const near = Math.min(a.r.left, innerWidth - a.r.right, innerHeight - a.r.bottom);
            if (near < EDGE) edge.push(`${named(a.e)} ${near.toFixed(0)}`);
            for (const b of controls.slice(i + 1)) {
              if (!a.boxed || !b.boxed) continue;
              if (a.e.contains(b.e) || b.e.contains(a.e) || (a.group && a.group === b.group)) continue;
              const x = Math.max(a.r.left, b.r.left) - Math.min(a.r.right, b.r.right);
              const y = Math.max(a.r.top, b.r.top) - Math.min(a.r.bottom, b.r.bottom);
              const gap = x < 0 ? y : y < 0 ? x : Infinity;
              if (gap < APART) tight.push(`${named(a.e)} | ${named(b.e)} ${gap.toFixed(0)}`);
            }
          }
          for (const e of document.querySelectorAll('body *')) {
            if (
              !(e instanceof HTMLElement) ||
              !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })
            )
              continue;
            const s = getComputedStyle(e);
            const r = e.getBoundingClientRect();
            if (r.width < 4 || r.height < 4 || e.closest('[aria-hidden="true"], .sr-only, [aria-live]'))
              continue;
            const words = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
            if (
              words &&
              e.scrollWidth > e.clientWidth + 1 &&
              e.clientWidth > 0 &&
              s.textOverflow !== 'ellipsis'
            )
              over.push(`${named(e)}: ${String(e.scrollWidth)} in ${String(e.clientWidth)}`);
            if (words && (r.right > innerWidth + 1 || (r.left < -1 && r.right > 0)))
              over.push(`${named(e)}: off the window`);
          }
          if (document.documentElement.scrollWidth > innerWidth) over.push('the window scrolls sideways');
          return { tight, edge, over };
        },
        width < 1200 ? SMALL_ROOM : ROOM,
      );
      for (const slider of await win.locator('input.live-level:visible').all())
        expect
          .soft(await railDrawn(slider), `${mode}, ${String(width)} wide: the level slider's rail is drawn`)
          .toBeGreaterThan(0.8);
      for (const [what, list] of Object.entries(found))
        expect.soft(list, `${mode}, ${String(width)} wide: ${what}`).toEqual([]);
    }
  } finally {
    await app.close();
  }
});
