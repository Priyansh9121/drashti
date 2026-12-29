import {
  expect,
  test,
  type CDPSession,
  type ElectronApplication,
  type Locator,
  type Page,
} from '@playwright/test';
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  constants,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../src/shared/lower-thirds/lower-thirds';
import { placeholderComputer } from '../../access-core';
import {
  closeLibrary,
  editorGroup,
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
  showExtras,
  slideEditorWindow,
  windowShowing,
} from '../helpers/helpers';
import { withOpenings } from '../pictures/opening-folder';
import { oldComputer } from '../helpers/old-computer';
import { generatedPdf } from '../pdf/pdf-tools-fixtures';
import { dispatch } from '../helpers/seeing/time-bar-helpers';
import { LIST, writeFlows } from '../sabha-flow/sabha-flow-fixtures';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { openMore } from '../helpers/menu-more';

/*
 * alpha.31, the owner: "basically all other windows should be fast and efficient as well." Every window, dialog, sheet,
 * panel and gallery that is not the slide editor, the PDFs, Combine or LIVE's rail, opened as a person opens it in a
 * library as big as a mandir's (3,000 presentations, 500 pictures, 200 videos, 100 playlists), three times in a start:
 * cold, then warm; scrolled, its commonest action done, and closed. For each:
 *   shell    the press to the painted frame that first shows it (ms)
 *   full     the press to the painted frame from which it is whole: what it is for is there, every picture in view is
 *            drawn, and nothing in view is still loading
 *   task     the page's longest task from the press on (0: none over 50 ms); gap: the longest time between two frames
 *   layouts, styles   how often the page laid itself out and restyled, as Chromium counts it
 *   els      the elements in it; asks: the reads Main answered for it
 *   scroll, scrollGap  the longest task and gap while its list is scrolled; left: ms until all in view is whole after
 *   act, actTask       its commonest action: the press to the next painted frame, and the longest task
 *   close    the press to the frame without it
 *   kept     what the third opening left behind that the second did not: nodes, listeners, KB (after a collection)
 * Judged only with A31_WIN_JUDGE=1. Opt-in, through the heavy lane, with tests/settings/strict.playwright.config.ts:
 *   A31_WIN_BUILDS="a30=/dir,now=/dir"  the builds, one after the other for each part
 *   A31_WIN_ONLY=library|calendar       the windows, by name (all)
 *   A31_WIN_TURNS=cold  A31_WIN_AGAIN=…  the first opening alone; these a second time too
 *   A31_WIN_PART=1/3                    a third of them
 *   A31_WIN_DATA=/dir                   the library, made there once from A31_WIN_FROM (a31-worklag's of 3,000)
 *   A31_WIN_OUT=/file.jsonl             a line for each opening
 *   A31_WIN_SHOTS=/dir                  a picture of each when it is whole
 *   A31_WIN_KINDS=1                     the kinds of drawing the graphics chip made new in each visit (each can hold every
 *                                       window a quarter of a second, the hall's too, the first time on a computer)
 *   A31_WIN_TRACE=/dir                  Chromium's own trace of each visit, and a CPU profile (slower)
 *   A31_WIN_MINUTES=2                   no window is begun later than that after a build's own start
 *   A31_WIN_TURN=9                      the whole turn's minutes: no build is started, no window begun, past its end
 *   A31_PC=cdp4,nochip,auto             on an old computer (old-computer.ts), slowed once the opening is over
 */

const builds = (process.env['A31_WIN_BUILDS'] ?? 'this=.').split(',').map((pair) => {
  const [name = '', dir = '.'] = pair.split('=');
  return { name, dir };
});
const only = new RegExp(process.env['A31_WIN_ONLY'] ?? '.', 'u');
const [part = 1, partsOf = 1] = (process.env['A31_WIN_PART'] ?? '1/1').split('/').map(Number);
const turns = (process.env['A31_WIN_TURNS'] ?? 'cold,warm,again').split(',');
/** With A31_WIN_TURNS=cold: those opened a second time too. */
const again = new RegExp(process.env['A31_WIN_AGAIN'] ?? '^$', 'u');
const rounds = Number(process.env['A31_WIN_ROUNDS'] ?? '1');
const out = process.env['A31_WIN_OUT'] ?? join(process.cwd(), 'test-results', 'a31-winspeed.jsonl');
const kept = process.env['A31_WIN_DATA'] ?? join(tmpdir(), 'drashti-a31-winspeed');
const shots = process.env['A31_WIN_SHOTS'];
const traces = process.env['A31_WIN_TRACE'];
const kinds = process.env['A31_WIN_KINDS'] === '1';
const judged = process.env['A31_WIN_JUDGE'] === '1';
const pc = oldComputer();

const SCREENS = {
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_EXTRA_DISPLAYS: '1',
  DRASHTI_TEST_NO_TEST_SLIDES: '1',
  DRASHTI_TEST_FAKE_DEVICES: '1',
};
const SHORT = 'Placeholder short playlist';
const n3 = (n: number) => String(n).padStart(3, '0');

// ---- the library ------------------------------------------------------------------------------------------------

const EXAMPLES = join(__dirname, '..', '..', '..', 'docs', 'examples');

/** A copy of the library, let in anew by its own run's stand-in list. */
function copyLibrary(from: string, to: string): void {
  cpSync(from, to, { recursive: true, mode: constants.COPYFILE_FICLONE });
  rmSync(join(to, 'access.json'), { force: true });
}

