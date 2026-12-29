import { test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { installWatch, kindsOnScreen, turnedBack, watch, type Kind, type Seen } from '../hard/smooth-watch';
import {
  chooseMenuItem,
  launchApp,
  letTimePass,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  setUpScreen,
  slideEditorWindow,
  slidesOf,
  windowShowing,
  type LiveSection,
  type PageGlobals,
} from '../helpers/helpers';
import { withOpenings } from '../pictures/opening-folder';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow, WELCOME } from '../helpers/shows/placeholder-show';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * alpha.31, the owner's "smooth in everything, in arrows, buttons, toggle, clicks": every kind of thing one can press
 * in the real app, under a real pointer, and what it draws frame by frame (smooth-watch.ts). One group a run, so
 * the heavy lane is held for about a minute; a run that reaches its time says what is LEFT, and the next goes on there.
 *   A31_SMOOTH=sweep   every kind of control of a group: pointed at, pressed, let go
 *   A31_SMOOTH=moves   what a press of a group opens, turns or moves, and how many frames came late
 *   A31_GROUP=header   the groups, with commas (sweep: header lists live tools library dialogs simple pip editor; moves: see MOVES)
 *   A31_TIMES=3        how many times each is done
 *   A31_SECONDS=45     how long it measures after the app is there
 *   A31_OUT=base       the name of what it writes, in A31_KEEP (Playwright empties test-results at each start)
 * Held to the slow cores with /usr/sbin/taskpolicy -b in front, as an old Intel Mac.
 */
const part = process.env['A31_SMOOTH'] ?? 'sweep';
const groups = (process.env['A31_GROUP'] ?? 'header').split(',');
const times = Number(process.env['A31_TIMES'] ?? 1);
const seconds = Number(process.env['A31_SECONDS'] ?? 45);
const out = process.env['A31_KEEP'] ?? join('test-results', 'a31-smooth');
const name = process.env['A31_OUT'] ?? 'now';

const kept = <T>(file: string, none: T): T =>
  existsSync(join(out, file)) ? (JSON.parse(readFileSync(join(out, file), 'utf8')) as T) : none;
const keep = (file: string, what: unknown) => {
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, file), JSON.stringify(what, null, 1));
};

async function start(): Promise<{ app: ElectronApplication; win: Page }> {
  const { app } = await launchApp(
    {
      DRASHTI_WINDOWED_OUTPUTS: '1',
      DRASHTI_TEST_NO_TEST_SLIDES: '1',
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
      DRASHTI_TEST_MOTION_AT_START: 'lively',
    },
    withOpenings(),
  );
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
  await setUpScreen(win, 'Main Hall', 0);
  await setUpPlaceholderShow(win, { video: true });
  // Another playlist to choose, and a folder to fold.
  await win.evaluate(async () => {
    const { playlists } = (globalThis as PageGlobals).drashti;
    const folder = await playlists.create('Placeholder folder', null, true);
    if (folder.ok) await playlists.create('Placeholder inside', folder.ids[0] ?? null, false);
    await playlists.create('Placeholder other', null, false);
  });
  await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), 's58');
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await slidesOf(win, KIRTAN).nth(1).click();
  return { app, win };
}

interface Row {
  surface: string;
  kind: Kind;
  hover: Seen;
  press: Seen;
  release: Seen;
}

const TOOLS: LiveSection[] = [
  'audio',
  'stage',
  'messages',
  'chat',
  'timers',
  'lower-thirds',
  'video-inputs',
  'qr-code',
  'midi',
  'osc',
];
const MENU_DIALOGS = [
  'appearance-window',
  'keyboard-shortcuts',
  'set-up-screens',
  'manual',
  'guides',
  'opening',
  'drop-folder',
  'scheduled-backups',
  'events-out',
  'import-from-link',
  'report-problem',
  'about',
];

