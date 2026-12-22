import { test } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  chooseMenuItem,
  launchApp,
  letTimePass,
  LIVE_SECTIONS,
  openSection,
  operatorPage,
  operatorReady,
  setUpScreen,
  slidesOf,
  type PageGlobals,
} from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { sizeOperatorWindow } from './window-size';

/*
 * alpha.31: pictures of the real operator window for the owner's review of the look, with a placeholder sabha running.
 * It judges nothing. The same moments again with a style sheet laid over the window show a change before it is built.
 *   A31_COLOURS=s71,s37      the colours                     A31_SIZES=1440x900,1280x720   the window's sizes
 *   A31_TRIAL=/path/a.css    a style sheet to try            A31_OUT=now                   the pictures' folder
 *   A31_DOM=1                what is drawn, box by box, in dom.txt
 *   A31_PAGES=home,live,today,simple   which pictures, all when not said
 *   A31_TOOLS=1              each tool open, in the first colour and size
 */
const colours = (process.env['A31_COLOURS'] ?? 's58,s37').split(',');
const sizes = (process.env['A31_SIZES'] ?? '1440x900').split(',').map((s) => {
  const [width = 1440, height = 900] = s.split('x').map(Number);
  return { width, height };
});
const pages = (process.env['A31_PAGES'] ?? 'home,live,today,simple').split(',');
const trial = process.env['A31_TRIAL'];
const out = join('test-results', 'a31-ui-tour', process.env['A31_OUT'] ?? 'now');

test('pictures of the operator window for the look', async () => {
  test.setTimeout(600_000);
  mkdirSync(out, { recursive: true });
  // Plain sRGB, so no picture carries this Mac's own display colours.
  const { app } = await launchApp(
    { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_NO_TEST_SLIDES: '1' },
    undefined,
    {},
    ['--force-color-profile=srgb'],
  );
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    if (trial) await win.addStyleTag({ content: readFileSync(trial, 'utf8') });
    const shot = async (name: string) => {
      await letTimePass(win, 800, 'the window has settled for its picture');
      await win.screenshot({ path: join(out, `${name}.png`), animations: 'disabled' });
    };
    const choose = async (id: string) => {
      const chosen = await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), id);
      if (!chosen.ok) throw new Error(`Colour ${id} was refused: ${chosen.message}`);
      await letTimePass(win, 700, 'the colours have glided to the new ones');
    };
    await setUpScreen(win, 'Main Hall', 0);
    await setUpPlaceholderShow(win, { video: true });
    for (const id of pages.includes('home') ? colours : []) {
      await choose(id);
      for (const size of sizes) {
        await sizeOperatorWindow(app, win, size);
        await shot(`${id}-${size.width}-home`);
      }
    }
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
    await win.mouse.move(700, 700);
    for (const id of colours) {
      await choose(id);
      for (const size of sizes) {
        await sizeOperatorWindow(app, win, size);
        await shot(`${id}-${size.width}-live`);
        // Flat boxes that would cut a hole in a moving light: painted as the ground or a panel, and no button.
        if (process.env['A31_FLAT'])
          console.log(
            id,
            await win.evaluate(() => {
              const root = getComputedStyle(document.documentElement);
              const probe = document.createElement('i');
              document.body.append(probe);
              const paints = ['--console-bg', '--console-s1'].map((v) => {
                probe.style.color = root.getPropertyValue(v);
                return getComputedStyle(probe).color;
              });
              probe.remove();
              return [...document.querySelectorAll<HTMLElement>('body *')]
                .filter((n) => paints.includes(getComputedStyle(n).backgroundColor) && n.checkVisibility())
                .map((n) => ({ n, r: n.getBoundingClientRect() }))
                .filter(({ r }) => r.width > 8 && r.height > 8)
                .map(
                  ({ n, r }) =>
                    `${n.tagName} ${n.dataset['testid'] ?? ''} ${(n.getAttribute('class') ?? '').slice(0, 70)} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`,
                )
                .join('\n');
            }),
          );
      }
    }
    if (process.env['A31_DOM']) {
      const outline = await win.evaluate(() => {
        const lines: string[] = [];
        const walk = (el: Element, depth: number) => {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0 || el.closest('[data-testid="live-preview"] *')) return;
          const c = getComputedStyle(el);
          const data = [...el.attributes]
            .filter((a) => /^(id|role|data-|aria-label)/u.test(a.name))
            .map((a) => `${a.name}=${a.value.slice(0, 40)}`)
            .join(' ');
          const own = [...el.childNodes]
            .filter((n) => n.nodeType === 3)
            .map((n) => n.textContent)
            .join('')
            .trim();
          const paint = [
            c.borderTopWidth !== '0px' ? `border:${c.borderTopWidth} ${c.borderTopColor}` : '',
            c.boxShadow !== 'none' ? `shadow:${c.boxShadow.slice(0, 60)}` : '',
            `${c.fontSize}/${c.fontWeight}`,
          ].join(' ');
          lines.push(
            `${' '.repeat(depth)}${el.tagName.toLowerCase()} [${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}] ${data} ${paint} "${own.slice(0, 40)}"`,
          );
          if (el.tagName !== 'svg') for (const child of el.children) walk(child, depth + 1);
        };
        walk(document.body, 0);
        return lines.join('\n');
      });
      writeFileSync(join(out, 'dom.txt'), outline);
    }
    if (process.env['A31_TOOLS']) {
      await choose(colours[0] ?? 's58');
      await sizeOperatorWindow(app, win, sizes[0] ?? { width: 1440, height: 900 });
      for (const tool of LIVE_SECTIONS.filter((t) => t !== 'picture-in-picture')) {
        await openSection(win, tool);
        await shot(`tool-${tool}`);
      }
      for (const [name, id] of [
        ['stream', 'open-stream'],
        ['phones', 'open-network'],
      ] as const) {
        await win.getByTestId(id).click();
        await shot(`panel-${name}`);
        await win.keyboard.press('Escape');
        await letTimePass(win, 400, 'the panel has gone');
      }
    }
    if (pages.includes('today')) {
      await win.getByTestId('drashti-home').click();
      await win.getByTestId('today').waitFor();
      for (const id of colours) {
        await choose(id);
        for (const size of sizes) {
          await sizeOperatorWindow(app, win, size);
          await shot(`${id}-${size.width}-today`);
        }
      }
    }
    // Only Pro chooses a colour, so each one is chosen there first.
    for (const id of pages.includes('simple') ? colours : []) {
      await choose(id);
      await win.getByRole('button', { name: 'Simple Mode', exact: true }).dblclick();
      await win.getByTestId('simple-mode').waitFor();
      for (const size of sizes) {
        await sizeOperatorWindow(app, win, size);
        await shot(`${id}-${size.width}-simple`);
      }
      await chooseMenuItem(app, 'switch-mode');
      await win.getByTestId('simple-mode').waitFor({ state: 'detached' });
    }
  } finally {
    await app.close();
  }
});