/** a31-worklag's library of 3,000 presentations and 440 pictures, filled up to a mandir's: made once, kept. */
async function prepare(): Promise<void> {
  if (existsSync(join(kept, 'ready'))) return;
  const from = process.env['A31_WIN_FROM'];
  if (from === undefined)
    throw new Error('A31_WIN_FROM: the library a31-worklag made with 3,000 presentations');
  rmSync(kept, { recursive: true, force: true });
  mkdirSync(kept, { recursive: true });
  const library = join(kept, 'library');
  copyLibrary(join(from, 'library'), library);
  // By the oldest build measured, as a library goes up with a build and never down again.
  process.env['DRASHTI_E2E_APP_DIR'] = process.env['A31_WIN_MAKER'] ?? builds[0]?.dir ?? '.';
  const { app } = await launchApp(SCREENS, library, { as: 'owner' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-a31-win-'));
    const ffmpeg = testFfmpeg() ?? '';
    const make = (args: string[], file: string) => {
      const made = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args, file]);
      if (made.status !== 0) throw new Error(made.stderr.toString());
      return file;
    };
    const color = (i: number) => `0x${((i * 2_654_435) % 0xffffff).toString(16).padStart(6, '0')}`;
    const pictures = Array.from({ length: 60 }, (_, i) =>
      make(
        [
          '-f',
          'lavfi',
          '-i',
          `gradients=s=1920x1080:c0=${color(i + 1)}:c1=${color(i + 90)}`,
          '-frames:v',
          '1',
        ],
        join(dir, `Placeholder darshan ${n3(i + 1)}.jpg`),
      ),
    );
    const videos = Array.from({ length: 180 }, (_, i) =>
      make(
        [
          '-f',
          'lavfi',
          '-i',
          `testsrc2=s=640x360:r=25:d=2,hue=h=${String(i * 2)}`,
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-pix_fmt',
          'yuv420p',
        ],
        join(dir, `Placeholder katha video ${n3(i + 1)}.mp4`),
      ),
    );
    const pdf = join(dir, 'Placeholder paper.pdf');
    writeFileSync(
      pdf,
      generatedPdf(
        Array.from({ length: 40 }, (_, i) => ({
          width: 640,
          height: 360,
          marker: `Placeholder page ${String(i + 1)}`,
          oldWords: `Placeholder words ${String(i + 1)}`,
        })),
      ),
    );
    const files = [...pictures, ...videos, pdf];
    for (let i = 0; i < files.length; i += 40) await importAndGetIds(win, files.slice(i, i + 40));
    const calendar = join(dir, 'placeholder-calendar.json');
    writeFileSync(
      calendar,
      JSON.stringify({
        format: 'drashti-calendar',
        version: 1,
        name: 'Placeholder calendar',
        days: Array.from({ length: 365 }, (_, i) => ({
          date: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10),
          samvat: 1001,
          month: { gu: 'નમૂના માસ', en: 'Placeholder month' },
          paksha: { gu: 'પહેલો પક્ષ', en: 'First half' },
          tithi: { gu: `નમૂના તિથિ ${String(i + 1)}`, en: `Placeholder tithi ${String(i + 1)}` },
          festivals: i % 9 === 0 ? [{ gu: 'નમૂના ઉત્સવ', en: 'Placeholder festival' }] : [],
        })),
      }),
    );
    const books = ['placeholder-granth.json', 'placeholder-vachan.json'].map((name) => {
      copyFileSync(join(EXAMPLES, name), join(dir, name));
      return join(dir, name);
    });
    const { list: flow } = await writeFlows({ list: LIST });
    const left = await win.evaluate(
      async ({ files, flow, look }) => {
        const d = (globalThis as PageGlobals).drashti;
        const left: string[] = [];
        const ok = async (what: string, asked: Promise<{ ok: boolean; message?: string } | null>) => {
          const said = await asked.catch((e: unknown) => ({ ok: false, message: String(e) }));
          if (said?.ok === false) left.push(`${what}: ${String(said.message)}`);
          return said;
        };
        await ok('files', d.library.importPaths(files));
        await d.flow.choose(flow);
        const media = await d.library.listMedia();
        const songs = await d.library.listPresentations();
        const of = (kind: string) => media.filter((m) => m.kind === kind).map((m) => m.id);
        const all = <T>(length: number, make: (i: number) => T) => Array.from({ length }, (_, i) => make(i));
        const lists = (await d.playlists.tree()).length;
        for (let i = lists; i < 100; i++) {
          const made = await d.playlists.create(`Placeholder evening sabha ${String(i + 1)}`, null, false);
          if (!made.ok) throw new Error(made.message);
          await ok(
            'rows',
            d.playlists.addItems(
              made.ids[0] ?? '',
              null,
              all(12, (k) => ({
                kind: 'presentation' as const,
                presentationId: songs[(i * 13 + k) % songs.length]?.id ?? '',
              })),
            ),
          );
        }
        for (let i = 0; i < 400; i++)
          await ok(
            'details',
            d.kirtans.setDetails(songs[i]?.id ?? '', {
              category: ['Dhun', 'Prabhatiya', 'Arti', 'Prarthana'][i % 4] ?? null,
              kavi: `Placeholder poet ${String(i % 23)}`,
              raag: `Placeholder raag ${String(i % 17)}`,
              occasions: [],
              audioMediaId: null,
            }),
          );
        await ok('wallpapers', d.wallpapers.add(of('image').slice(0, 100), null));
        for (let i = 0; i < 60; i++)
          await ok(
            'lower third',
            d.lowerThirds.save(null, {
              lines: [`Placeholder speaker ${String(i + 1)}`, 'Placeholder title', ''],
              look,
              where: 'hall',
              animation: 'fade-quick',
            }),
          );
        for (let i = 0; i < 30; i++)
          await ok(
            'message',
            d.messages.create({
              name: `Placeholder notice ${String(i + 1)}`,
              template: 'Placeholder notice words {number}',
              fields: {},
            }),
          );
        for (let i = 0; i < 30; i++)
          await ok(
            'timer',
            d.timers.create({
              name: `Placeholder timer ${String(i + 1)}`,
              kind: 'countdown',
              durationMs: 300_000 + i * 1000,
              targetTime: null,
              allowsOverrun: false,
            }),
          );
        for (let i = 0; i < 12; i++)
          await ok(
            'stage layout',
            d.stageLayouts.save(null, {
              name: `Placeholder stage ${String(i + 1)}`,
              background: '#102030',
              boxes: all(8, (k) => ({
                id: `words${String(k)}`,
                kind: 'text' as const,
                frame: { x: 48, y: 40 + k * 120, width: 1600, height: 110 },
                size: 56,
                color: '#ffffff',
                align: 'left' as const,
                label: '',
                text: `Placeholder words ${String(k + 1)}`,
              })),
            }),
          );
        const sounds = of('audio');
        for (let i = 0; i < 12; i++) {
          await ok('music', d.music.create(`Placeholder bhajans ${String(i + 1)}`));
          const id = (await d.music.view()).playlists.at(-1)?.id ?? '';
          await ok('tracks', d.music.addTracks(id, sounds.slice(0, 40), null));
        }
        for (let i = 0; i < 80; i++)
          await ok('chat', d.chat.send(`Placeholder words to the team ${String(i + 1)}`));
        return [...new Set(left)];
      },
      { files: [calendar, ...books], flow, look: DEFAULT_LOWER_THIRD_LOOK },
    );
    if (left.length > 0) console.log(`Left out of the library:\n${left.join('\n')}`);
    await letTimePass(win, 45_000, 'the import’s after-work is done');
  } finally {
    await app.close();
  }
  writeFileSync(join(kept, 'ready'), '');
}

