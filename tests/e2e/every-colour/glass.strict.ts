import { test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  chooseMenuItem,
  launchApp,
  letTimePass,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  setUpScreen,
  slidesOf,
  windowShowing,
  type PageGlobals,
} from '../helpers/helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow, VIDEO } from '../helpers/shows/placeholder-show';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { openMore } from '../helpers/menu-more';

/*
 * alpha.31's glass: every small thing it is on, in the real windows, as it is seen (100 %) and drawn 4 times as large,
 * for the eye. It judges nothing (tests/rules/look/colours-and-movement/glass.test.ts does).
 *   A31_OUT=/a/folder   A31_COLOURS=s76,s79   A31_PLACES=pro,menu   A31_CSS=/a/sheet.css (tried on without a build)
 */
const colours = (process.env['A31_COLOURS'] ?? 's76,s79,s01,s53,s40').split(',');
const only = process.env['A31_PLACES']?.split(',');
const out = process.env['A31_OUT'] ?? join('test-results', 'a31-glass');
const tried = process.env['A31_CSS'];

test('the levels, the switches, Pro and Simple, a menu and a tip', async () => {
  test.setTimeout(900_000);
  mkdirSync(out, { recursive: true });
  const { app } = await launchApp(
    { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_NO_TEST_SLIDES: '1', DRASHTI_DIAGNOSTICS: '1' },
    undefined,
    {},
    ['--force-color-profile=srgb', '--force-device-scale-factor=1'],
  );
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const escape = () => win.keyboard.press('Escape');
    const place = async (
      name: string,
      parts: readonly string[],
      go: () => Promise<Page>,
      back: () => Promise<unknown>,
    ) => {
      if (only && !only.includes(name)) return;
      try {
        const page = await go();
        if (tried) await page.addStyleTag({ content: readFileSync(tried, 'utf8') });
        const cdp = await page.context().newCDPSession(page);
        for (const id of colours) {
          await win.evaluate(
            async ([c, simple]) => {
              const d = (globalThis as PageGlobals).drashti;
              // Only Pro Mode chooses a colour.
              if (simple) await d.app.setMode('pro');
              await d.appearance.choose(c);
              if (simple) await d.app.setMode('simple');
            },
            [id, name === 'simple'] as const,
          );
          await letTimePass(page, 900, 'the colours have glided to the new ones');
          await page.screenshot({ path: join(out, `${name}-${id}.png`) });
          for (const [i, part] of parts.entries()) {
            const box = await page.locator(part).first().boundingBox();
            if (!box) continue;
            const clip = {
              x: box.x - 8,
              y: box.y - 8,
              width: box.width + 16,
              height: box.height + 16,
              scale: 4,
            };
            const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', clip });
            writeFileSync(join(out, `${name}-${id}-${String(i)}-x4.png`), Buffer.from(data, 'base64'));
          }
        }
        await cdp.detach();
        console.log(`A31_GLASS ${name}: done`);
      } catch (error) {
        console.log(`A31_GLASS ${name}: ${String(error).split('\n').slice(0, 3).join(' | ')}`);
      }
      await back().catch(() => undefined);
    };
    await setUpScreen(win, 'Main Hall', 0);
    await setUpPlaceholderShow(win, { video: true });
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
    for (const [kind, level] of Object.entries({ audio: '35', video: '70' }))
      await win
        .getByTestId(`sound-level-${kind}-slider`)
        .fill(level)
        .catch(() => undefined);
    const LEVELS = '[data-testid="sound-levels"]';
    await place('pro', ['.console-mode-group', LEVELS], () => Promise.resolve(win), escape);
    await place(
      'tip',
      ['[role="tooltip"]'],
      async () => {
        await openSection(win, 'timers');
        await win.getByTestId('all-tools-key').hover();
        await win.locator('[role="tooltip"]').waitFor();
        return win;
      },
      () => win.mouse.move(700, 600),
    );
    await place(
      'switches',
      ['[data-testid="keys-single"]'],
      async () => {
        await chooseMenuItem(app, 'keyboard-shortcuts');
        await win.getByTestId('keys-sheet').waitFor();
        return win;
      },
      escape,
    );
    await place(
      'menu',
      ['[role="menu"]:not([hidden])'],
      async () => {
        await openLibrary(win);
        await win.getByTestId('library-tab-media').click();
        await win.getByTestId('media-item').filter({ hasText: VIDEO }).click({ button: 'right' });
        await openMore(win);
        await win.getByRole('menuitem', { name: /^Sound and picture/u }).hover();
        return win;
      },
      () => Promise.resolve(),
    );
    await place(
      'sliders',
      ['[data-setting="bassDb"]', '[data-setting="soundDelayMs"]'],
      async () => {
        if ((await win.getByRole('menuitem', { name: /^Sound and picture/u }).count()) === 0) {
          await openLibrary(win);
          await win.getByTestId('library-tab-media').click();
          await win.getByTestId('media-item').filter({ hasText: VIDEO }).click({ button: 'right' });
          await openMore(win);
        }
        await win.getByRole('menuitem', { name: /^Sound and picture/u }).click();
        await win.getByTestId('sound-picture').waitFor();
        return win;
      },
      async () => {
        await escape();
        await escape();
      },
    );
    await place(
      'gallery',
      ['[role="switch"]:has(> .h-7)', '[data-toggle-track]', 'input[type="range"]'],
      async () => {
        await chooseMenuItem(app, 'component-gallery');
        const gallery = await windowShowing(app, (p) => p.url().includes('gallery.html'), 'the gallery');
        await gallery.getByText('Size sm').waitFor();
        await gallery.locator('[data-toggle-track]').first().scrollIntoViewIfNeeded();
        return gallery;
      },
      escape,
    );
    await place(
      'simple',
      ['.console-mode-group', LEVELS],
      async () => {
        await win.locator('[data-testid="simple-mode-switch"]').dblclick();
        await win.getByTestId('simple-mode').waitFor();
        await win.mouse.move(700, 600);
        return win;
      },
      () => chooseMenuItem(app, 'switch-mode'),
    );
  } finally {
    await app.close();
  }
});
