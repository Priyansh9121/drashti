import { test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sizeWindow } from '../helpers/seeing/fit-sweep';
import {
  chooseMenuItem,
  launchApp,
  letTimePass,
  LIVE_SECTIONS,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  setUpScreen,
  slideEditorWindow,
  slidesOf,
  windowShowing,
  type PageGlobals,
} from '../helpers/helpers';
import { openPipWindow } from '../pip/pip-window';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow, VIDEO } from '../helpers/shows/placeholder-show';

/*
 * alpha.31: every kind of button in every window, at rest, pointed at, pressed, with the keyboard on it and off, for the
 * eye (it judges nothing). The states are held by the browser's own tools: taking a picture lets go of a real pointer.
 *   A31_OUT=/a/folder   A31_COLOURS=s76,s79   A31_SIZES=1440x900,1024x700   A31_PLACES=live,simple (all when not said)
 * The places in MAIN are taken in every colour and size, those in SOME in every colour, the rest in the first two.
 * Each is left as pictures, one a state, with a list of its buttons, and as its page (dom), to be drawn again.
 */
const MAIN = ['live', 'simple', 'gallery'];
const SOME = ['link', 'ask', 'appearance'];
const colours = (process.env['A31_COLOURS'] ?? 's76,s79').split(',');
const sizes = (process.env['A31_SIZES'] ?? '1440x900').split(',').map((s) => {
  const [width = 1440, height = 900] = s.split('x').map(Number);
  return { width, height };
});
const only = process.env['A31_PLACES']?.split(',');
const out = process.env['A31_OUT'] ?? join('test-results', 'a31-keys');
const BUTTONS =
  'button, a[data-variant], [role="switch"], [role="tab"], input[type="range"], input[type="checkbox"], input[type="radio"], [data-choice-card]';