// ---- what is watched, in every page ------------------------------------------------------------------------------

interface Wanted {
  /** What appears, and what in it must be there for it to be whole. */
  root: string;
  ready: string;
  /** Shown by its going. */
  gone: boolean;
}
interface Seen {
  pressed: number;
  shell: number;
  full: number;
  /** The first frame after the press. */
  answer: number;
  task: number;
  gap: number;
  els: number;
  waiting: string[];
}
interface Meter {
  begin: (wanted: Wanted | null) => void;
  /** Asked for from the menu: when, by the computer's clock. */
  pressedAt: (at: number) => void;
  end: () => Seen;
}
type Metered = typeof globalThis & { a31Win?: Meter };

/** Set in each page, before its own code where the page is new: a frame-by-frame look at what is drawn. */
const meter = (windows: Record<string, Wanted>) => {
  const g = globalThis as Metered;
  if (g.a31Win || typeof requestAnimationFrame !== 'function' || window !== window.top) return;
  const clock = () => performance.timeOrigin + performance.now();
  let on = false;
  let wanted: Wanted | null = null;
  let last = 0;
  let seen: Seen;
  let whole = false;
  const fresh = (pressed: number): Seen => ({
    pressed,
    shell: NaN,
    full: NaN,
    answer: NaN,
    task: 0,
    gap: 0,
    els: 0,
    waiting: [],
  });
  seen = fresh(NaN);
  /** What in `root`, in view, is not there yet. */
  const waitingIn = (root: Element): string[] => {
    const waiting: string[] = [];
    const tall = innerHeight;
    const wide = innerWidth;
    const boxes = new Map<Element, boolean>();
    // In the window and not cut off by a list it scrolls in.
    const inView = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.right <= 0 || r.top >= tall || r.left >= wide)
        return false;
      for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
        let clips = boxes.get(up);
        if (clips === undefined) {
          clips = up.scrollHeight > up.clientHeight + 1 && getComputedStyle(up).overflowY !== 'visible';
          boxes.set(up, clips);
        }
        if (!clips) continue;
        const box = up.getBoundingClientRect();
        if (r.bottom <= box.top || r.top >= box.bottom) return false;
      }
      return true;
    };
    for (const img of root.querySelectorAll('img'))
      if ((!img.complete || img.naturalWidth === 0) && inView(img)) waiting.push('picture');
    for (const el of root.querySelectorAll<HTMLElement>(
      '[data-operator-skeleton], [aria-busy="true"], [data-picture-wanted], [data-sample]:empty',
    )) {
      if (el.dataset['phase'] === 'leaving' || el.dataset['phase'] === 'gone') continue;
      if (inView(el) && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
        waiting.push(el.dataset['testid'] ?? el.dataset['shape31'] ?? el.tagName.toLowerCase());
    }
    return waiting;
  };
  const look = (at: number) => {
    if (!wanted) return;
    const root = [...document.querySelectorAll(wanted.root)].find((el) => el.getClientRects().length > 0);
    if (wanted.gone) {
      if (!root && Number.isNaN(seen.full)) seen.shell = seen.full = at;
      return;
    }
    if (!root) {
      whole = false;
      return;
    }
    if (Number.isNaN(seen.shell)) seen.shell = at;
    const ready = wanted.ready === '' ? root : root.querySelector(wanted.ready);
    seen.waiting = ready && ready.getClientRects().length > 0 ? waitingIn(root) : ['not ready'];
    const now = seen.waiting.length === 0;
    // The last time it became whole: a picture that goes again counts anew.
    if (now && !whole) seen.full = at;
    whole = now;
  };
  const frame = () => {
    if (!on) return;
    const at = clock();
    if (last > 0 && !Number.isNaN(seen.pressed))
      seen.gap = Math.max(seen.gap, at - Math.max(last, seen.pressed));
    last = at;
    // Looked at once this frame is painted, its layout done, so the looking costs the page next to nothing.
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      if (!on || Number.isNaN(seen.pressed)) return;
      const painted = clock();
      if (painted < seen.pressed) return;
      if (Number.isNaN(seen.answer)) seen.answer = painted;
      look(painted);
    };
    port2.postMessage(null);
    requestAnimationFrame(frame);
  };
  for (const type of ['pointerdown', 'keydown', 'wheel'])
    window.addEventListener(
      type,
      (e) => {
        if (on && e.isTrusted && Number.isNaN(seen.pressed))
          seen.pressed = performance.timeOrigin + e.timeStamp;
      },
      { capture: true, passive: true },
    );
  new PerformanceObserver((list) => {
    if (!on) return;
    for (const e of list.getEntries()) {
      const end = performance.timeOrigin + e.startTime + e.duration;
      if (Number.isNaN(seen.pressed) || end > seen.pressed) seen.task = Math.max(seen.task, e.duration);
    }
  }).observe({ type: 'longtask', buffered: true });
  g.a31Win = {
    begin: (next) => {
      wanted = next;
      seen = fresh(NaN);
      whole = false;
      last = 0;
      if (!on) {
        on = true;
        requestAnimationFrame(frame);
      }
    },
    pressedAt: (at) => {
      if (Number.isNaN(seen.pressed)) seen.pressed = at;
    },
    end: () => {
      on = false;
      const root = wanted && !wanted.gone ? document.querySelector(wanted.root) : null;
      seen.els = root ? root.querySelectorAll('*').length + 1 : 0;
      return seen;
    },
  };
  // A window that opens now was asked for before its page was there: the opener's press is given afterwards.
  const own = Object.entries(windows).find(([page]) => location.pathname.endsWith(`/${page}`));
  if (own) {
    g.a31Win.begin(own[1]);
    g.a31Win.pressedAt(performance.timeOrigin);
  }
};

// ---- the windows -------------------------------------------------------------------------------------------------

interface Place {
  name: string;
  /** Opened by this one press; what goes before it (its panel opened, its row in view) is not measured. */
  before?: () => Promise<unknown>;
  open: () => Promise<unknown>;
  root: string;
  ready?: string;
  /** A window of its own: its page's name in its address. */
  page?: string;
  /** Opened in another window than the operator's, which `before` opened. */
  where?: () => Promise<Page>;
  /** Its list. */
  list?: string;
  /** Its commonest action. */
  act?: (page: Page) => Promise<unknown>;
  close?: (page: Page) => Promise<unknown>;
  after?: () => Promise<unknown>;
}

