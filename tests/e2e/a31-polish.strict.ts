import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  launchApp,
  letTimePass,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  setUpScreen,
  sizeSlideEditor,
  slideEditorWindow,
  slidesOf,
  type PageGlobals,
} from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow, VIDEO } from './placeholder-show';
import { sizeOperatorWindow } from './window-size';

/*
 * alpha.31's last polish: the same moments of the real windows before and after, for the owner. It judges nothing.
 *   A31_COLOURS=s76,s79   the colours         A31_OUT=/path/before   the pictures' folder
 *   A31_ONLY=editor       the slide editor alone
 *   A31_SNAP=1            each page's own HTML beside its picture, to try a style sheet on without the app
 */
const colours = (process.env['A31_COLOURS'] ?? 's76,s79,s12,s47').split(',');
const sizes = [
  { width: 1440, height: 900 },
  { width: 1024, height: 700 },
];
const out = process.env['A31_OUT'] ?? join('test-results', 'a31-polish');

/** A tick box pressed with the mouse, frame by frame: how far its fill has opened, and how far along its tick is. */
async function filmTick(win: Page): Promise<void> {
  await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('lively'));
  await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'on');
  const tick = win.getByTestId('sound-picture').locator('input[type=checkbox]');
  const frames = tick.evaluate(
    (el) =>
      new Promise<{ ms: number; fill: string; line: string }[]>((done) => {
        el.addEventListener(
          'change',
          () => {
            const from = performance.now();
            const seen: { ms: number; fill: string; line: string }[] = [];
            const look = () => {
              const ms = Math.round(performance.now() - from);
              const fill = getComputedStyle(el, '::before').clipPath;
              const line = getComputedStyle(el, '::after').maskPosition;
              seen.push({ ms, fill, line });
              if (ms < 450) requestAnimationFrame(look);
              else done(seen);
            };
            requestAnimationFrame(look);
          },
          { once: true },
        );
      }),
  );
  await tick.click();
  writeFileSync(join(out, 'tick.json'), JSON.stringify(await frames, null, 1));
}

test('the window, three tools, a dialog, a drawer and the slide editor', async () => {
  test.setTimeout(600_000);
  mkdirSync(out, { recursive: true });
  const { app } = await launchApp(
    { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_NO_TEST_SLIDES: '1' },
    undefined,
    {},
    ['--force-color-profile=srgb'],
  );
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    let sheets = '';
    const shoot = async (page: Page, name: string, size: (s: (typeof sizes)[number]) => Promise<void>) => {
      for (const s of sizes) {
        await size(s);
        for (const id of colours) {
          const chosen = await win.evaluate(
            (c) => (globalThis as PageGlobals).drashti.appearance.choose(c),
            id,
          );
          if (!chosen.ok) throw new Error(`Colour ${id} was refused: ${chosen.message}`);
          await letTimePass(page, 900, 'the colours have glided to the new ones');
          const file = join(out, `${name}-${id}-${String(s.width)}`);
          await page.screenshot({ path: `${file}.png`, animations: 'disabled' });
          if (!process.env['A31_SNAP']) continue;
          writeFileSync(
            `${file}.html`,
            await page.evaluate(() => {
              for (const el of document.querySelectorAll<HTMLInputElement>('input')) {
                el.setAttribute('value', el.value);
                el.toggleAttribute('checked', el.checked);
              }
              return document.documentElement.outerHTML;
            }),
          );
          if (sheets) continue;
          sheets = await page.evaluate(() =>
            [...document.styleSheets]
              .flatMap((sheet) => [...sheet.cssRules].map((r) => r.cssText))
              .join('\n'),
          );
          writeFileSync(join(out, 'sheets.css'), sheets);
        }
      }
    };
    const operator = (s: (typeof sizes)[number]) => sizeOperatorWindow(app, win, s);
    await setUpScreen(win, 'Main Hall', 0);
    await setUpPlaceholderShow(win, { video: true });
    const everything = process.env['A31_ONLY'] !== 'editor';
    if (everything) await shoot(win, '0-home', operator);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
    if (everything) {
      await win.mouse.move(700, 690);
      await shoot(win, '1-window', operator);
      for (const tool of ['timers', 'messages', 'audio'] as const) {
        await openSection(win, tool);
        await win.mouse.move(700, 690);
        await shoot(win, `2-tool-${tool}`, operator);
      }
      await win.getByTestId('open-stream').click();
      await shoot(win, '4-drawer', operator);
      await win.keyboard.press('Escape');
      await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
      await openLibrary(win);
      await win.getByTestId('library-tab-media').click();
      await win.getByTestId('media-item').filter({ hasText: VIDEO }).click({ button: 'right' });
      await win.getByRole('menuitem', { name: /^Sound and picture/u }).click();
      await win.getByTestId('sound-picture').waitFor();
      await shoot(win, '3-dialog', operator);
      await filmTick(win);
      await win.keyboard.press('Escape');
      await win.getByTestId('sound-picture').waitFor({ state: 'detached' });
    }
    await win.getByTestId('playlist-close').click();
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    await openLibrary(win);
    await win.getByTestId('library-tab-presentations').click();
    await win
      .getByTestId('presentation-list')
      .getByRole('button', { name: new RegExp(`^${KIRTAN}`, 'u') })
      .click();
    await win.getByTestId('edit-slides').click();
    const { ed } = await slideEditorWindow(app);
    await shoot(ed, '5-editor', (s) => sizeSlideEditor(app, ed, s));
  } finally {
    await app.close();
  }
});