test('every kind of control answers the pointer', async () => {
  test.skip(part !== 'sweep', 'A31_SMOOTH=sweep');
  test.setTimeout(300_000);
  const file = `sweep-${name}.json`;
  const rows = kept<Row[]>(file, []);
  // The kinds seen and the surfaces finished by the runs before this one.
  const past = kept<{ keys: string[]; done: string[] }>(`seen-${name}.json`, { keys: [], done: [] });
  const { app, win } = await start();
  const end = Date.now() + seconds * 1000;
  let left = 0;
  const save = () => {
    keep(file, rows);
    keep(`seen-${name}.json`, past);
  };
  const sweep = async (page: Page, surface: string, within?: string) => {
    await installWatch(page);
    await page.mouse.move(2, 2);
    await letTimePass(page, 500, `${surface} has settled`);
    const found = await kindsOnScreen(page, past.keys, within);
    let measured = 0;
    for (const { key, kind } of found) {
      if (Date.now() > end) break;
      const there = await page.evaluate((mark) => {
        const el = document.querySelector<HTMLElement>(`[data-smooth="${mark}"]`);
        const box = el?.getBoundingClientRect();
        return box && box.width > 0 ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null;
      }, kind.mark);
      past.keys.push(key);
      measured += 1;
      if (!there) continue;
      for (let time = 0; time < times; time += 1) {
        await page.mouse.move(2, 2);
        await letTimePass(page, 220, 'the last hover has gone');
        const hover = await watch(
          page,
          kind.mark,
          'pointermove',
          () => page.mouse.move(there.x, there.y),
          320,
        );
        const press = await watch(page, kind.mark, 'pointerdown', () => page.mouse.down(), 200);
        // Let go off it, so nothing it does is done; what drags would drag, so it is let go where it is.
        if (!kind.drag) await page.mouse.move(2, 2);
        const release = await watch(page, kind.mark, 'pointerup', () => page.mouse.up(), 320);
        rows.push({ surface, kind, hover, press, release });
      }
    }
    if (measured === found.length) past.done.push(surface);
    else left += found.length - measured;
    save();
    console.log(`SWEPT ${surface}: ${String(measured)} of ${String(found.length)} new kinds`);
  };
  const tried = async (surface: string, open: () => Promise<void>, close?: () => Promise<void>) => {
    if (past.done.includes(surface)) return;
    if (Date.now() > end) {
      left += 1;
      return;
    }
    try {
      await open();
      await sweep(win, surface);
      await close?.();
    } catch (error) {
      console.log(`NOT SWEPT ${surface}: ${String(error).slice(0, 300)}`);
    }
  };
  const escape = async () => {
    await win.keyboard.press('Escape');
    await letTimePass(win, 400, 'it has gone');
  };
  try {
    if (groups.includes('header')) await sweep(win, 'Header', '[data-zone="top"], [data-zone="bar"]');
    if (groups.includes('lists')) {
      await sweep(win, 'Lists', '[data-zone="left"], [data-zone="middle"]');
      await tried(
        'Row menu',
        () => win.getByTestId('playlist-item').first().click({ button: 'right' }),
        escape,
      );
    }
    if (groups.includes('live')) await sweep(win, 'Live column', '[data-zone="right"], [data-zone="side"]');
    if (groups.includes('tools'))
      for (const tool of TOOLS) await tried(`Tool: ${tool}`, () => openSection(win, tool));
    if (groups.includes('library')) {
      await tried('Library', async () => {
        await openLibrary(win);
      });
      await tried(
        'Library: Import menu',
        async () => {
          await (await openLibrary(win)).getByRole('button', { name: 'Import…', exact: true }).click();
        },
        escape,
      );
      await tried('Library: Media', async () => {
        await (await openLibrary(win)).getByRole('tab', { name: 'Media', exact: true }).click();
      });
    }
    if (groups.includes('dialogs')) {
      for (const [surface, id] of [
        ['Stream', 'open-stream'],
        ['Phones and network', 'open-network'],
        ['Picture in Picture', 'open-pip'],
        ['Lower thirds window', 'bar-lower-thirds'],
      ] as const)
        await tried(surface, () => win.getByTestId(id).click(), escape);
      for (const id of MENU_DIALOGS) await tried(`Dialog: ${id}`, () => chooseMenuItem(app, id), escape);
    }
    if (groups.includes('simple'))
      await tried('Simple Mode', async () => {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await letTimePass(win, 800, 'Simple Mode is there');
      });
    if (groups.includes('pip')) {
      await win.getByTestId('open-pip').click();
      const pip = await windowShowing(app, (p) => p.url().includes('/pip.html'), 'Picture in Picture');
      await letTimePass(pip, 1200, 'it is there');
      await sweep(pip, 'Picture in Picture window');
    }
    if (groups.includes('editor')) await sweep(await openEditor(app, win), 'Slide editor');
  } finally {
    save();
    console.log(`LEFT ${String(left)}`);
    await app.close();
  }
});

async function openEditor(app: ElectronApplication, win: Page): Promise<Page> {
  const library = await openLibrary(win);
  await library.getByTestId('presentation-row').filter({ hasText: WELCOME }).click();
  await win.getByTestId('edit-slides').click();
  const { ed } = await slideEditorWindow(app);
  await letTimePass(ed, 1200, 'the editor is there');
  return ed;
}

interface Move {
  what: string;
  seen?: Seen;
  /** Pressed again part-way: the longest step its paint made from one frame to the next, of the whole way it goes. */
  back?: { step: number; way: number };
}