function placesOf(app: ElectronApplication, win: Page): Place[] {
  const id = (testid: string) => `[data-testid="${testid}"]`;
  const press = (testid: string) => () => win.getByTestId(testid).first().click();
  const menu = (item: string) => () => byMenu(app, item);
  const type = (what: Locator, words: string) => async () => {
    await what.click();
    await what.pressSequentially(words, { delay: 60 });
  };
  const nothing = () => Promise.resolve();
  /** The slide editor asked for, for the first presentation of this name. */
  const edits = (name: RegExp) => async () => {
    chosenAt = await win.evaluate(async (name) => {
      const d = (globalThis as PageGlobals).drashti;
      const it = (await d.library.listPresentations()).find((p) => name.test(p.name));
      const at = performance.timeOrigin + performance.now();
      const opened = await d.slideEditor.open(it?.id ?? '', null);
      if (!opened.ok) throw new Error(opened.message);
      return at;
    }, name);
  };
  const editorWhole = { root: id('slide-editor'), ready: id('editor-canvas') };
  const media = async (name: RegExp) => {
    await openLibrary(win);
    await press('library-tab-media')();
    const row = win.getByTestId('media-item').filter({ hasText: name }).first();
    await win.getByTestId('media-item').first().waitFor();
    // Only the rows near sight are drawn: down the list until it is one of them.
    const list = win.getByTestId('media-list');
    for (let top = 0; top < 60_000 && (await row.count()) === 0; top += 800)
      await list.evaluate((ul, top) => {
        ul.scrollTop = top;
      }, top);
    await row.scrollIntoViewIfNeeded();
    return row;
  };
  /** A right-click's menu open on a media row, so that the press measured is the menu's item. */
  const mediaMenu = (name: RegExp) => async () => {
    await (await media(name)).click({ button: 'right' });
    await win.getByRole('menu').waitFor();
  };
  const item = (name: string) => () => win.getByRole('menuitem', { name, exact: true }).click();
  const toSongs = async () => {
    await press('library-tab-presentations')();
    await closeLibrary(win);
  };
  const tool = (section: Parameters<typeof openSection>[1]) => () => openSection(win, section);
  const search = (placeholder: string) => (page: Page) =>
    type(page.getByRole('searchbox').first(), placeholder)();

  return [
    // The left column's.
    {
      name: 'home',
      open: press('drashti-home'),
      root: id('today'),
      close: () => win.getByTestId('playlist-node').filter({ hasText: SHORT }).click(),
    },
    {
      name: 'library',
      open: press('library-button'),
      root: id('library-sheet'),
      ready: id('presentation-row'),
      list: id('presentation-list'),
      act: async () => {
        await type(win.getByTestId('library-search'), 'kirtan 12')();
        await win.getByTestId('library-search').fill('');
      },
      close: press('library-close'),
    },
    {
      name: 'library: media',
      before: () => openLibrary(win),
      open: press('library-tab-media'),
      root: id('library-sheet'),
      ready: id('media-item'),
      list: id('media-list'),
      act: () => win.getByTestId('media-item').nth(1).click(),
      close: press('library-tab-presentations'),
      after: () => closeLibrary(win),
    },
    {
      name: 'library: books',
      before: () => openLibrary(win),
      open: press('library-tab-shastra'),
      root: id('shastra-panel'),
      close: press('library-tab-presentations'),
      after: () => closeLibrary(win),
    },
    {
      name: 'books: their texts',
      before: async () => {
        await openLibrary(win);
        await press('library-tab-shastra')();
      },
      open: press('open-shastra-texts'),
      root: id('shastra-texts-dialog'),
      ready: id('shastra-text-row'),
      after: toSongs,
    },
    {
      name: 'new words',
      before: () => openLibrary(win),
      open: () => win.getByTestId('library-sheet').getByRole('button', { name: 'New…' }).click(),
      root: id('words-editor'),
      after: () => closeLibrary(win),
    },
    {
      name: 'import menu',
      before: () => openLibrary(win),
      open: () => win.getByTestId('library-sheet').getByRole('button', { name: 'Import' }).click(),
      root: '[role="menu"]',
      after: () => closeLibrary(win),
    },
    {
      name: 'kirtan bundle',
      before: () => openLibrary(win),
      open: press('kirtan-bundle-export'),
      root: id('kirtan-bundle-export-dialog'),
      after: () => closeLibrary(win),
    },
    {
      name: 'media information',
      before: async () => {
        await mediaMenu(/katha video/u)();
        await openMore(win);
      },
      open: item('Media information…'),
      root: id('media-info'),
      after: toSongs,
    },
    {
      name: 'edit video',
      before: mediaMenu(/katha video/u),
      open: item('Edit video…'),
      root: id('edit-video'),
      after: toSongs,
    },
    {
      name: 'combine videos',
      before: async () => {
        await (await media(/katha video 001/u)).click();
        const last = win.getByTestId('media-item').filter({ hasText: /katha video 006/u });
        await last.click({ modifiers: ['Shift'] });
        await last.click({ button: 'right' });
        await win.getByRole('menu').waitFor();
      },
      open: item('Combine videos…'),
      root: id('combine-videos'),
      ready: id('combine-videos-row'),
      after: toSongs,
    },
    {
      name: 'sound and picture',
      before: async () => {
        await mediaMenu(/katha video/u)();
        await openMore(win);
      },
      open: item('Sound and picture…'),
      root: id('sound-picture'),
      after: toSongs,
    },
    {
      name: 'picture editor',
      before: async () => {
        await (await media(/darshan 001/u)).click();
      },
      open: () =>
        win
          .getByTestId('media-row')
          .filter({ hasText: /darshan 001/u })
          .getByTestId('media-picture')
          .click(),
      root: id('picture-editor'),
      after: toSongs,
    },
    {
      name: 'start, end and markers',
      before: async () => {
        await (await media(/katha video 001/u)).click();
      },
      open: () =>
        win
          .getByTestId('media-row')
          .filter({ hasText: /video 001/u })
          .getByTestId('media-markers')
          .click(),
      root: id('markers-dialog'),
      after: toSongs,
    },
    {
      name: 'add a video',
      open: () => win.getByRole('button', { name: 'Add a video…' }).last().click(),
      root: id('add-video-dialog'),
      ready: '[data-media-id]',
      list: id('add-video-list'),
      act: () => type(win.getByTestId('add-video-search'), 'video 12')(),
    },
    {
      name: 'sabha flow',
      open: press('sabha-flow-button'),
      root: id('sabha-flow'),
      ready: id('flow-file'),
      close: press('sabha-flow-close'),
    },
    {
      name: 'wallpapers',
      open: press('wallpaper-choose'),
      root: id('wallpaper-picker'),
      ready: id('wallpaper-tile'),
      list: '[data-wallpaper-grid]',
    },
    {
      name: 'playlist templates',
      open: press('playlist-view-tab-templates'),
      root: id('playlists'),
      close: press('playlist-view-tab-playlists'),
      // The open playlist went as the templates came.
      after: () => win.getByTestId('playlist-node').filter({ hasText: SHORT }).click(),
    },
    {
      name: 'save as template',
      before: async () => {
        await win.getByRole('button', { name: 'Playlist actions' }).click();
      },
      open: () => win.getByRole('menuitem', { name: 'Save as template…' }).click(),
      root: id('save-template'),
    },
    {
      name: 'practice',
      before: async () => {
        await win.getByRole('button', { name: 'Playlist actions' }).click();
      },
      open: () => win.getByRole('menuitem', { name: 'Practise this playlist' }).click(),
      root: id('practice-banner'),
      close: () => win.getByRole('button', { name: 'Stop practising' }).click(),
    },
    // LIVE's tools with a list, and what they open.
    {
      name: 'tool sound',
      before: tool('qr-code'),
      open: tool('audio'),
      root: id('tool-slot-audio'),
      close: nothing,
    },
    {
      name: 'music: add sounds',
      before: async () => {
        await openSection(win, 'audio');
        const lists = win.getByTestId('music-playlist');
        if ((await win.getByTestId('music-add').count()) === 0) await lists.first().click();
      },
      open: press('music-add'),
      root: id('music-add-dialog'),
      ready: 'input[type="checkbox"], [role="checkbox"], [role="option"]',
    },
    {
      name: 'tool messages',
      before: tool('qr-code'),
      open: tool('messages'),
      root: id('tool-slot-messages'),
      close: nothing,
    },
    {
      name: 'tool chat',
      before: tool('qr-code'),
      open: tool('chat'),
      root: id('tool-slot-chat'),
      close: nothing,
    },
    {
      name: 'tool timers',
      before: tool('qr-code'),
      open: tool('timers'),
      root: id('tool-slot-timers'),
      ready: id('timer-row'),
      close: nothing,
    },
    {
      name: 'tool lower thirds',
      before: tool('qr-code'),
      open: tool('lower-thirds'),
      root: id('tool-slot-lower-thirds'),
      close: nothing,
    },
    {
      name: 'timer looks',
      before: async () => {
        await openSection(win, 'timers');
        await win.getByTestId('timer-row').first().scrollIntoViewIfNeeded();
      },
      open: () =>
        win
          .getByTestId('timer-row')
          .first()
          .getByRole('button', { name: 'How it looks for the audience…' })
          .click(),
      root: id('timer-look'),
    },
    {
      name: 'window timer',
      before: tool('timers'),
      open: () =>
        win
          .getByTestId('timers')
          .getByRole('button', { name: /New timer/u })
          .first()
          .click(),
      page: 'tools.html',
      // Both windows are one page.
      root: `${id('timer-form')}, ${id('message-form')}`,
    },
    {
      name: 'window message',
      before: tool('messages'),
      open: () =>
        win
          .getByTestId('messages')
          .getByRole('button', { name: /New message/u })
          .first()
          .click(),
      page: 'tools.html',
      // Both windows are one page.
      root: `${id('timer-form')}, ${id('message-form')}`,
    },
    // Lower thirds.
    {
      name: 'window studio',
      open: menu('tools-lower-thirds-studio'),
      page: 'lower-thirds.html',
      root: id('lt-studio'),
      act: async (page) => {
        await page.getByTestId('studio-templates').click();
        await page.getByRole('group', { name: 'Template collections' }).waitFor();
        await page.keyboard.press('Escape');
      },
    },
    // The File, View, Tools and Help menus'.
    { name: 'link', open: menu('import-from-link'), root: id('link-paste') },
    { name: 'backups', open: menu('scheduled-backups'), root: id('backups-dialog') },
    { name: 'drop folder', open: menu('drop-folder'), root: id('drop-dialog') },
    { name: 'events out', open: menu('events-out'), root: id('events-dialog') },
    { name: 'opening', open: menu('opening'), root: id('opening-dialog') },
    { name: 'simple features', open: menu('simple-features'), root: id('simple-features-dialog') },
    { name: 'set up screens', open: menu('set-up-screens'), root: id('setup-wizard') },
    {
      name: 'appearance',
      open: menu('appearance-window'),
      root: id('appearance-dialog'),
    },
    { name: 'manual', open: menu('manual'), root: id('manual'), act: search('screens') },
    {
      name: 'guides',
      open: menu('guides'),
      root: id('guides'),
      act: (page) => page.getByTestId('guides-tab-admin').click(),
    },
    { name: 'keys', open: menu('keyboard-shortcuts'), root: id('keys-sheet') },
    { name: 'report', open: menu('report-problem'), root: id('report-problem') },
    { name: 'about', open: menu('about'), root: id('about') },
    { name: 'updates', open: menu('check-for-updates'), root: id('updates-dialog') },
    { name: 'ready', open: menu('tools-ready'), root: id('ready-dialog') },
    { name: 'qr code', open: menu('tools-qr-code'), root: id('qr-dialog') },
    { name: 'video input', open: menu('tools-add-video-input'), root: id('video-input-dialog') },
    { name: 'midi', open: menu('tools-midi'), root: id('midi-dialog') },
    { name: 'osc', open: menu('tools-osc'), root: id('osc-dialog') },
    // The top bar's.
    { name: 'stream', open: press('open-stream'), root: id('stream-panel') },
    {
      name: 'stream settings',
      before: press('open-stream'),
      open: press('open-stream-settings'),
      root: id('stream-settings'),
      after: () => win.keyboard.press('Escape'),
    },
    { name: 'phones', open: press('open-network'), root: id('network-panel') },
    {
      name: 'calendar',
      open: press('today-calendar'),
      root: id('calendar-dialog'),
      ready: id('calendar-row'),
    },
    { name: 'dashboard', open: press('screens-summary'), root: id('screens-dashboard') },
    {
      name: 'screens',
      open: () => win.getByRole('button', { name: 'Screens', exact: true }).click(),
      root: '[role="dialog"]',
    },
    {
      name: 'stage layouts',
      before: async () => {
        await win.getByRole('button', { name: 'Screens', exact: true }).click();
        await win.getByTestId('edit-stage-layouts').first().scrollIntoViewIfNeeded();
      },
      open: press('edit-stage-layouts'),
      root: id('stage-layout-editor'),
      act: () =>
        win
          .getByTestId('stage-layout-editor')
          .getByRole('button', { name: 'Placeholder stage 7', exact: true })
          .click(),
      after: () => win.keyboard.press('Escape'),
    },
    {
      name: 'stage template',
      before: async () => {
        await win.getByRole('button', { name: 'Screens', exact: true }).click();
        await win.getByTestId('edit-stage-layouts').first().click();
        await win.getByTestId('stage-layout-from-template').waitFor();
      },
      open: press('stage-layout-from-template'),
      root: id('stage-template-dialog'),
      after: async () => {
        await win.keyboard.press('Escape');
        await expect(win.getByTestId('stage-layout-editor')).toHaveCount(0);
        await win.keyboard.press('Escape');
      },
    },
    {
      name: 'pip layouts',
      open: async () => {
        chosenAt = await win.evaluate(() => {
          const at = performance.timeOrigin + performance.now();
          void (globalThis as PageGlobals).drashti.pip.openLayoutEditor(null);
          return at;
        });
      },
      root: id('pip-layout-editor'),
    },
    {
      name: 'manual saved as PDF',
      before: async () => {
        await dispatch(win, { type: 'clearAll' });
        await app.evaluate(
          ({ dialog }, file) => {
            dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: file });
          },
          join(tmpdir(), 'drashti-winspeed-manual.pdf'),
        );
        await menu('manual')();
        await win.getByRole('button', { name: 'Save as PDF…' }).waitFor();
      },
      open: () => win.getByRole('button', { name: 'Save as PDF…' }).click(),
      root: id('manual'),
      ready: '[role="status"][title^="Saved"]',
      after: () => win.getByTestId('slide-thumb').first().click(),
    },
    // In the slide editor's window, and in the Lower Thirds Studio's.
    { name: 'window slides', open: edits(/^Placeholder/u), page: 'slide-editor.html', ...editorWhole },
    {
      name: 'window slides of a PDF',
      open: edits(/^Placeholder paper/u),
      page: 'slide-editor.html',
      ...editorWhole,
    },
    {
      name: 'media picker',
      before: async () => {
        await edits(/^Placeholder/u)();
        await editorGroup((await slideEditorWindow(app)).ed, 'Insert');
      },
      where: async () => (await slideEditorWindow(app)).ed,
      open: async () => (await slideEditorWindow(app)).editor.getByTestId('add-media').click(),
      root: id('media-picker'),
      ready: id('media-choice'),
      act: (page) => type(page.getByTestId('media-picker').getByRole('textbox'), 'darshan 12')(),
      after: () => closeWindow(app, 'slide-editor'),
    },
    {
      name: 'transitions',
      before: edits(/^Placeholder/u),
      where: async () => (await slideEditorWindow(app)).ed,
      open: async () => {
        const { ed } = await slideEditorWindow(app);
        await ed.getByTestId('slide-transition').click();
      },
      root: id('transition-gallery'),
      list: '.tg31-scroll',
      after: async () => {
        await closeWindow(app, 'slide-editor');
      },
    },
    {
      name: 'lower third templates',
      before: menu('tools-lower-thirds-studio'),
      where: () => windowShowing(app, (p) => p.url().includes('lower-thirds.html'), 'the Studio'),
      open: async () => {
        const studio = app.windows().find((p) => p.url().includes('lower-thirds.html'));
        await studio?.getByTestId('studio-templates').click();
      },
      root: '[role="dialog"]',
      ready: id('studio-template'),
      act: async (page) => {
        await type(page.getByTestId('studio-template-search'), 'gold')();
        await page.getByTestId('studio-template-search').fill('');
      },
      after: () => closeWindow(app, 'lower-thirds.html'),
    },
    // Windows of their own.
    { name: 'window pip', open: press('open-pip'), page: 'pip.html', root: 'main' },
    { name: 'window zoom', open: menu('zoom-window'), page: 'zoom.html', root: 'body *' },
    {
      name: 'window access list',
      open: menu('access-list'),
      page: 'access-list.html',
      root: '#root',
      ready: id('access-row'),
      list: id('access-table'),
      act: async (page) => {
        await type(page.getByTestId('access-search'), 'person12')();
      },
    },
  ];
}

