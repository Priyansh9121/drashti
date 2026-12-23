import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { openEditor, openToolPanel } from './tool-window';
import {
  chooseMenuItem,
  closeLibrary,
  LIVE_SECTIONS,
  openLibrary,
  openSection,
  type PageGlobals,
  slideEditorWindow,
  slidesOf,
  windowShowing,
} from './helpers';
import { openPipWindow } from './pip-window';
import { KIRTAN, PLAYLIST, VIDEO } from './placeholder-show';

/*
 * Every place of Drashti a person works in, each opened the way a person opens it and left again (alpha.31, the hard
 * tests): the window in both modes, its drawers, tools, menus and dialogs, and its other windows. The placeholder show
 * is up first (setUpPlaceholderShow, with its video).
 */
export interface Place {
  name: string;
  /** Opened: its page, and what of the page it is. */
  go(): Promise<{ page: Page; root: string }>;
  back(): Promise<unknown>;
}

export function placesOf(app: ElectronApplication, win: Page): Place[] {
  const here = (root: string, page = win) => Promise.resolve({ page, root });
  const gone = async (root: string) => {
    for (let i = 0; i < 3 && (await win.locator(root).count()) > 0; i++) {
      await win.keyboard.press('Escape');
      await win
        .locator(root)
        .first()
        .waitFor({ state: 'detached', timeout: 1500 })
        .catch(() => undefined);
    }
    await expect(win.locator(root), 'it closes').toHaveCount(0);
  };
  /** One over the window: a dialog, a menu. */
  const over = (name: string, open: () => Promise<unknown>, testid: string): Place => {
    const root = testid.startsWith('[') ? testid : `[data-testid="${testid}"]`;
    return {
      name,
      async go() {
        await open();
        await win.locator(root).first().waitFor({ timeout: 10_000 });
        return { page: win, root };
      },
      back: () => gone(root),
    };
  };
  const byMenu = (id: string) => () => chooseMenuItem(app, id);
  const press = (testid: string) => () => win.getByTestId(testid).click();
  /** One of its own windows. */
  const window = (name: string, open: () => Promise<Page>): Place => {
    let page: Page | undefined;
    return {
      name,
      async go() {
        page = await open();
        return { page, root: 'body' };
      },
      back: async () => {
        await page?.close();
        page = undefined;
      },
    };
  };
  return [
    { name: 'Pro', go: () => here('#root'), back: () => Promise.resolve() },
    {
      name: 'Pro, covered',
      async go() {
        await press('blackout-button')();
        await press('wallpaper-button')();
        return here('#root');
      },
      async back() {
        await press('wallpaper-button')();
        await press('blackout-button')();
      },
    },
    {
      name: 'home',
      async go() {
        await press('drashti-home')();
        await win.getByTestId('today').waitFor();
        return here('[data-testid="today"]');
      },
      async back() {
        await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
        await expect(slidesOf(win, KIRTAN).first()).toBeVisible();
      },
    },
    {
      name: 'library',
      async go() {
        await openLibrary(win);
        return here('[data-testid="library-sheet"]');
      },
      back: () => closeLibrary(win),
    },
    {
      name: 'library, media',
      async go() {
        await openLibrary(win);
        await press('library-tab-media')();
        await win.getByTestId('media-item').filter({ hasText: VIDEO }).waitFor();
        return here('[data-testid="library-sheet"]');
      },
      async back() {
        await press('library-tab-presentations')();
        await closeLibrary(win);
      },
    },
    {
      name: 'Sabha flow',
      async go() {
        await press('sabha-flow-button')();
        await win.getByTestId('sabha-flow').waitFor();
        return here('[data-testid="sabha-flow"]');
      },
      back: () => press('sabha-flow-close')(),
    },
    ...LIVE_SECTIONS.map((tool): Place => ({
      name: `tool ${tool}`,
      async go() {
        await openSection(win, tool);
        return here(`[data-testid="tool-slot-${tool}"]`);
      },
      back: () => Promise.resolve(),
    })),
    over(
      'playlist menu',
      () => win.getByRole('button', { name: 'Playlist actions' }).click(),
      '[role="menu"]',
    ),
    over('slide menu', () => slidesOf(win, KIRTAN).nth(1).click({ button: 'right' }), '[role="menu"]'),
    over('link', byMenu('import-from-link'), '[aria-modal="true"]'),
    over('appearance', byMenu('appearance-window'), 'appearance-dialog'),
    over('MIDI', byMenu('tools-midi'), 'midi-dialog'),
    over('events out', byMenu('events-out'), 'events-dialog'),
    over('backups', byMenu('scheduled-backups'), 'backups-dialog'),
    over('drop folder', byMenu('drop-folder'), '[aria-modal="true"]'),
    over('opening', byMenu('opening'), '[aria-modal="true"]'),
    over('simple features', byMenu('simple-features'), '[aria-modal="true"]'),
    over('set up screens', byMenu('set-up-screens'), '[aria-modal="true"]'),
    over('keys', byMenu('keyboard-shortcuts'), '[aria-modal="true"]'),
    over('report', byMenu('report-problem'), '[aria-modal="true"]'),
    over('about', byMenu('about'), '[aria-modal="true"]'),
    over('stream', press('open-stream'), 'stream-panel'),
    over('phones', press('open-network'), 'network-panel'),
    over('calendar', press('today-calendar'), 'calendar-dialog'),
    over('dashboard', press('screens-summary'), 'screens-dashboard'),
    over(
      'Screens',
      () => win.getByRole('button', { name: 'Screens', exact: true }).click(),
      '[aria-modal="true"]',
    ),
    over('a question', press('switch-audience'), 'screen-switch-ask'),
    window('window pip', () => openPipWindow(app, win)),
    window('window timer', async () => {
      const panel = await openToolPanel(win, 'timers');
      return openEditor(app, panel.getByRole('button', { name: /New timer/u }).first(), 'timers');
    }),
    window('window message', async () => {
      const panel = await openToolPanel(win, 'messages');
      return openEditor(app, panel.getByRole('button', { name: /New message/u }).first(), 'messages');
    }),
    window('window studio', async () => {
      await openSection(win, 'lower-thirds');
      await press('lower-third-studio')();
      const studio = await windowShowing(app, (p) => p.url().includes('lower-thirds.html'), 'the studio');
      await studio.getByTestId('lt-studio').waitFor({ timeout: 30_000 });
      return studio;
    }),
    window('window editor', async () => {
      const id = await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        const made = await d.library.newFromWords(
          'Placeholder changes',
          'Placeholder words\n\nPlaceholder more',
        );
        if (!made.ok) throw new Error(made.message);
        await d.slideEditor.open(made.id, null);
        return made.id;
      });
      expect(id).not.toBe('');
      return (await slideEditorWindow(app)).ed;
    }),
    window('window components', async () => {
      await chooseMenuItem(app, 'component-gallery');
      const gallery = await windowShowing(app, (p) => p.url().includes('gallery.html'), 'the gallery');
      await gallery.getByText('Size sm').waitFor();
      return gallery;
    }),
    {
      name: 'Simple',
      async go() {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await win.getByTestId('simple-mode').waitFor();
        return here('#root');
      },
      async back() {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
        await win.getByTestId('simple-mode-switch').waitFor();
      },
    },
    {
      name: 'Simple, covered',
      async go() {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await win.getByTestId('simple-mode').waitFor();
        await win
          .getByRole('button', { name: /^Black-out/u })
          .first()
          .click();
        return here('#root');
      },
      async back() {
        await win
          .getByRole('button', { name: /^Black-out/u })
          .first()
          .click();
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
        await win.getByTestId('simple-mode-switch').waitFor();
      },
    },
  ];
}
