import { expect, test, type Locator, type Page } from '@playwright/test';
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
} from '../helpers/helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow, VIDEO } from '../helpers/shows/placeholder-show';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { openMore } from '../helpers/menu-more';

/*
 * alpha.31's last polish: the same moments of the real windows before and after, for the owner. It judges nothing.
 *   A31_COLOURS=s76,s79   the colours         A31_OUT=/path/before   the pictures' folder
 *   A31_ONLY=editor       the slide editor alone
 *   A31_ONLY=controls     a tick box, a round choice, the sliders and a drawer, pressed for real; at one size
 *   A31_SNAP=1            each page's own HTML beside its picture, to try a style sheet on without the app
 */
const colours = (process.env['A31_COLOURS'] ?? 's76,s79,s12,s47').split(',');
const sizes = [
  { width: 1440, height: 900 },
  { width: 1024, height: 700 },
];
const out = process.env['A31_OUT'] ?? join('test-results', 'a31-polish');

/** A tick box pressed with the mouse, frame by frame: how far its fill has opened, and how far along its tick is. */
async function filmTick(win: Page, tick: Locator): Promise<void> {
  await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('lively'));
  await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'on');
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

/** Presses a box, then holds what the press set going and takes a picture at each of these moments (ms). */
async function heldPress(win: Page, target: Locator, around: Locator, name: string, at: number[]) {
  await target.evaluate((el) => {
    el.addEventListener(
      'change',
      () =>
        requestAnimationFrame(() => {
          const held = document
            .getAnimations()
            .filter(
              ({ effect }) => effect instanceof KeyframeEffect && effect.target instanceof HTMLInputElement,
            );
          for (const one of held) one.pause();
          Object.assign(globalThis, { held31: held });
        }),
      { once: true },
    );
  });
  await target.click();
  await expect
    .poll(() => win.evaluate(() => (globalThis as { held31?: Animation[] }).held31?.length ?? -1))
    .toBeGreaterThan(0);
  const box = await around.boundingBox();
  if (!box) throw new Error(`${name}: nothing to take a picture of`);
  const clip = { x: box.x - 6, y: box.y - 6, width: Math.min(box.width + 12, 300), height: box.height + 12 };
  for (const ms of at) {
    await win.evaluate((ms) => {
      for (const one of (globalThis as { held31?: Animation[] }).held31 ?? []) one.currentTime = ms;
    }, ms);
    await win.screenshot({ path: join(out, `${name}-${String(ms).padStart(3, '0')}.png`), clip });
  }
  await win.evaluate(() => {
    for (const one of (globalThis as { held31?: Animation[] }).held31 ?? []) one.finish();
    Object.assign(globalThis, { held31: undefined });
  });
}

/** The controls themselves in each colour, pressed for real: Sound and picture, a group's languages, the Stream drawer. */
async function takeControls(win: Page): Promise<void> {
  const colour = async (id: string) => {
    const chosen = await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), id);
    if (!chosen.ok) throw new Error(`Colour ${id} was refused: ${chosen.message}`);
    await letTimePass(win, 900, 'the colours have glided to the new ones');
  };
  const take = (name: string) => win.screenshot({ path: join(out, `${name}.png`) });
  await openLibrary(win);
  await win.getByTestId('library-tab-media').click();
  await win.getByTestId('media-item').filter({ hasText: VIDEO }).click({ button: 'right' });
  await openMore(win);
  await win.getByRole('menuitem', { name: /^Sound and picture/u }).click();
  const dialog = win.getByTestId('sound-picture');
  await dialog.waitFor();
  // A switch since alpha.32, drawn as those chosen in the Appearance window; the tick boxes are the languages'.
  const even = dialog.getByRole('switch').first();
  const steps = [0, 60, 120, 168, 200, 240, 280];
  const bass = dialog.locator('input[type=range]').first();
  const rail = await bass.boundingBox();
  if (!rail) throw new Error('No slider in Sound and picture');
  await win.mouse.move(rail.x + rail.width / 2, rail.y + rail.height / 2);
  await win.mouse.down();
  await win.mouse.move(rail.x + rail.width * 0.8, rail.y + rail.height / 2, { steps: 6 });
  await win.mouse.up();
  for (const id of colours) {
    await colour(id);
    if (await even.isChecked()) await even.click();
    await letTimePass(win, 400, 'the switch has gone back');
    await take(`dialog-off-${id}`);
    await even.click();
    await expect(even).toBeChecked();
    await letTimePass(win, 400, 'the switch has gone over');
    await take(`dialog-on-${id}`);
  }
  await win.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  await win.getByRole('button', { name: 'Screens', exact: true }).click();
  const picker = win.getByTestId('language-picker').first();
  for (const id of colours) {
    await colour(id);
    await picker.getByTestId('languages-all').click();
    await picker.scrollIntoViewIfNeeded();
    await letTimePass(win, 400, 'the balls have changed places');
    const some = picker.getByTestId('languages-some');
    await heldPress(win, some, some.locator('xpath=..'), `round-${id}`, steps);
    await expect(some).toBeChecked();
    await take(`screens-${id}`);
    const tick = picker.getByRole('checkbox').first();
    if (id === colours[0]) await filmTick(win, tick);
    if (await tick.isChecked()) await tick.click();
    await letTimePass(win, 400, 'the tick is wiped back');
    await heldPress(win, tick, tick.locator('xpath=..'), `tick-${id}`, steps);
    await expect(tick).toBeChecked();
  }
  await win.keyboard.press('Escape');
  await picker.waitFor({ state: 'detached' });
  await win.getByTestId('open-stream').click();
  await win.getByTestId('stream-panel').waitFor();
  for (const id of colours) {
    await colour(id);
    await take(`drawer-${id}`);
  }
}

test('the window, three tools, a dialog, a drawer and the slide editor', async () => {
  test.setTimeout(process.env['A31_ONLY'] === 'controls' ? 130_000 : 600_000);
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
    if (process.env['A31_ONLY'] === 'controls') {
      await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
      await takeControls(win);
      return;
    }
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
      await openMore(win);
      await win.getByRole('menuitem', { name: /^Sound and picture/u }).click();
      await win.getByTestId('sound-picture').waitFor();
      await shoot(win, '3-dialog', operator);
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