/** A menu item chosen, and the moment it was (the computer's clock). */
let chosenAt: number | null = null;
async function byMenu(app: ElectronApplication, item: string): Promise<void> {
  chosenAt = await app.evaluate(
    ({ Menu }, id) =>
      new Promise<number>((resolve, reject) => {
        setImmediate(() => {
          const found = Menu.getApplicationMenu()?.getMenuItemById(id);
          if (!found) {
            reject(new Error(`no menu item ${id}`));
            return;
          }
          const at = performance.timeOrigin + performance.now();
          (found.click as () => void)();
          resolve(at);
        });
      }),
    item,
  );
}

/** A window closed as by its own button. */
async function closeWindow(app: ElectronApplication, name: string): Promise<void> {
  await app.evaluate(({ BrowserWindow }, name) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes(name))
      ?.close();
  }, name);
  await expect.poll(() => app.windows().filter((p) => p.url().includes(name)).length).toBe(0);
}

// ---- measured ----------------------------------------------------------------------------------------------------

const sessions = new WeakMap<Page, CDPSession>();
async function session(page: Page): Promise<CDPSession> {
  let cdp = sessions.get(page);
  if (!cdp) {
    cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    sessions.set(page, cdp);
  }
  return cdp;
}
async function counted(page: Page, collect = false): Promise<(name: string) => number> {
  const cdp = await session(page);
  if (collect) await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  return (name) => metrics.find((m) => m.name === name)?.value ?? 0;
}