test('what a press opens, turns or moves', async () => {
  test.skip(part !== 'moves', 'A31_SMOOTH=moves');
  test.setTimeout(300_000);
  const file = `moves-${name}.json`;
  const rows = kept<Move[]>(file, []);
  const { app, win } = await start();
  let page = win;
  const say = (row: Move) => {
    rows.push(row);
    const { seen, back } = row;
    console.log(
      `MOVE ${row.what} | ${seen ? `first ${String(seen.first)} last ${String(seen.last)} | worst ${String(seen.worstFrame)} late ${String(seen.late)}/${String(seen.frames)} | ${seen.moves.join(' ; ').slice(0, 420)}` : `pressed again part-way: longest step ${String(back?.step)} of ${String(back?.way)}`}`,
    );
  };
  const pointAt = async (on: Locator) => {
    const box = await on.first().boundingBox({ timeout: 4000 });
    if (!box) throw new Error('not on screen');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await letTimePass(page, 380, 'its hover has settled');
  };
  const press = async () => {
    await page.mouse.down();
    await page.mouse.up();
  };
  /** The Pro and Simple switch takes a double press. */
  const twicePressed = async () => {
    await press();
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.up({ clickCount: 2 });
  };
  /** One press, watched over the whole page. */
  const act = async (what: string, on: Locator, ms = 480, how = press) => {
    try {
      await installWatch(page);
      await pointAt(on);
      say({ what, seen: await watch(page, null, 'click', how, ms) });
    } catch (error) {
      console.log(`NOT MEASURED ${what}: ${String(error).slice(0, 200)}`);
    }
  };
  /** Pressed, and again while it is still going: its paint should turn round where it is, never jump. */
  const twice = async (what: string, on: Locator, paint: string) => {
    try {
      await installWatch(page);
      await pointAt(on);
      say({ what, back: await turnedBack(page, paint, press) });
    } catch (error) {
      console.log(`NOT MEASURED ${what}, turned back: ${String(error).slice(0, 200)}`);
    }
  };
  const escape = async () => {
    await page.keyboard.press('Escape');
    await letTimePass(page, 380, 'it has gone');
  };
  const id = (test: string) => page.getByTestId(test);
  /** The groups: each leaves the window as it found it, so it can be done again. */
  const MOVES: Record<string, () => Promise<void>> = {
    show: async () => {
      await act('Next', id('show-next'));
      await act('Back', id('show-back'));
    },
    lists: async () => {
      const node = (words: string) => id('playlist-node').filter({ hasText: words });
      await act('A playlist chosen', node('Placeholder other'));
      await act('Another playlist chosen', node(PLAYLIST));
      await act('A folder shut or opened', node('Placeholder folder'));
      await act('A folder shut or opened', node('Placeholder folder'));
      await act('An item folded', id('fold-mark').nth(1));
      await act('An item unfolded', id('fold-mark').nth(1));
      await act('Search opened', page.getByRole('button', { name: 'Find in playlist', exact: true }));
      await escape();
      await act('Wallpaper picker opened', id('wallpaper-choose'));
      await act('Wallpaper picker closed', id('wallpaper-choose'));
    },
    tools: async () => {
      for (const tool of ['timers', 'messages', 'lower-thirds', 'audio'])
        await act(`Tool opened: ${tool}`, id(`tool-rail-${tool}`));
      await act('Section folded by its heading', id('group-audio-toggle'));
      await act('Section unfolded by its heading', id('group-audio-toggle'));
      await act('Tool shut', id('tool-rail-audio'));
    },
    library: async () => {
      await act('Library sheet opened', id('library-button'));
      const sheet = id('library-sheet');
      await act('Library tab: Media', sheet.getByRole('tab', { name: 'Media', exact: true }));
      await act('Library tab: Presentations', sheet.getByRole('tab', { name: 'Presentations', exact: true }));
      await act('A presentation chosen', sheet.getByTestId('presentation-row').first());
      await act('Menu opened: Import', sheet.getByRole('button', { name: 'Import…', exact: true }));
      await escape();
      await act('Library sheet closed', id('library-close'));
    },
    dialogs: async () => {
      await act('Dialog opened: Stream', id('open-stream'));
      await escape();
      await act('Dialog opened: Phones', id('open-network'));
      await act('Dialog closed', page.getByRole('dialog').getByRole('button', { name: /^Close/u }));
      await escape();
    },
    toggles: async () => {
      await chooseMenuItem(app, 'keyboard-shortcuts');
      await letTimePass(page, 500, 'the keys are there');
      await act('Toggle on', id('keys-single'));
      await act('Toggle off', id('keys-single'));
      await twice('Toggle', id('keys-single'), '[data-testid="keys-single"] [data-toggle-track] > span');
      await escape();
    },
    modes: async () => {
      const other = () => page.locator('[data-console-mode-action]');
      await act('Pro to Simple', other(), 700, twicePressed);
      await letTimePass(page, 600, 'Simple Mode is there');
      await act('Simple to Pro', other(), 700, twicePressed);
      await letTimePass(page, 600, 'Pro Mode is there');
    },
    small: async () => {
      // A name after the pointer rests: from the pointer's arrival, its own wait in it.
      await installWatch(page);
      await page.mouse.move(2, 2);
      await letTimePass(page, 900, 'no name is up');
      const box = await id('playlist-view').boundingBox();
      if (box) {
        const over = () => page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        say({ what: 'Tooltip', seen: await watch(page, null, 'pointermove', over, 1100) });
      }
      const row = id('playlist-item').first();
      await pointAt(row);
      const menu = () => row.click({ button: 'right' });
      say({ what: 'Row menu opened', seen: await watch(page, null, 'contextmenu', menu, 480) });
      await escape();
      // An item dragged to under the next one, then taken out: its notice comes, and goes as Undo is pressed.
      const items = id('playlist-item');
      const [from, to] = [await items.nth(-2).boundingBox(), await items.last().boundingBox()];
      if (from && to) {
        await page.mouse.move(from.x + 90, from.y + from.height / 2);
        await letTimePass(page, 380, 'its hover has settled');
        const drag = async () => {
          await page.mouse.down();
          await page.mouse.move(from.x + 90, from.y + from.height, { steps: 4 });
          await page.mouse.move(to.x + 90, to.y + to.height - 3, { steps: 4 });
          await page.mouse.up();
        };
        say({ what: 'An item dragged', seen: await watch(page, null, 'dragstart', drag, 480) });
      }
      await pointAt(items.last());
      await act('Notice after taking an item out', page.getByRole('button', { name: /^Remove “/u }).last());
      await act('Notice pressed away', id('undo-removal').getByRole('button').first());
      // The line between two columns, dragged 60 px and back.
      const line = await page.getByRole('separator').first().boundingBox();
      if (line) {
        const [x, y] = [line.x + line.width / 2, line.y + line.height / 2];
        await page.mouse.move(x, y);
        await letTimePass(page, 380, 'its hover has settled');
        const drag = async () => {
          await page.mouse.down();
          for (const by of [15, 30, 45, 60, 45, 30, 15, 0]) await page.mouse.move(x + by, y);
          await page.mouse.up();
        };
        say({ what: 'Column line dragged', seen: await watch(page, null, 'pointerdown', drag, 480) });
      }
    },
    level: async () => {
      // A slider's knob is the system's own part, which no script can read: its pictures say what it does.
      await openSection(win, 'audio');
      await letTimePass(page, 600, 'Audio is there');
      const box = await id('sound-level-audio-slider').boundingBox();
      if (!box) throw new Error('no level');
      const shot = (when: string) =>
        page.screenshot({
          path: join(out, `level-${name}-${when}.png`),
          clip: { ...box, x: box.x - 4, width: box.width + 8 },
        });
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await letTimePass(page, 300, 'the press has settled');
      await shot('pressed');
      await page.mouse.up();
      await letTimePass(page, 400, 'it is let go');
      await shot('let-go');
    },
    pip: async () => {
      await win.getByTestId('open-pip').click();
      page = await windowShowing(app, (p) => p.url().includes('/pip.html'), 'Picture in Picture');
      await letTimePass(page, 1200, 'it is there');
      await act('PiP kind chosen', page.getByRole('radio', { name: 'Picture or video', exact: true }));
      await act('PiP corner chosen', page.getByRole('radio', { name: 'Top left', exact: true }));
      await act('PiP size chosen', page.getByRole('radio', { name: 'Large', exact: true }));
      await act('PiP More opened', id('pip-window-more'));
      await act('PiP border', page.getByRole('checkbox').first());
      await act('PiP More shut', id('pip-window-more'));
    },
    editor: async () => {
      for (const tab of await page.getByRole('tab').all())
        await act(`Editor tab: ${(await tab.textContent()) ?? ''}`, tab);
      await act('Editor switch', page.getByRole('switch').first());
      await act('Editor menu', page.locator('[aria-haspopup="menu"]').first());
      await escape();
    },
  };
  try {
    const moves = groups.map((group) => {
      const go = MOVES[group];
      if (!go) throw new Error(`No group ${group}: ${Object.keys(MOVES).join(' ')}`);
      return go;
    });
    if (groups.includes('editor')) page = await openEditor(app, win);
    const end = Date.now() + seconds * 1000;
    let round = 0;
    while (round < times && Date.now() < end) {
      for (const go of moves) await go();
      round += 1;
    }
    console.log(`ROUNDS ${String(round)} of ${String(times)}`);
  } finally {
    keep(file, rows);
    await app.close();
  }
});