test('pictures of every kind of button in every state', async () => {
  test.setTimeout(1_500_000);
  mkdirSync(out, { recursive: true });
  const { app } = await launchApp(
    { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_NO_TEST_SLIDES: '1', DRASHTI_DIAGNOSTICS: '1' },
    undefined,
    {},
    ['--force-color-profile=srgb'],
  );
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // Only Pro Mode chooses a colour.
    const choose = (id: string, simple: boolean) =>
      win.evaluate(
        async ([c, back]) => {
          const d = (globalThis as PageGlobals).drashti;
          if (back) await d.app.setMode('pro');
          await d.appearance.choose(c);
          if (back) await d.app.setMode('simple');
        },
        [id, simple] as const,
      );

    const page = (p: Page) =>
      p.evaluate(() => {
        const copy = document.documentElement.cloneNode(true) as HTMLElement;
        for (const part of copy.querySelectorAll('script, link, meta')) part.remove();
        return {
          sheets: [...document.styleSheets].map((s) => s.href ?? ''),
          html: copy.outerHTML,
        };
      });
    const states = async (p: Page, name: string) => {
      const buttons = await p.evaluate((all) => {
        for (const n of document.querySelectorAll('[data-a31-n]')) n.removeAttribute('data-a31-n');
        return [...document.querySelectorAll<HTMLElement>(all)].flatMap((n, i) => {
          const r = n.getBoundingClientRect();
          const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          if (!n.checkVisibility() || r.width < 4 || !at || !(n.contains(at) || at.contains(n))) return [];
          n.setAttribute('data-a31-n', String(i));
          return [
            {
              n: i,
              kind: `${n.tagName.toLowerCase()} ${n.dataset['variant'] ?? n.getAttribute('role') ?? n.getAttribute('type') ?? ''}`,
              said: (n.getAttribute('aria-label') ?? n.textContent.trim()).slice(0, 40),
              testid: n.dataset['testid'] ?? '',
              box: [r.x, r.y, r.width, r.height],
              off: n.matches(':disabled, [aria-disabled="true"]'),
            },
          ];
        });
      }, BUTTONS);
      writeFileSync(join(out, `${name}.json`), JSON.stringify(buttons));
      const cdp = await p.context().newCDPSession(p);
      await cdp.send('DOM.enable');
      await cdp.send('CSS.enable');
      const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
      const { nodeIds } = await cdp.send('DOM.querySelectorAll', {
        nodeId: root.nodeId,
        selector: '[data-a31-n]',
      });
      const hold = async (forcedPseudoClasses: string[]) => {
        for (const nodeId of nodeIds) await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses });
        await letTimePass(p, 330, 'the keys have settled');
      };
      for (const [state, held] of [
        ['rest', []],
        ['hover', ['hover']],
        ['pressed', ['hover', 'active']],
        ['focus', ['focus', 'focus-visible']],
      ] as const) {
        await hold([...held]);
        await p.screenshot({ path: join(out, `${name}.${state}.png`), animations: 'disabled' });
      }
      await hold([]);
      await cdp.detach();
      // Off: as the page draws a button that cannot be pressed.
      await p.evaluate(() => {
        for (const n of document.querySelectorAll('[data-a31-n]:not([disabled])')) {
          n.setAttribute('disabled', '');
          n.setAttribute('data-a31-off', '');
        }
      });
      await letTimePass(p, 200, 'the keys have settled');
      await p.screenshot({ path: join(out, `${name}.off.png`), animations: 'disabled' });
      await p.evaluate(() => {
        for (const n of document.querySelectorAll('[data-a31-off]')) {
          n.removeAttribute('disabled');
          n.removeAttribute('data-a31-off');
        }
      });
    };
    /** One place: its page once, and its buttons in every colour and size. */
    const place = async (name: string, go: () => Promise<Page>, back: () => Promise<unknown>) => {
      if (only && !only.includes(name)) return;
      try {
        const p = await go();
        const url = new URL(p.url()).pathname.split('/').at(-1) ?? '';
        await p.mouse.move(2, 2);
        const main = MAIN.includes(name);
        for (const size of main ? sizes : sizes.slice(0, 1)) {
          await sizeWindow(app, p, url as Parameters<typeof sizeWindow>[2], size);
          for (const id of main || SOME.includes(name) ? colours : colours.slice(0, 2)) {
            await choose(id, name === 'simple');
            await letTimePass(p, 700, 'the colours have glided to the new ones');
            writeFileSync(
              join(out, `${name}.${id}.${String(size.width)}.dom.json`),
              JSON.stringify(await page(p)),
            );
            await states(p, `${name}.${id}.${String(size.width)}`);
          }
        }
        console.log(`A31_KEYS ${name}: done`);
      } catch (error) {
        console.log(`A31_KEYS ${name}: ${String(error).split('\n').slice(0, 3).join(' | ')}`);
      }
      await back().catch(() => undefined);
    };
    const escape = () => win.keyboard.press('Escape');
    const over = (go: () => Promise<unknown>, testid: string) => async () => {
      await go();
      await win.getByTestId(testid).first().waitFor({ timeout: 8_000 });
      await letTimePass(win, 500, 'it has opened');
      return win;
    };
    const menu = (id: string) => () => chooseMenuItem(app, id);

    await setUpScreen(win, 'Main Hall', 0);
    await place('home', () => Promise.resolve(win), escape);
    await setUpPlaceholderShow(win, { video: true });
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
    await place(
      'live',
      async () => {
        await openSection(win, 'timers');
        return win;
      },
      escape,
    );
    await place(
      'covered',
      async () => {
        await win.getByTestId('blackout-button').click();
        return win;
      },
      () => win.getByTestId('blackout-button').click(),
    );
    for (const tool of LIVE_SECTIONS)
      if (tool !== 'timers')
        await place(
          `tool-${tool}`,
          async () => {
            await openSection(win, tool);
            return win;
          },
          escape,
        );
    await place('link', over(menu('import-from-link'), 'link-paste'), escape);
    await place('appearance', over(menu('appearance-window'), 'appearance-dialog'), escape);
    await place('midi', over(menu('tools-midi'), 'midi-dialog'), escape);
    await place('events', over(menu('events-out'), 'events-dialog'), escape);
    await place('backups', over(menu('scheduled-backups'), 'backups-dialog'), escape);
    await place(
      'stream',
      over(() => win.getByTestId('open-stream').click(), 'stream-panel'),
      escape,
    );
    await place(
      'phones',
      over(() => win.getByTestId('open-network').click(), 'network-panel'),
      escape,
    );
    await place(
      'ask',
      over(() => win.getByTestId('switch-audience').click(), 'screen-switch-ask'),
      escape,
    );
    await place(
      'edit-video',
      over(async () => {
        await openLibrary(win);
        await win.getByTestId('library-tab-media').click();
        await win.getByTestId('media-item').filter({ hasText: VIDEO }).click({ button: 'right' });
        await win.getByRole('menuitem', { name: 'Edit Video…', exact: true }).click();
      }, 'edit-video'),
      async () => {
        await escape();
        await escape();
      },
    );
    await place('pip', () => openPipWindow(app, win), escape);
    await place(
      'studio',
      async () => {
        await openSection(win, 'lower-thirds');
        await win.getByTestId('lower-third-studio').click();
        const studio = await windowShowing(app, (p) => p.url().includes('lower-thirds.html'), 'the studio');
        await studio.getByTestId('lt-studio').waitFor({ timeout: 30_000 });
        return studio;
      },
      escape,
    );
    await place(
      'gallery',
      async () => {
        await chooseMenuItem(app, 'component-gallery');
        const gallery = await windowShowing(app, (p) => p.url().includes('gallery.html'), 'the gallery');
        await gallery.getByText('Size sm').waitFor();
        return gallery;
      },
      escape,
    );
    await place(
      'editor',
      async () => {
        await openLibrary(win);
        await win.getByTestId('library-tab-presentations').click();
        await win.getByTestId('presentation-row').filter({ hasText: KIRTAN }).first().click();
        await win.getByTestId('edit-slides').click();
        return (await slideEditorWindow(app)).ed;
      },
      escape,
    );
    await place(
      'simple',
      async () => {
        await win.locator('[data-testid="simple-mode-switch"]').dblclick();
        await win.getByTestId('simple-mode').waitFor();
        return win;
      },
      () => chooseMenuItem(app, 'switch-mode'),
    );
  } finally {
    await app.close();
  }
});