/** Main's answers to the pages, counted by their names. */
const countAsks = (app: ElectronApplication) =>
  app.evaluate(({ ipcMain }) => {
    const g = globalThis as { a31Asks?: Record<string, number> };
    g.a31Asks = {};
    const handlers = (ipcMain as unknown as { _invokeHandlers?: Map<string, (...a: unknown[]) => unknown> })
      ._invokeHandlers;
    if (!handlers) return false;
    for (const [name, handler] of [...handlers])
      handlers.set(name, (...args) => {
        if (g.a31Asks) g.a31Asks[name] = (g.a31Asks[name] ?? 0) + 1;
        return handler(...args);
      });
    return true;
  });
const asksSince = (app: ElectronApplication) =>
  app.evaluate(() => {
    const g = globalThis as { a31Asks?: Record<string, number> };
    const asked = g.a31Asks ?? {};
    g.a31Asks = {};
    return asked;
  });

const begin = (page: Page, wanted: Wanted | null) =>
  page.evaluate((wanted) => {
    (globalThis as Metered).a31Win?.begin(wanted);
  }, wanted);
const end = (page: Page) =>
  page.evaluate(() => {
    const seen = (globalThis as Metered).a31Win?.end();
    if (!seen) throw new Error('the page is not watched');
    return seen;
  });
/** Until nothing has changed for a while: the meter's own state, whole or not, and the page's layouts. */
async function settled(page: Page, atMost = 6000): Promise<void> {
  let before = NaN;
  for (let waited = 0; waited < atMost; waited += 300) {
    await letTimePass(page, 300, 'the page is still at work');
    const m = await counted(page);
    const now = m('LayoutCount') + m('Nodes');
    if (now === before) return;
    before = now;
  }
}
const ms = (from: number, to: number) => (Number.isFinite(to - from) ? Math.round(to - from) : null);

async function measure(
  { app, win, build, round }: { app: ElectronApplication; win: Page; build: string; round: number },
  place: Place,
): Promise<void> {
  let base = { nodes: 0, listeners: 0, kb: 0 };
  const whatIsHeld = async () => {
    const m = await counted(win, true);
    return {
      nodes: m('Nodes'),
      listeners: m('JSEventListeners'),
      kb: Math.round(m('JSHeapUsedSize') / 1024),
    };
  };
  for (const turn of again.test(place.name) ? (['cold', 'warm'] as const) : turns) {
    await place.before?.();
    const at = (await place.where?.()) ?? win;
    if (at !== win && !(await at.evaluate(() => 'a31Win' in globalThis))) await at.evaluate(meter, {});
    await settled(at);
    const wanted: Wanted = { root: place.root, ready: place.ready ?? '', gone: false };
    await asksSince(app);
    const own = place.page;
    await begin(at, own === undefined ? wanted : null);
    const before = await counted(at);
    // Set again from inside `place.open`.
    chosenAt = null as number | null;
    const coming = own === undefined ? null : app.waitForEvent('window', { timeout: 20_000 });
    const recorded = (kinds || traces !== undefined) && turn !== 'again';
    if (recorded)
      await app.evaluate(
        async ({ contentTracing }, included) => {
          await contentTracing.startRecording({ included_categories: included, excluded_categories: ['*'] });
        },
        [
          'disabled-by-default-skia.shaders',
          'toplevel',
          ...(traces === undefined
            ? []
            : [
                'devtools.timeline',
                'disabled-by-default-devtools.timeline',
                'disabled-by-default-v8.cpu_profiler',
                'blink.user_timing',
                'gpu',
              ]),
        ],
      );
    await place.open();
    const page = (await coming) ?? at;
    const pressed = chosenAt;
    if (own === undefined && pressed !== null)
      await at.evaluate((when) => {
        (globalThis as Metered).a31Win?.pressedAt(when);
      }, pressed);
    if (own !== undefined) await page.waitForURL(new RegExp(own.replace('.', '\\.'), 'u'));
    await page.locator(place.root).first().waitFor({ timeout: 20_000 });
    if (place.ready) await page.locator(place.root).locator(place.ready).first().waitFor({ timeout: 20_000 });
    await settled(page);
    const here = await end(page);
    const after = await counted(page);
    const from = own === undefined ? here.pressed : (pressed ?? (await end(win)).pressed);
    const asks = await asksSince(app);
    const line: Record<string, unknown> = {
      build,
      round,
      pc: pc.name,
      place: place.name,
      turn,
      shell: ms(from, here.shell),
      full: ms(from, here.full),
      task: Math.round(here.task),
      gap: Math.round(here.gap),
      layouts: after('LayoutCount') - (own === undefined ? before('LayoutCount') : 0),
      styles: after('RecalcStyleCount') - (own === undefined ? before('RecalcStyleCount') : 0),
      busy: Math.round((after('TaskDuration') - (own === undefined ? before('TaskDuration') : 0)) * 1000),
      els: here.els,
      asks: Object.values(asks).reduce((a, b) => a + b, 0),
      asked: asks,
    };
    if (here.waiting.length > 0) line['waiting'] = [...new Set(here.waiting)].join(' ');
    if (shots !== undefined && (turn === 'warm' || turns.length === 1)) {
      mkdirSync(shots, { recursive: true });
      await page.screenshot({
        path: join(shots, `${build}-${place.name.replace(/[^a-z0-9]+/giu, '-')}.png`),
      });
    }
    {
      // Its list, or whatever in it scrolls.
      const box = await page
        .locator(place.root)
        .first()
        .evaluate((root, list) => {
          const scrolls = (el: Element) =>
            el.scrollHeight > el.clientHeight + 40 &&
            el.clientHeight > 80 &&
            /auto|scroll/u.test(getComputedStyle(el).overflowY);
          const found = list
            ? [...document.querySelectorAll(list)].find(scrolls)
            : [root, ...root.querySelectorAll('*')]
                .filter(scrolls)
                .sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
          const r = found?.getBoundingClientRect();
          return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
        }, place.list);
      if (box) {
        await page.mouse.move(box.x, box.y);
        await begin(page, wanted);
        for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 700);
        const stopped = await page.evaluate(() => performance.timeOrigin + performance.now());
        await settled(page);
        const seen = await end(page);
        line['scroll'] = Math.round(seen.task);
        line['scrollGap'] = Math.round(seen.gap);
        line['left'] = Math.max(0, ms(stopped, seen.full) ?? -1);
      }
    }
    if (place.act) {
      await begin(page, wanted);
      await place.act(page);
      await settled(page);
      const seen = await end(page);
      line['act'] = ms(seen.pressed, seen.answer);
      line['actTask'] = Math.round(seen.task);
      line['actGap'] = Math.round(seen.gap);
    }
    if (own !== undefined) {
      await closeWindow(app, own);
    } else {
      const stays = place.close !== undefined;
      await begin(at, stays ? null : { root: place.root, ready: '', gone: true });
      await (place.close ? place.close(at) : at.keyboard.press('Escape'));
      if (!stays) await expect(at.locator(place.root)).toHaveCount(0);
      await settled(at);
      const seen = await end(at);
      line['close'] = ms(seen.pressed, stays ? seen.answer : seen.full);
      line['closeTask'] = Math.round(seen.task);
    }
    if (recorded) {
      const folder = traces ?? tmpdir();
      mkdirSync(folder, { recursive: true });
      const file = join(
        folder,
        `${build}-${place.name.replace(/[^a-z0-9]+/giu, '-')}-${turn}-${String(round)}.trace.json`,
      );
      await app.evaluate(({ contentTracing }, to) => contentTracing.stopRecording(to), file);
      if (kinds) line['kinds'] = kindsIn(file);
      if (traces === undefined) rmSync(file);
    }
    await place.after?.();
    await settled(win);
    const held = await whatIsHeld();
    if (turn === 'again')
      line['kept'] = {
        nodes: held.nodes - base.nodes,
        listeners: held.listeners - base.listeners,
        kb: held.kb - base.kb,
      };
    base = held;
    appendFileSync(out, `${JSON.stringify({ ...line, held, at: new Date().toISOString() })}\n`);
    console.log(
      `${build.padEnd(5)} ${place.name.padEnd(22)} ${turn.padEnd(5)} ${Object.entries(line)
        .filter(([k]) => !['build', 'round', 'pc', 'place', 'turn', 'asked'].includes(k))
        .map(
          ([k, v]) =>
            `${k} ${Array.isArray(v) ? String(v.length) : typeof v === 'string' ? v : JSON.stringify(v)}`,
        )
        .join('  ')}`,
    );
    if (judged && turn !== 'again') {
      const slow = pc.times;
      expect
        .soft(line['full'], `${place.name}, ${turn}: whole`)
        .toBeLessThanOrEqual((turn === 'cold' ? 250 : 100) * slow);
      expect.soft(line['task'], `${place.name}, ${turn}: longest task`).toBeLessThanOrEqual(50 * slow);
    }
  }
}

/** The kinds of drawing the graphics chip made new in a recording, and how long each took to make (ms). */
function kindsIn(file: string): [string, number][] {
  interface Traced {
    name: string;
    ph: string;
    pid: number;
    ts: number;
    dur?: number;
    args?: { desc?: string };
  }
  const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents: Traced[] };
  const whole = traceEvents.filter((e) => e.ph === 'X').sort((a, b) => a.ts - b.ts);
  const builds = whole.filter((e) => e.name === 'DawnPlatformImpl::RunWorkerTask');
  return whole
    .filter((e) => e.name === 'createGraphicsPipeline')
    .map((e) => {
      const at = builds.findIndex((built) => built.pid === e.pid && built.ts >= e.ts);
      const [built] = at < 0 ? [] : builds.splice(at, 1);
      return [(e.args?.desc ?? '').trim(), Math.round((built?.dur ?? 0) / 1000)];
    });
}

test('every window, cold and warm', async () => {
  test.setTimeout(3_600_000);
  const turnEnds = Date.now() + Number(process.env['A31_WIN_TURN'] ?? '9') * 60_000;
  mkdirSync(dirname(out), { recursive: true });
  await prepare();
  for (let round = 1; round <= rounds; round++)
    for (const { name, dir } of round % 2 === 1 ? builds : [...builds].reverse()) {
      // A start takes half a minute before the first window can be opened.
      if (Date.now() > turnEnds - 60_000) {
        console.log(`round ${String(round)}, ${name}: NOT MEASURED, the turn is over`);
        continue;
      }
      process.env['DRASHTI_E2E_APP_DIR'] = dir;
      const userData = mkdtempSync(join(tmpdir(), 'drashti-a31-winrun-'));
      copyLibrary(join(kept, 'library'), userData);
      const { app, access } = await launchApp(
        { ...SCREENS, ...pc.env },
        withOpenings(userData),
        { as: 'owner' },
        pc.args,
      );
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        // As many as the list lets in at once.
        for (let i = 0; i < 45; i++)
          access.grant(
            `placeholder.person${String(i + 1)}@example.com`,
            placeholderComputer(`winspeed-${String(i + 1)}`, `Placeholder computer ${String(i + 1)}`),
          );
        const screens = await win.evaluate(async () => {
          const d = (globalThis as PageGlobals).drashti;
          return (await d.screens.get()).groups.some((g) => g.name === 'Main Hall');
        });
        if (!screens) await setUpScreen(win, 'Main Hall', 1);
        await outputReady(await outputPage(app));
        await win.evaluate(async () => {
          const d = (globalThis as PageGlobals).drashti;
          if ((await d.screens.get()).groups.some((g) => g.role === 'stage')) return;
          const made = await d.screens.createGroup('Placeholder stage');
          const stage = made.ok
            ? made.snapshot.groups.find((g) => g.name === 'Placeholder stage')
            : undefined;
          await d.screens.setGroupRole(stage?.id ?? '', 'stage');
        });
        await showExtras(win);
        await win.getByTestId('playlist-node').filter({ hasText: SHORT }).click();
        await win.getByTestId('slide-thumb').first().click();
        const places = placesOf(app, win)
          .filter((p) => only.test(p.name))
          .filter((_, i) => i % partsOf === part - 1);
        await app
          .context()
          .addInitScript(
            meter,
            Object.fromEntries(
              places.flatMap((p) =>
                p.page === undefined ? [] : [[p.page, { root: p.root, ready: p.ready ?? '', gone: false }]],
              ),
            ),
          );
        await win.evaluate(meter, {});
        await letTimePass(win, 9000, 'the start’s own warming is over');
        console.log(`asks counted: ${String(await countAsks(app))}`);
        await pc.slow(app);
        const stopAt = Math.min(
          turnEnds - 10_000,
          Date.now() + Number(process.env['A31_WIN_MINUTES'] ?? '600') * 60_000,
        );
        // Each round begins further on, so that what a short turn leaves out is not the same every time.
        const from = Math.floor(((round - 1) * places.length) / rounds);
        for (const place of [...places.slice(from), ...places.slice(0, from)]) {
          if (Date.now() > stopAt) {
            console.log(`${name} ${place.name}: NOT MEASURED, the turn is over`);
            continue;
          }
          try {
            await measure({ app, win, build: name, round }, place);
          } catch (error) {
            const said = String(error).split('\n').slice(0, 6).join(' | ').slice(0, 500);
            console.log(`${name} ${place.name}: NOT MEASURED ${said}`);
            appendFileSync(
              out,
              `${JSON.stringify({ build: name, round, pc: pc.name, place: place.name, failed: said })}\n`,
            );
            // Whatever is still open goes, so the next window is opened as from a window at rest.
            for (let i = 0; i < 4; i++) await win.keyboard.press('Escape');
            await closeLibrary(win).catch(() => undefined);
          }
        }
      } finally {
        await pc.end();
        await app.close();
        rmSync(userData, { recursive: true, force: true });
      }
    }
});
