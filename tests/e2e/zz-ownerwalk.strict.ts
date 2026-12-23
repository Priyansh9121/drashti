import { expect, test, type CDPSession, type Locator, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import {
  chooseMenuItem,
  dropFiles,
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPages,
  OWN_APPEARANCE,
  relaunchApp,
  slidesOf,
  windowShowing,
  type PageGlobals,
} from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow, VIDEO } from './placeholder-show';
import { drawPicture, plain } from './placeholder-slides';

/* The owner's own walk through WHERE-TO-SEE-IT.md, seen before the owner (23 Dec 2026). It judges nothing by itself. */
const OUT = process.env['OW_OUT'] ?? join('test-results', 'ownerwalk-pictures');
const LIMIT = Number(process.env['OW_LIMIT'] ?? 218) * 1000;
const ONLY = process.env['OW_ONLY']?.split(',');
/** The operator window's size, as 1280x720. */
const [WIDE = 1440, HIGH = 900] = (process.env['OW_SIZE'] ?? '').split('x').filter(Boolean).map(Number);
const ENV = {
  ...OWN_APPEARANCE,
  DRASHTI_TEST_MOTION_AT_START: 'lively',
  DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  DRASHTI_TEST_PERFORMANCE: 'capable',
  DRASHTI_TEST_NETWORK_LOCAL: '1',
  DRASHTI_TEST_AUTO_SCREENS: 'pretend',
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_TEST_DISPLAY_CHANGES: '1',
  DRASHTI_TEST_DISPLAY_SERIALS: 'PJ-A,PJ-B',
  DRASHTI_TEST_PUT_BACK: '',
  DRASHTI_TEST_STAGE_AT_START: '',
};

const lines: string[] = [];
let began = Date.now();
let step = 'start';
const say = (words: string) => {
  const line = `${((Date.now() - began) / 1000).toFixed(1).padStart(6)}s [${step}] ${words}`;
  lines.push(line);
  console.log(line);
  writeFileSync(join(OUT, 'walk.log'), lines.join('\n') + '\n');
};
const ok = (what: string, value: boolean, more = '') => say(`${value ? 'ok  ' : 'BAD '} ${what} ${more}`);
const short = (e: unknown) => String(e).replace(/\s+/gu, ' ').slice(0, 260);

/* ---- films: the compositor's own frames ---- */
/** Time itself is what a film is of: what was asked for plays on, and the hand rests between two steps. */
const filmsOn = (page: Page, ms: number) => letTimePass(page, ms, 'the film goes on');
const sessions = new Map<Page, CDPSession>();
async function cdpOf(page: Page): Promise<CDPSession> {
  let s = sessions.get(page);
  if (!s) {
    s = await page.context().newCDPSession(page);
    sessions.set(page, s);
  }
  return s;
}
interface Film {
  mark: () => void;
  stop: () => Promise<number>;
}
async function roll(page: Page, name: string, { every = 4, big = false } = {}): Promise<Film> {
  const cdp = await cdpOf(page);
  const frames: { at: number; data: string }[] = [];
  const take = (frame: { data: string; sessionId: number; metadata: { timestamp?: number } }) => {
    frames.push({ at: (frame.metadata.timestamp ?? Date.now() / 1000) * 1000, data: frame.data });
    void cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => undefined);
  };
  cdp.on('Page.screencastFrame', take);
  let mark = Date.now();
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: big ? 88 : 80,
    maxWidth: big ? 2880 : 1440,
    maxHeight: big ? 1800 : 900,
    everyNthFrame: every,
  });
  return {
    mark: () => {
      mark = Date.now();
    },
    stop: async () => {
      await cdp.send('Page.stopScreencast').catch(() => undefined);
      cdp.off('Page.screencastFrame', take);
      const folder = join(OUT, 'films', name);
      mkdirSync(folder, { recursive: true });
      for (const f of frames) {
        const at = Math.round(f.at - mark);
        writeFileSync(
          join(folder, `${at < 0 ? 'a-' : 'b-'}${String(Math.abs(at)).padStart(5, '0')}.jpg`),
          Buffer.from(f.data, 'base64'),
        );
      }
      return frames.length;
    },
  };
}
/** Films `act` and what follows it for `ms`. */
async function film(page: Page, name: string, ms: number, act: (film: Film) => Promise<void>, how = {}) {
  const f = await roll(page, name, how);
  try {
    f.mark();
    await act(f);
    await filmsOn(page, ms);
  } finally {
    const n = await f.stop().catch(() => 0);
    say(`film ${name}: ${String(n)} frames`);
  }
}

/* ---- the page's own watch ---- */
type Watch = typeof globalThis & {
  ow?: {
    step: string;
    gaps: string[];
    moved: string[];
    pieces: string[];
    presses: string[];
    long: string[];
  };
};
async function watch(page: Page, controls: boolean): Promise<void> {
  await page.evaluate((controls) => {
    const w = globalThis as Watch;
    if (w.ow) return;
    const ow = (w.ow = { step: '', gaps: [], moved: [], pieces: [], presses: [], long: [] } as NonNullable<
      Watch['ow']
    >);
    let last = performance.now();
    const at = new Map<string, string>();
    const CONTROLS: [string, string][] = [
      ['Back', '[data-testid="show-back"]'],
      ['Next', '[data-testid="show-next"]'],
      ['Oops', '[data-testid="show-oops"]'],
      ['Black-out', '[data-testid="blackout-button"], [data-testid="simple-blackout"]'],
      ['Clear all', '[data-bar-room="clear-all"]'],
      ['LIVE', '[data-testid="live-preview"]'],
    ];
    const look = (now: number) => {
      if (now - last > 100) ow.gaps.push(`${ow.step}|${String(Math.round(now - last))}`);
      last = now;
      if (controls)
        for (const [name, selector] of CONTROLS) {
          const box = document.querySelector(selector)?.getBoundingClientRect();
          const is = box ? [box.x, box.y, box.width, box.height].map((n) => n.toFixed(1)).join(' ') : 'none';
          const was = at.get(name);
          if (was !== undefined && was !== is && ow.moved.length < 400)
            ow.moved.push(
              `${ow.step}|${name}: ${was} -> ${is} (${document.querySelector('[data-testid="simple-mode"]') ? 'simple' : 'pro'} ${String(innerWidth)}x${String(innerHeight)})`,
            );
          at.set(name, is);
        }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          if (e.duration > 100) ow.long.push(`${ow.step}|${String(Math.round(e.duration))}`);
      }).observe({ type: 'longtask' });
    } catch {
      /* not in this window */
    }
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes)
          if (node instanceof HTMLElement && node.dataset['showpiece31'])
            ow.pieces.push(`${ow.step}|${node.dataset['showpiece31']}`);
    }).observe(document.body, { childList: true });
    document.addEventListener(
      'click',
      (e) => {
        const on = (e.target as Element).closest('button, a, [role], [data-testid], label');
        ow.presses.push(
          `${ow.step}|${on?.getAttribute('data-testid') ?? on?.getAttribute('aria-label') ?? on?.textContent.trim().slice(0, 40) ?? 'nothing'}`,
        );
      },
      true,
    );
  }, controls);
}

/** Words cut off with nothing to say them whole, and what is drawn past the window. */
const cutWords = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      if (
        !(el instanceof HTMLElement) ||
        el.closest('.sr-only, [aria-hidden="true"], [data-a11y-picture], svg')
      )
        continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim() !== '');
      if (!own || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const s = getComputedStyle(el);
      if (el.clientWidth < 3) continue;
      const wide = s.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1;
      const tall = s.overflowY === 'hidden' && el.scrollHeight > el.clientHeight + 3;
      const r = el.getBoundingClientRect();
      const past = r.right > innerWidth + 1 && r.left < innerWidth && s.position !== 'fixed';
      if (wide || tall || past)
        out.push(
          `${wide ? 'wide' : tall ? 'tall' : 'past'} "${el.textContent.trim().slice(0, 60)}"${el.title || el.closest('[title]') ? ' (has a tip)' : ''}`,
        );
    }
    return [...new Set(out)];
  });
const seenCut = new Set<string>();
async function shot(page: Page, name: string, clip?: Locator, room = 24): Promise<void> {
  const box = clip
    ? await clip
        .first()
        .boundingBox({ timeout: 1500 })
        .catch(() => null)
    : null;
  await page
    .screenshot({
      path: join(OUT, `${name}.jpg`),
      type: 'jpeg',
      quality: 88,
      scale: 'device',
      timeout: 6000,
      ...(box
        ? {
            clip: {
              x: Math.max(0, box.x - room),
              y: Math.max(0, box.y - room),
              width: box.width + room * 2,
              height: box.height + room * 2,
            },
          }
        : {}),
    })
    .catch((e: unknown) => say(`no picture ${name}: ${short(e)}`));
  const cut = (await cutWords(page).catch(() => [])).filter((c) => !seenCut.has(c));
  for (const c of cut) seenCut.add(c);
  if (cut.length > 0) say(`cut at ${name}: ${cut.slice(0, 14).join(' ; ')}`);
}

/* ---- a person's hand ---- */
async function placeOf(loc: Locator, at = { x: 0.5, y: 0.5 }) {
  const one = loc.first();
  await one.waitFor({ state: 'visible', timeout: 3500 });
  await one.evaluate((el) => {
    const r = el.getBoundingClientRect();
    // Under its list's foot or a bar over it: brought into sight first, as a hand does.
    const over = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (!over || !(el.contains(over) || over.contains(el))) el.scrollIntoView({ block: 'center' });
  });
  const box = await one.boundingBox();
  if (!box) throw new Error('nothing there to press');
  return { x: box.x + box.width * at.x, y: box.y + box.height * at.y, box };
}
async function point(page: Page, loc: Locator, at?: { x: number; y: number }, steps = 5) {
  const p = await placeOf(loc, at);
  await page.mouse.move(p.x, p.y, { steps });
  return p;
}
async function press(
  page: Page,
  loc: Locator,
  {
    button = 'left',
    at,
    twice = false,
  }: { button?: 'left' | 'right'; at?: { x: number; y: number }; twice?: boolean } = {},
) {
  const p = await point(page, loc, at);
  await filmsOn(page, 70);
  const hit = await loc
    .first()
    .evaluate(
      (el, { x, y }) => {
        const over = document.elementFromPoint(x, y);
        if (!over || el.contains(over) || over.contains(el)) return '';
        return `${over.tagName}.${String(over.getAttribute('class')).slice(0, 50)} ${over.getAttribute('data-testid') ?? ''}`;
      },
      { x: p.x, y: p.y },
    )
    .catch(() => '');
  if (hit) say(`BAD  something lies over what is pressed: ${hit}`);
  for (const n of twice ? [1, 2] : [1]) {
    await page.mouse.down({ button, clickCount: n });
    await filmsOn(page, twice ? 20 : 45);
    await page.mouse.up({ button, clickCount: n });
    if (twice && n === 1) await filmsOn(page, 70);
  }
  return p;
}
/** What a press should bring, and how long it took. */
async function soon(what: string, is: () => Promise<boolean>, ms = 3000): Promise<boolean> {
  const from = Date.now();
  const yes = await expect
    .poll(() => is().catch(() => false), { timeout: ms, intervals: [25] })
    .toBe(true)
    .then(
      () => true,
      () => false,
    );
  ok(what, yes, yes ? `${String(Date.now() - from)} ms` : `not in ${String(ms)} ms`);
  return yes;
}
const there = (loc: Locator) => loc.first().isVisible();
const freePort = () =>
  new Promise<number>((done) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const a = s.address();
      s.close(() => done(typeof a === 'object' && a ? a.port : 0));
    });
  });

test('the owner’s walk', async () => {
  test.setTimeout(480_000);
  mkdirSync(join(OUT, 'films'), { recursive: true });
  const files = join(OUT, 'files');
  mkdirSync(files, { recursive: true });
  const errors: string[] = [];
  const hear = (page: Page) => {
    page.on('pageerror', (e) => {
      errors.push(`${step} pageerror ${page.url().split('/').at(-1) ?? ''}: ${short(e.message)}`);
      say(`PAGE ERROR ${short(e.message)}`);
    });
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      errors.push(`${step} console ${page.url().split('/').at(-1) ?? ''}: ${short(m.text())}`);
      say(`CONSOLE ERROR ${page.url().split('/').at(-1)?.slice(0, 40) ?? ''} ${short(m.text())}`);
    });
  };
  const write = (name: string, words: string) => {
    const f = join(files, name);
    writeFileSync(f, words);
    return f;
  };
  const songs = (n: number, name: string) =>
    Array.from({ length: n }, (_, i) =>
      write(
        `${name} ${String(i + 1).padStart(3, '0')}.txt`,
        `${name} ${String(i + 1)} line one\n\n${name} ${String(i + 1)} line two\n`,
      ),
    );

  /* ---- a used Drashti ---- */
  const profile = mkdtempSync(join(OUT, 'profile-'));
  {
    const { app } = await launchApp(ENV, profile);
    try {
      const win = await operatorPage(app);
      hear(win);
      await operatorReady(win);
      const show = await setUpPlaceholderShow(win, { video: true });
      const pictures = ['Placeholder river', 'Placeholder hills', 'Placeholder lamp'].map((n) =>
        join(files, `${n}.png`),
      );
      for (const [i, f] of pictures.entries())
        await drawPicture(
          win,
          f,
          plain(`${String(70 + i * 60)},${String(120 - i * 20)},${String(170 - i * 50)}`),
        );
      const pics = await importAndGetIds(win, pictures);
      await drawPicture(win, join(files, 'Placeholder dawn.png'), plain('214,150,60'));
      const port = await freePort();
      await win.evaluate(
        async ({ show, pics, port }) => {
          const d = (globalThis as PageGlobals).drashti;
          const make = async (name: string, items: Parameters<typeof d.playlists.addItems>[2]) => {
            const made = await d.playlists.create(name, null, false);
            if (!made.ok) throw new Error(made.message);
            const id = made.ids[0] ?? '';
            const added = await d.playlists.addItems(id, null, items);
            if (!added.ok) throw new Error(added.message);
            await d.playlists.opened(id);
            return id;
          };
          for (const name of ['Placeholder spare evening', 'Placeholder mandal', 'Placeholder youth sabha'])
            await make(name, [
              { kind: 'media', mediaId: pics[0] ?? '' },
              {
                kind: 'presentation',
                presentationId: name.endsWith('sabha') ? show.kirtanId : show.welcomeId,
              },
              { kind: 'media', mediaId: pics[1] ?? '' },
              { kind: 'media', mediaId: pics[2] ?? '' },
            ]);
          await d.playlists.opened(show.playlistId);
          await d.network.setPort(port);
          await d.appearance.setMotion('lively');
          await d.appearance.setMoving(true);
          const chosen = await d.appearance.choose('s12');
          if (!chosen.ok) throw new Error(chosen.message);
          const row = (await d.playlists.items(show.playlistId)).find(
            (i) => i.kind === 'presentation' && i.presentationId === show.kirtanId,
          );
          await d.engine.dispatch({
            type: 'goLive',
            presentationId: show.kirtanId,
            slideIndex: 1,
            playlist: { playlistId: show.playlistId, itemId: row?.id ?? '' },
          });
        },
        { show, pics, port },
      );
      await letTimePass(win, 500, 'its slide is up for a moment, as at a sabha');
      await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
      say(
        `made ready; window ${JSON.stringify(await win.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]))}`,
      );
    } finally {
      sessions.clear();
      await app.close();
    }
  }

  /* ---- the owner opens it ---- */
  began = Date.now();
  const { app } = await relaunchApp(profile, { ...ENV, DRASHTI_TEST_OPENING: '1' });
  app.on('window', hear);
  const win = await operatorPage(app);
  hear(win);
  // The app keeps no size from one start to the next: it is set as the window opens, and a smaller one must be there.
  // (1440x900 is this Mac's whole screen: under its menu bar and the window's own title, 1440x831.)
  await app.evaluate(
    ({ BrowserWindow }, [wide, high]) => {
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().includes('index.html'))
        ?.setContentSize(wide, high);
    },
    [WIDE, HIGH] as const,
  );
  await expect.poll(() => win.evaluate(() => innerWidth), { timeout: 5000 }).toBe(WIDE);
  if (HIGH < 800) await expect.poll(() => win.evaluate(() => innerHeight), { timeout: 5000 }).toBe(HIGH);
  const pages = () => app.windows().filter((p) => !p.isClosed());
  const tell = (id: string) =>
    Promise.all(
      pages().map((p) =>
        p
          .evaluate((s) => {
            const w = globalThis as Watch;
            if (w.ow) w.ow.step = s;
          }, id)
          .catch(() => undefined),
      ),
    );
  const engine = () => win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
  const clearAll = async () => {
    await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
    await filmsOn(win, 950);
  };
  /** What stands in the open tool's slot, from its top to its foot: an empty room under the notices is seen here. */
  const slotRoom = async () => {
    const rows = await win.evaluate(() => {
      const place = document.querySelector('[data-testid="notice-place"]');
      const slot = place?.parentElement;
      const box = (e: Element) => {
        const r = e.getBoundingClientRect();
        const style = getComputedStyle(e);
        return `${e.getAttribute('data-testid') ?? ((e.getAttribute('class') ?? '').slice(0, 40) || e.tagName)} ${String(Math.round(r.top))}-${String(Math.round(r.bottom))} pad ${style.paddingBottom} max ${style.maxHeight}`;
      };
      if (!place || !slot) return ['no slot'];
      return [
        box(slot),
        ...[...slot.children].map((c) => ` ${box(c)}`),
        ...[...place.querySelectorAll('*')].slice(0, 8).map((c) => `  ${box(c)}`),
      ];
    });
    say(`the tool's slot: ${rows.join(' |')}`);
  };
  const libraryOpen = () => win.getByTestId('library-sheet').isVisible();
  const recover = async () => {
    await win.mouse.up().catch(() => undefined);
    for (let i = 0; i < 3; i++) {
      if ((await win.locator('[role="dialog"], [role="menu"], [role="alertdialog"]').count()) === 0) break;
      await win.keyboard.press('Escape').catch(() => undefined);
      await filmsOn(win, 250);
    }
  };
  /** What is left on the page after a movement is over. */
  const left = async (page: Page) => {
    const l = await page
      .evaluate(() =>
        [
          '[data-showpiece31]',
          '[data-answer-layer31]',
          '[data-lands31]',
          '[data-roll-figures31]',
          '[data-console-drag-ghost30]',
        ]
          .map((s) => [s, document.querySelectorAll(s).length] as const)
          .filter(([, n]) => n > 0)
          .map(([s, n]) => `${s}×${String(n)}`),
      )
      .catch(() => []);
    if (l.length > 0) say(`left behind: ${l.join(' ')}`);
  };
  const at = async (id: string, title: string, act: () => Promise<void>) => {
    if (ONLY && !ONLY.includes(id)) return;
    if (Date.now() - began > LIMIT) {
      step = id;
      say(`NOT SEEN (out of time): ${title}`);
      return;
    }
    step = id;
    await tell(id);
    const from = Date.now();
    try {
      await act();
      say(`-- ${title}: ${String(Date.now() - from)} ms`);
    } catch (e) {
      say(`BAD  ${title}: ${short(e)}`);
      await shot(win, `bad-${id}`);
      await recover();
    }
  };
  const node = (name: string) => win.getByTestId('playlist-node').filter({ hasText: name });
  const openLib = async () => {
    if (!(await libraryOpen())) {
      await press(win, win.getByTestId('library-button'));
      await soon('the Library opens', libraryOpen);
      await filmsOn(win, 350);
    }
    return win.getByTestId('library-sheet');
  };
  const closeLib = async () => {
    if (await libraryOpen()) {
      await press(win, win.getByTestId('library-close'));
      await soon('the Library closes', async () => !(await libraryOpen()));
    }
  };
  const pick = (paths: string[]) =>
    app.evaluate(({ dialog }, filePaths) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths });
    }, paths);
  const plugIn = (n: number) =>
    app.evaluate((_e, count) => {
      (globalThis as { drashtiTestDisplays?: (n: number) => void }).drashtiTestDisplays?.(count);
    }, n);
  const closeWindow = (part: string) =>
    app.evaluate(({ BrowserWindow }, part) => {
      for (const w of BrowserWindow.getAllWindows()) if (w.webContents.getURL().includes(part)) w.close();
    }, part);
  const colour = async (id: string) => {
    await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), id);
    await filmsOn(win, 600);
  };

  try {
    await at('01', 'the window builds itself', async () => {
      const f = await roll(win, '01-build', { every: 4 });
      f.mark();
      await watch(win, true);
      await tell('01');
      await win.waitForSelector('.console-mode-group', { timeout: 20_000 });
      await win.waitForFunction(() => !document.querySelector('[data-testid="opening-start"]'), null, {
        timeout: 20_000,
      });
      say('the photo has gone');
      await filmsOn(win, 1300);
      say(`film 01-build: ${String(await f.stop())} frames`);
      await operatorReady(win);
      say(
        `at start: ${JSON.stringify(
          await win.evaluate(() => ({
            size: [innerWidth, innerHeight, devicePixelRatio],
            colour: document.documentElement.dataset['appearance'],
            motion: document.documentElement.dataset['interfaceMotion'],
            on: document.documentElement.dataset['consoleMotion30'],
            today: Boolean(document.querySelector('[data-testid="today"]')),
            simple: Boolean(document.querySelector('[data-testid="simple-mode"]')),
          })),
        )}`,
      );
      await shot(win, '01-today-s12');
      await left(win);
    });
    await app.evaluate(({ ipcMain }) => {
      // The Mac's own clipboard is the owner's: nothing is put on it.
      ipcMain.removeHandler('media:copy-details');
      ipcMain.handle('media:copy-details', () => true);
    });
    await plugIn(1);
    await soon('the hall screen is there', () => Promise.resolve(outputPages(app).length > 0), 5000);
    const hall = outputPages(app)[0];

    /* ---- Today, as it stands there now: 11 to 17 ---- */
    await at('13', 'Continue’s big picture, leaning, the fan', async () => {
      const card = win.getByTestId('today-continue');
      await shot(win, '13-continue', card);
      await film(win, '15-continue-fan', 700, async (f) => {
        await point(win, card, { x: 0.12, y: 0.45 }, 8);
        f.mark();
      });
      const b = (await placeOf(card)).box;
      await win.mouse.move(b.x + b.width * 0.95, b.y + b.height * 0.2, { steps: 14 });
      await filmsOn(win, 250);
      await shot(win, '14-lean-continue', card, 40);
    });
    await at('14', 'a playlist card leans, rests and fans out', async () => {
      const tile = win.getByTestId('today-recent');
      const b = (await placeOf(tile)).box;
      await film(win, '14-lean-tile', 800, async () => {
        for (let i = 0; i <= 16; i++) {
          await win.mouse.move(b.x + (b.width * i) / 16, b.y + b.height * 0.5);
          await filmsOn(win, 25);
        }
        await win.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.5, { steps: 4 });
      });
      await shot(win, '15-tile-fan', win.locator('.today-recent'), 40);
    });
    await at('16', 'the hall’s chips', async () => {
      await film(
        win,
        '16-group',
        450,
        async () => {
          await point(win, win.locator('.today-chip'), undefined, 6);
        },
        { every: 3, big: true },
      );
      await shot(win, '16-group-hover', win.locator('.today-hall'), 30);
      say(`chips: ${JSON.stringify(await win.locator('.today-chip').allTextContents())}`);
    });
    await at('17', 'a playlist card opens', async () => {
      const name = await win.getByTestId('today-recent').first().locator('.today-tile-name').textContent();
      await film(win, '17-open-card', 800, async (f) => {
        await point(win, win.getByTestId('today-recent'));
        await filmsOn(win, 150);
        f.mark();
        await win.mouse.down();
        await win.mouse.up();
        await soon(`“${name ?? ''}” opens`, () => there(win.getByTestId('playlist-items')));
      });
      await left(win);
    });

    /* ---- 2, 3, 4: the editor and the gallery ---- */
    let ed: Page | null = null;
    const toEditor = async (thumb: number) => {
      await press(win, slidesOf(win, KIRTAN).nth(thumb), { button: 'right' });
      await soon('the slide’s menu', () => there(win.getByRole('menuitem', { name: /^Edit slides/u })));
      await press(win, win.getByRole('menuitem', { name: /^Edit slides/u }));
      const page = await windowShowing(app, (p) => p.url().includes('slide-editor.html'), 'the slide editor');
      await page.getByTestId('editor-canvas').waitFor({ state: 'visible', timeout: 8000 });
      await watch(page, false);
      return page;
    };
    const change = async (page: Page, kind: string, others: string[]) => {
      const gallery = page.getByTestId('transition-gallery');
      if (
        (await page.getByRole('tab', { name: 'Motion', exact: true }).getAttribute('aria-selected')) !==
        'true'
      )
        await press(page, page.getByRole('tab', { name: 'Motion', exact: true }));
      await soon('“Comes on with” is there', () => there(page.getByTestId('motion-transition')));
      await filmsOn(page, 250);
      await press(page, page.getByTestId('motion-transition'));
      await soon('the gallery opens', () => there(gallery));
      await filmsOn(page, 450);
      if (others.length > 0) {
        await shot(page, `03-gallery`);
        await film(page, '03-gallery-moves', 100, async () => {
          for (const k of others) {
            await point(page, gallery.locator(`[data-kind="${k}"]`));
            await filmsOn(page, 950);
          }
        });
      }
      const tile = gallery.locator(`[data-kind="${kind}"]`);
      await tile.scrollIntoViewIfNeeded();
      await filmsOn(page, 200);
      await film(page, `03-${kind}`, 900, async () => {
        await point(page, tile);
      });
      say(`note: ${(await page.getByTestId('transition-gallery-note').textContent()) ?? ''}`);
      await shot(page, `03-gallery-at-${kind}`);
      await press(page, tile);
      await soon(
        'it is chosen',
        async () => (await page.getByTestId('motion-transition').inputValue()) === kind,
      );
      await press(page, page.getByTestId('save-slides'));
      await soon('Save is done', async () => {
        if (page.isClosed()) return true;
        return ((await page.getByTestId('save-slides').textContent()) ?? '').includes('Done');
      });
    };
    await at('02', 'Curved reveal, and the gallery', async () => {
      await press(win, node(PLAYLIST));
      await soon('the playlist opens', () => there(slidesOf(win, KIRTAN)));
      await filmsOn(win, 500);
      await shot(win, '02-playlist-s12');
      ed = await toEditor(1);
      await filmsOn(ed, 400);
      await shot(ed, '02-editor-s12');
      await change(ed, 'curved-reveal', ['gold-dust', 'whirlwind', 'letter-portal', 'slide']);
      await shot(ed, '02-editor-after-save');
    });
    const putUp = async (from: number, to: number, name: string, ms: number) => {
      await press(win, slidesOf(win, KIRTAN).nth(from));
      await soon('the slide before is live', async () => (await engine()).state.layers.slide !== null);
      await filmsOn(win, 700);
      if (!hall) throw new Error('no hall');
      const f = await roll(hall, name, { every: 3 });
      const g = await roll(win, `${name}-window`, { every: 6 });
      await press(win, slidesOf(win, KIRTAN).nth(to));
      f.mark();
      g.mark();
      await filmsOn(win, ms);
      say(`film ${name}: ${String(await f.stop())} in the hall, ${String(await g.stop())} in the window`);
    };
    await at('02b', 'Curved reveal in the hall', async () => {
      await putUp(0, 1, '02-hall-curved', 1300);
      await shot(win, '02-live-s12');
      await clearAll();
    });
    await at('04', 'Whirlwind', async () => {
      ed = await toEditor(3);
      await filmsOn(ed, 300);
      await change(ed, 'whirlwind', []);
      await putUp(2, 3, '04-hall-whirlwind', 2000);
    });
    await closeWindow('slide-editor.html');
    await clearAll();

    /* ---- 5: the dot countdown; 30, 36 and 38 while it is up ---- */
    await at('05', 'Dot countdown', async () => {
      await press(win, win.getByTestId('tool-rail-timers'));
      const row = win.getByTestId('timer-row').first();
      await soon('Timers opens', () => there(row));
      await filmsOn(win, 250);
      await shot(win, '05-timers-s12');
      await press(win, row.getByRole('button', { name: 'Edit', exact: true }));
      const tools = await windowShowing(app, (p) => p.url().includes('tools.html'), 'the timer’s window');
      const length = tools.getByRole('textbox', { name: 'Length' });
      await press(tools, length);
      await tools.keyboard.press('ControlOrMeta+A');
      await tools.keyboard.type('0:20', { delay: 30 });
      await film(
        tools,
        '38-tick',
        400,
        async () => {
          await press(tools, tools.getByRole('checkbox').first());
        },
        { every: 2, big: true },
      );
      await press(tools, tools.getByRole('checkbox').first());
      await shot(tools, '05-timer-edit');
      await press(tools, tools.getByRole('button', { name: 'Save', exact: true }));
      await soon('its window closes', () => Promise.resolve(tools.isClosed()));
      await press(win, row.getByTestId('timer-look-open'));
      const look = win.getByTestId('timer-look');
      await soon('its look opens', () => there(look));
      await filmsOn(win, 350);
      await press(win, look.getByTestId('timer-digits-dots'));
      await soon(
        'Dots chosen',
        async () => (await look.getByTestId('timer-digits-dots').getAttribute('aria-checked')) === 'true',
      );
      say(`Where: ${await look.getByRole('combobox', { name: 'Where' }).inputValue()}`);
      await shot(win, '05-look');
      await press(win, look.getByRole('button', { name: 'Save', exact: true }));
      await soon('it is saved', async () => !(await there(look)));
      await press(win, row.getByRole('button', { name: 'Start', exact: true }));
      await soon('it runs', async () => (await row.getAttribute('data-running')) === 'true');
      await press(win, row.getByTestId('timer-show'));
      await soon(
        'it is up in the hall',
        async () => hall !== undefined && (await there(hall.locator('[data-layer="timer"]'))),
      );
      await filmsOn(win, 300);
      if (hall) await shot(hall, '05-hall-early');
      await shot(win, '05-live-dots');
    });
    await at('30', '+ New’s menu, live', async () => {
      const plus = win.getByRole('button', { name: 'New playlist or folder' });
      await film(
        win,
        '30-plus',
        500,
        async (f) => {
          await point(win, plus);
          await filmsOn(win, 200);
          f.mark();
          await win.mouse.down();
          await win.mouse.up();
          await soon('the menu', () => there(win.getByRole('menu')));
        },
        { every: 3 },
      );
      await shot(win, '30-plus-open', win.getByRole('menu'), 50);
      await win.keyboard.press('Escape');
      await soon('it closes', async () => (await win.getByRole('menu').count()) === 0);
    });
    await at('05b', 'the last ten seconds', async () => {
      if (!hall) throw new Error('no hall');
      const second = hall.locator('[data-layer="timer"][data-second]');
      await second.waitFor({ state: 'attached', timeout: 15_000 });
      const f = await roll(hall, '05-hall-last', { every: 3 });
      await filmsOn(hall, 2300);
      say(`film 05-hall-last: ${String(await f.stop())}`);
      await shot(hall, '05-hall-second');
      await shot(win, '05-live-last');
    });

    /* ---- 6: gold dust ---- */
    await clearAll();
    await at('06', 'a playlist goes as gold dust, Undo gathers it', async () => {
      const row = node('Placeholder spare evening');
      await press(win, row, { button: 'right' });
      await soon('its menu', () => there(win.getByRole('menuitem', { name: 'Delete…' })));
      await press(win, win.getByRole('menuitem', { name: 'Delete…' }));
      const yes = win.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true });
      await soon('it asks', () => there(yes));
      await filmsOn(win, 300);
      await shot(win, '06-asks');
      await film(win, '06-dust', 1500, async (f) => {
        await press(win, yes);
        f.mark();
      });
      ok('the row has gone', (await row.count()) === 0);
      const line = win.getByTestId('undo-removal');
      await soon('Undo at the foot of the left column', () => there(line));
      await shot(win, '06-undo-line');
      await film(win, '06-gather', 1500, async (f) => {
        await press(win, line.getByRole('button', { name: /^Undo/u }));
        f.mark();
      });
      ok('the row is back', (await row.count()) === 1);
      await shot(win, '06-back', win.getByTestId('playlists'), 0);
      await left(win);
    });

    /* ---- 7: the cube, and Simple Mode ---- */
    const mode = (which: 'Simple' | 'Pro') =>
      win.locator('.console-mode-group').getByRole('button', { name: new RegExp(which, 'u') });
    await at('07', 'the cube to Simple', async () => {
      await shot(win, '18-pro-simple-knob', win.locator('.console-mode-group'), 14);
      await film(win, '07-cube-simple', 1100, async (f) => {
        await press(win, mode('Simple'), { twice: true });
        f.mark();
        await soon('Simple Mode', () => there(win.getByTestId('simple-mode')));
      });
      await shot(win, '07-simple-s12');
      await left(win);
    });
    const round = async (m: 'simple' | 'pro') => {
      const slide = slidesOf(win, KIRTAN);
      const black = win.getByTestId(m === 'simple' ? 'simple-blackout' : 'blackout-button');
      const index = async () => (await engine()).state.live.slideIndex;
      await press(win, slide.nth(1));
      await soon('the slide is live', async () => (await index()) === 1);
      await filmsOn(win, 250);
      await press(win, win.getByTestId('show-next'));
      await soon('Next', async () => (await index()) === 2);
      await filmsOn(win, 250);
      await press(win, win.getByTestId('show-back'));
      await soon('Back', async () => (await index()) === 1);
      await filmsOn(win, 250);
      if (await there(win.getByTestId('show-oops'))) {
        await press(win, win.getByTestId('show-oops'));
        await soon('Oops', async () => (await index()) === 2);
      } else say('no Oops here');
      await press(win, black);
      await soon('Black-out', async () => (await engine()).state.blackout);
      await filmsOn(win, 250);
      await shot(win, `${step}-blackout`);
      await press(win, black);
      await soon('Black-out off', async () => !(await engine()).state.blackout);
      await shot(win, `${step}-live`);
      const widths = await win.evaluate(() =>
        ['show-back', 'show-next', 'show-oops'].map((id) => {
          const b = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
          return b ? `${id} ${b.width.toFixed(0)}x${b.height.toFixed(0)}` : `${id} none`;
        }),
      );
      say(`under LIVE: ${widths.join(', ')}`);
      await press(win, win.locator('[data-bar-room="clear-all"] button:not([aria-hidden="true"])'));
      await soon('Clear all', async () => (await engine()).state.layers.slide === null);
      await filmsOn(win, 250);
      await shot(win, `${step}-cleared`);
    };
    const pip = async () => {
      await press(win, win.getByTestId('open-pip'));
      const page = await windowShowing(app, (p) => p.url().includes('pip.html'), 'Picture in Picture');
      await page.getByTestId('pip-window-state').waitFor({ state: 'visible', timeout: 5000 });
      ok('Picture in Picture’s window', true);
      await filmsOn(page, 400);
      return page;
    };
    await at('s-round', 'Simple Mode: the ordinary round', async () => {
      if (!(await there(slidesOf(win, KIRTAN)))) await press(win, node(PLAYLIST));
      await soon('its playlist', () => there(slidesOf(win, KIRTAN)));
      await round('simple');
    });
    await at('s-pip', 'Simple Mode: Picture in Picture', async () => {
      const page = await pip();
      await shot(page, 's-pip-window');
      await press(page, page.getByRole('radio', { name: 'Picture or video', exact: true }));
      await filmsOn(page, 250);
      const go = page.getByTestId('pip-window-go-live');
      if (await go.isEnabled()) {
        await press(page, go);
        await soon(
          'it goes live',
          async () => (await page.getByTestId('pip-window-state').getAttribute('data-live')) === 'true',
        );
        await filmsOn(page, 500);
        await shot(win, 's-pip-live');
        if (hall) await shot(hall, 's-pip-hall');
        await press(page, page.getByTestId('pip-window-go-off'));
      } else say(`Go live waits: ${(await page.getByTestId('pip-window-line').textContent()) ?? ''}`);
      await closeWindow('pip.html');
    });
    await clearAll();
    await at('07b', 'the cube back to Pro', async () => {
      await film(win, '07-cube-pro', 1100, async (f) => {
        await press(win, mode('Pro'), { twice: true });
        f.mark();
        await soon('Pro Mode', async () => !(await there(win.getByTestId('simple-mode'))));
      });
      await left(win);
    });

    /* ---- 8, 32, 37: Appearance ---- */
    const look = win.getByTestId('appearance-dialog');

    /* ---- the second, short walk: what the first could not say ---- */
    const places = async (name: string) =>
      say(
        `${name}: ${await win.evaluate(() => {
          const place = document.querySelector('[data-testid="notice-place"]');
          const r = place?.getBoundingClientRect();
          const cards = [...document.querySelectorAll('[data-testid="notice-place"] [data-notice-card]')]
            .filter((c) => c.textContent !== '')
            .map((c) => {
              const b = c.getBoundingClientRect();
              const seen = r ? Math.max(0, Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top)) : 0;
              return `${c.textContent.slice(0, 26)} [${b.height.toFixed(0)} tall, ${seen.toFixed(0)} seen]`;
            });
          return `place ${String(place?.clientHeight)} of ${String(place?.scrollHeight)}; ${cards.join(' | ')}`;
        })}`,
      );
    const dismissAll = async () => {
      await win.evaluate(() => {
        for (const b of document.querySelectorAll<HTMLElement>('[data-testid="notice-place"] button'))
          if ((b.getAttribute('aria-label') ?? b.textContent).startsWith('Dismiss')) b.click();
      });
      await filmsOn(win, 500);
    };
    const drop = (n: number, name: string) =>
      dropFiles(
        win,
        win.getByTestId('playlist-items'),
        Array.from({ length: n }, (_, i) => write(`${name} ${String(i + 1)}.html`, '<p>Placeholder</p>')),
        { overlay: false },
      );
    await at('r2-open', 'the playlist opens', async () => {
      await press(win, node(PLAYLIST));
      await soon('its slides', () => there(slidesOf(win, KIRTAN)));
      await filmsOn(win, 600);
      await places('no message, no tool open');
    });
    await at('r2-one', 'one message, no tool open', async () => {
      await win.mouse.move(700, 500, { steps: 3 });
      await film(win, 'r2-one', 1100, () => drop(1, 'Placeholder page'), { every: 3 });
      await places('one message, no tool open');
      await shot(win, 'r2-one');
      await dismissAll();
    });
    await at('r2-stack', 'four messages, no tool open', async () => {
      await film(win, 'r2-stack', 1100, () => drop(4, 'Placeholder saved page'), { every: 3 });
      await places('four messages, no tool open');
      await shot(win, 'r2-stack');
      const b = await win.getByTestId('notice-place').boundingBox();
      if (b)
        await film(
          win,
          'r2-stack-opens',
          900,
          async () => {
            await win.mouse.move(b.x + b.width - 60, b.y + b.height / 2, { steps: 6 });
          },
          { every: 3 },
        );
      await places('four messages, the mouse on them');
      await shot(win, 'r2-stack-under-mouse');
      await win.mouse.move(700, 500, { steps: 3 });
      await dismissAll();
    });
    await at('r2-quiet', 'four messages, New screen set up closed', async () => {
      const x = win
        .getByTestId('notice-place')
        .getByRole('button', { name: /dismiss|close/iu })
        .first();
      if (await there(x)) await press(win, x);
      await filmsOn(win, 400);
      await drop(4, 'Placeholder other page');
      await filmsOn(win, 1100);
      await places('four messages, only Stage off beside them');
      await shot(win, 'r2-quiet');
      await dismissAll();
    });
    await at('r2-tool', 'four messages, Timers open', async () => {
      await press(win, win.getByTestId('tool-rail-timers'));
      await filmsOn(win, 500);
      await drop(4, 'Placeholder last page');
      await filmsOn(win, 1100);
      await places('four messages, Timers open');
      await shot(win, 'r2-tool');
      await dismissAll();
      await press(win, win.getByTestId('tool-rail-timers'));
      await filmsOn(win, 400);
    });
    for (const [id, name, end] of [
      ['r2-fly-foot', 'Placeholder hills', false],
      ['r2-fly-seen', 'Placeholder lamp', true],
    ] as const)
      await at(id, `a picture flies, its new row ${end ? 'in sight' : 'past the foot'}`, async () => {
        const lib = await openLib();
        await press(win, lib.getByRole('tab', { name: 'Media', exact: true }));
        await soon('Media', () => there(win.getByTestId('media-row')));
        if (end)
          await win
            .getByTestId('playlist-items')
            .getByTestId('playlist-item')
            .last()
            .scrollIntoViewIfNeeded();
        await press(win, win.getByTestId('media-row').filter({ hasText: name }));
        await soon('Add to playlist can be pressed', () => win.getByTestId('add-to-playlist').isEnabled());
        await filmsOn(win, 700);
        const before = await win.evaluate(() => (globalThis as Watch).ow?.pieces.length ?? 0);
        await film(
          win,
          id,
          1300,
          async (f) => {
            await press(win, win.getByTestId('add-to-playlist'));
            f.mark();
          },
          { every: 2 },
        );
        say(
          `flew: ${JSON.stringify(await win.evaluate((n) => (globalThis as Watch).ow?.pieces.slice(n) ?? [], before))}`,
        );
      });
    await at('r2-dust', 'a presentation goes as dust and comes back', async () => {
      const lib = await openLib();
      await press(win, lib.getByRole('tab', { name: 'Presentations', exact: true }));
      const row = win.getByTestId('presentation-row').filter({ hasText: 'Language test' });
      await row.first().scrollIntoViewIfNeeded({ timeout: 3000 });
      await filmsOn(win, 400);
      await press(win, row, { button: 'right' });
      await film(
        win,
        'r2-dust',
        1300,
        async (f) => {
          await press(win, win.getByRole('menuitem', { name: 'Delete…' }));
          f.mark();
        },
        { every: 3 },
      );
      say(`it asks: ${String(await win.getByRole('alertdialog').count())}`);
      const undo = win.getByTestId('undo-removal').getByRole('button', { name: /^Undo/u });
      await soon('Undo is in sight', () => there(undo));
      await film(
        win,
        'r2-gather',
        1200,
        async (f) => {
          await press(win, undo);
          f.mark();
        },
        { every: 3 },
      );
      await closeLib();
    });
    await at('r2-heart', 'the heart, scrolled to', async () => {
      await chooseMenuItem(app, 'appearance-window');
      await soon('Appearance opens', () => there(look));
      await filmsOn(win, 500);
      const heart = look.getByTestId('appearance-favourite');
      await heart.first().scrollIntoViewIfNeeded({ timeout: 3000 });
      await filmsOn(win, 400);
      await film(
        win,
        'r2-heart',
        900,
        async (f) => {
          await press(win, heart);
          f.mark();
        },
        { every: 2, big: true },
      );
      ok(
        'starred',
        (await heart.first().getAttribute('aria-pressed')) === 'true',
        (await heart.first().getAttribute('aria-pressed')) ?? 'no word',
      );
      await shot(win, 'r2-heart');
      await win.keyboard.press('Escape');
      await filmsOn(win, 400);
    });
    await at('r2-sunrise', 'Palace Sunrise’s light', async () => {
      await colour('s75');
      await film(win, 'r2-sunrise', 4500, () => Promise.resolve(), { every: 20 });
    });
    await at('r2-messages', 'Messages at 1280 x 720', async () => {
      await colour('s79');
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().includes('index.html'))
          ?.setContentSize(1280, 720);
      });
      await filmsOn(win, 700);
      await press(win, slidesOf(win, KIRTAN).first());
      await filmsOn(win, 500);
      await press(win, win.getByTestId('tool-rail-messages'));
      const row = win.getByTestId('message-row').first();
      await soon('Messages opens', () => there(row));
      await filmsOn(win, 400);
      await shot(win, 'r2-messages-as-it-opens');
      const show = row.getByRole('button', { name: 'Show', exact: true });
      const field = row.getByRole('textbox').first();
      await field.scrollIntoViewIfNeeded({ timeout: 3000 });
      await filmsOn(win, 200);
      await press(win, field);
      await win.keyboard.type('PLACE 1', { delay: 20 });
      await show.scrollIntoViewIfNeeded({ timeout: 3000 });
      await filmsOn(win, 200);
      await press(win, show);
      await soon('it is up', async () => (await row.getAttribute('data-shown')) === 'true');
      await filmsOn(win, 500);
      await shot(win, 'r2-messages-up');
      if (hall) await shot(hall, 'r2-message-hall');
      const off = row.getByRole('button', { name: 'Take off', exact: true });
      await off.scrollIntoViewIfNeeded({ timeout: 3000 });
      await press(win, off);
      await soon('it is off', async () => (await row.getAttribute('data-shown')) !== 'true');
      await clearAll();
    });
    /* ---- the mends of the walk's 3 and 7: the edges of what comes, and Simple Mode's foot ---- */
    for (const [id, tone, tall] of [
      ['m3-s12', 's12', 900],
      ['m3-s76', 's76', 720],
    ] as const)
      await at(id, `turning to Simple Mode and back, ${tone}`, async () => {
        if (tone !== 's12') await colour(tone);
        await app.evaluate(
          ({ BrowserWindow }, [wide, high]) => {
            BrowserWindow.getAllWindows()
              .find((w) => w.webContents.getURL().includes('index.html'))
              ?.setContentSize(wide, high);
          },
          [tall === 900 ? 1440 : 1280, tall] as const,
        );
        await filmsOn(win, 500);
        // Every face laid behind a panel or a sheet: whose it is, and the edge it draws.
        await win.evaluate(() => {
          const seen = ((globalThis as { faces31?: string[] }).faces31 = [] as string[]);
          new MutationObserver((records) => {
            for (const node of records.flatMap((r) => [...r.addedNodes]))
              if (node instanceof HTMLElement && node.dataset['operatorMotionPaint'] === 'face')
                seen.push(
                  `${node.parentElement?.dataset['testid'] ?? node.parentElement?.dataset['toolBody'] ?? node.parentElement?.tagName ?? ''}: ${getComputedStyle(node).borderTopColor}`,
                );
          }).observe(document.body, { subtree: true, childList: true });
        });
        await film(
          win,
          `${id}-simple`,
          900,
          async (f) => {
            await press(win, mode('Simple'), { twice: true });
            f.mark();
          },
          { every: 2 },
        );
        await filmsOn(win, 300);
        await shot(win, `${id}-simple`);
        await film(
          win,
          `${id}-pro`,
          900,
          async (f) => {
            await press(win, mode('Pro'), { twice: true });
            f.mark();
          },
          { every: 2 },
        );
        await film(
          win,
          `${id}-library`,
          700,
          async (f) => {
            await openLib();
            f.mark();
          },
          { every: 2 },
        );
        await shot(win, `${id}-library`);
        await closeLib();
        say(
          `faces: ${JSON.stringify(await win.evaluate(() => (globalThis as { faces31?: string[] }).faces31))}`,
        );
        if (tone === 's76') {
          await chooseMenuItem(app, 'appearance-window');
          await soon('Appearance opens', () => there(look));
          const copy = look.getByTestId('appearance-copy');
          await copy.scrollIntoViewIfNeeded({ timeout: 3000 });
          await filmsOn(win, 400);
          await shot(win, `${id}-copy`, copy);
          say(`the copy button: ${await copy.innerText()} | ${JSON.stringify(await copy.boundingBox())}`);
          await win.keyboard.press('Escape');
        }
      });
    /* ---- the last walk before the owner's: his first minutes, as his copy starts ---- */
    const after = (name: string) => {
      const n = readdirSync(join(OUT, 'films', name)).filter((f) => f.startsWith('b-')).length;
      ok(`film ${name} has its movement`, n > 8, `${String(n)} frames after the press`);
      return n > 8;
    };
    const pressed = async () =>
      say(
        `clicks heard: ${await win.evaluate((s) => (globalThis as Watch).ow?.presses.filter((p) => p.startsWith(`${s}|`)).join(' ; ') ?? 'none', step)}`,
      );
    const turn = async (name: string) => {
      for (const go of ['a', 'b']) {
        const simple = `${name}-simple-${go}`;
        await film(
          win,
          simple,
          1200,
          async (f) => {
            await press(win, mode('Simple'), { twice: true });
            f.mark();
            await soon('Simple Mode', () => there(win.getByTestId('simple-mode')));
          },
          { every: 2 },
        );
        await filmsOn(win, 300);
        await shot(win, simple);
        const back = `${name}-pro-${go}`;
        await film(
          win,
          back,
          1200,
          async (f) => {
            await press(win, mode('Pro'), { twice: true });
            f.mark();
            await soon('Pro Mode', async () => !(await there(win.getByTestId('simple-mode'))));
          },
          { every: 2 },
        );
        await filmsOn(win, 300);
        await shot(win, back);
        if (after(simple) && after(back)) break;
      }
      await left(win);
    };
    const state = async () => {
      const { state: s } = await engine();
      return `slide ${String(s.live.slideIndex)}, layer ${s.layers.slide === null ? 'none' : 'up'}, black ${String(s.blackout)}`;
    };
    await at('w-turn-s12', 'to Simple Mode and back, s12', () => turn('w-s12'));
    await at('w-open', 'a playlist opens', async () => {
      await film(
        win,
        'w-open',
        900,
        async (f) => {
          f.mark();
          await press(win, node(PLAYLIST));
          await soon('its slides', () => there(slidesOf(win, KIRTAN)));
        },
        { every: 3 },
      );
      await shot(win, 'w-open');
    });
    await at('w-slide', 'a slide, Next and Back', async () => {
      const index = async () => (await engine()).state.live.slideIndex;
      await film(
        win,
        'w-slide',
        700,
        async (f) => {
          f.mark();
          await press(win, slidesOf(win, KIRTAN).first());
          await soon('the slide is live', async () => (await index()) === 0);
        },
        { every: 3 },
      );
      await shot(win, 'w-slide-up');
      if (hall) await shot(hall, 'w-hall-slide');
      await press(win, win.getByTestId('show-next'));
      await soon('Next', async () => (await index()) === 1);
      await filmsOn(win, 500);
      await press(win, win.getByTestId('show-next'));
      await soon('Next again', async () => (await index()) === 2);
      await filmsOn(win, 500);
      await shot(win, 'w-next');
      await press(win, win.getByTestId('show-back'));
      await soon('Back', async () => (await index()) === 1);
      await filmsOn(win, 500);
      await shot(win, 'w-back');
      if (hall) await shot(hall, 'w-hall-back');
    });
    await at('w-notice', 'a message comes, and a double click on its Dismiss', async () => {
      await film(win, 'w-notice', 900, () => drop(1, 'Placeholder page'), { every: 3 });
      await places('it is there');
      await shot(win, 'w-notice');
      const cards = win.locator('[data-testid="notice-place"] [data-notice-card]').filter({ hasText: /\S/u });
      const before = await cards.count();
      const dismiss = win.getByTestId('notice-place').getByRole('button', { name: 'Dismiss import notice' });
      await soon('its Dismiss', () => there(dismiss));
      await film(
        win,
        'w-notice-goes',
        900,
        async (f) => {
          f.mark();
          await press(win, dismiss, { twice: true });
        },
        { every: 3 },
      );
      ok(
        'one went, and only one',
        (await cards.count()) === before - 1,
        `${String(before)} to ${String(await cards.count())}`,
      );
      await places('after the double click');
      await shot(win, 'w-notice-gone');
      await pressed();
      say(await state());
    });
    await at('w-message', 'a message on the hall, and off', async () => {
      await press(win, win.getByTestId('tool-rail-messages'));
      const row = win.getByTestId('message-row').first();
      await soon('Messages opens', () => there(row));
      await filmsOn(win, 500);
      await shot(win, 'w-messages-open');
      await slotRoom();
      await press(win, row.getByRole('textbox').first());
      await win.keyboard.type('PLACE 1', { delay: 20 });
      const shown = async () => (await row.getAttribute('data-shown')) === 'true';
      await press(win, row.getByRole('button', { name: 'Show', exact: true }));
      await soon('it is up', shown);
      await filmsOn(win, 500);
      await shot(win, 'w-message-up');
      if (hall) await shot(hall, 'w-hall-message');
      await press(win, row.getByRole('button', { name: 'Take off', exact: true }), { twice: true });
      await filmsOn(win, 700);
      say(`after a double click on Take off it is ${(await shown()) ? 'UP' : 'off'}`);
      await pressed();
      if (await shown()) await press(win, row.getByRole('button', { name: 'Take off', exact: true }));
      await press(win, win.getByTestId('tool-rail-messages'));
      await soon('Messages shuts', async () => !(await there(row)));
    });
    await at('w-first', 'the first row of the playlist goes, and Undo', async () => {
      const items = win.getByTestId('open-playlist').getByTestId('playlist-item');
      const n = await items.count();
      const first = await items.first().innerText();
      await press(win, items.first(), { button: 'right' });
      const remove = win.getByRole('menuitem', { name: /^Remove from playlist/u });
      await soon('its menu', () => there(remove));
      await shot(win, 'w-first-menu');
      await film(
        win,
        'w-first-goes',
        1200,
        async (f) => {
          f.mark();
          await press(win, remove);
        },
        { every: 2 },
      );
      ok('one row fewer', (await items.count()) === n - 1, `${String(n)} to ${String(await items.count())}`);
      await shot(win, 'w-first-gone');
      const undo = win.getByTestId('undo-removal').getByRole('button', { name: /^Undo/u });
      await soon('Undo is in sight', () => there(undo));
      await film(
        win,
        'w-first-back',
        1200,
        async (f) => {
          f.mark();
          await press(win, undo);
        },
        { every: 2 },
      );
      ok('it is back, first', (await items.count()) === n && (await items.first().innerText()) === first);
      await shot(win, 'w-first-back');
      await left(win);
    });
    await at('w-lib', 'the Library, its first row goes, Undo, and it shuts', async () => {
      await film(
        win,
        'w-lib-opens',
        800,
        async (f) => {
          f.mark();
          await openLib();
        },
        { every: 2 },
      );
      const lib = win.getByTestId('library-sheet');
      await press(win, lib.getByRole('tab', { name: 'Presentations', exact: true }));
      const rows = win.getByTestId('presentation-row');
      await soon('its rows', () => there(rows));
      await filmsOn(win, 500);
      await shot(win, 'w-lib');
      const n = await rows.count();
      const first = await rows.first().innerText();
      await press(win, rows.first());
      await filmsOn(win, 500);
      await press(win, rows.first(), { button: 'right' });
      await soon('its menu', () => there(win.getByRole('menuitem', { name: 'Delete…' })));
      const yes = win.getByRole('alertdialog').getByRole('button', { name: /^Delete/u });
      await film(
        win,
        'w-lib-goes',
        1300,
        async (f) => {
          f.mark();
          await press(win, win.getByRole('menuitem', { name: 'Delete…' }));
          await filmsOn(win, 450);
          if (await there(yes)) {
            say('it asks first');
            await shot(win, 'w-lib-asks');
            f.mark();
            await press(win, yes);
          }
        },
        { every: 2 },
      );
      ok('one row fewer', (await rows.count()) === n - 1, `${String(n)} to ${String(await rows.count())}`);
      await shot(win, 'w-lib-gone');
      const undo = win.getByTestId('undo-removal').getByRole('button', { name: /^Undo/u });
      await soon('Undo is in sight', () => there(undo));
      await film(
        win,
        'w-lib-back',
        1200,
        async (f) => {
          f.mark();
          await press(win, undo);
        },
        { every: 2 },
      );
      ok(
        'it is back',
        (await rows.count()) === n,
        (await rows.first().innerText()) === first ? 'first' : 'not first',
      );
      await shot(win, 'w-lib-back');
      await film(
        win,
        'w-lib-shuts',
        700,
        async (f) => {
          f.mark();
          await closeLib();
        },
        { every: 2 },
      );
      await shot(win, 'w-lib-shut');
      await left(win);
    });
    await at('w-menu', 'menus pressed twice', async () => {
      const menu = win.getByRole('menu');
      const twice = async (name: string, opener: Locator) => {
        await press(win, opener);
        await soon(`${name} opens`, () => there(menu), 1500);
        await filmsOn(win, 350);
        await shot(win, `w-menu-${name.replace(/\W+/gu, '-')}`);
        await press(win, opener);
        await filmsOn(win, 450);
        ok(`${name} shuts at the second press`, (await menu.count()) === 0);
        await press(win, opener);
        await soon(`${name} opens again`, () => there(menu), 1500);
        await win.keyboard.press('Escape');
        await soon(`${name} shuts by Esc`, async () => (await menu.count()) === 0, 1500);
        await filmsOn(win, 250);
      };
      await twice('New', win.getByRole('button', { name: 'New playlist or folder' }));
      const line = win
        .getByTestId('playlist-tree')
        .locator('li')
        .filter({ has: node('Placeholder mandal') })
        .last();
      await line.hover();
      await twice('playlist-More', line.locator('button[aria-label^="More for "]'));
      const more = win.getByTestId('open-playlist').locator('button[aria-haspopup="menu"]').last();
      if (await there(more).catch(() => false)) await twice('open-playlist-More', more);
    });
    await at('w-clear', 'Clear all', async () => {
      await press(win, slidesOf(win, KIRTAN).nth(1));
      await filmsOn(win, 600);
      say(await state());
      await film(
        win,
        'w-clear',
        900,
        async (f) => {
          f.mark();
          await press(win, win.locator('[data-bar-room="clear-all"] button:not([aria-hidden="true"])'));
        },
        { every: 3 },
      );
      ok('nothing is on', (await engine()).state.layers.slide === null, await state());
      await shot(win, 'w-cleared');
      if (hall) await shot(hall, 'w-hall-cleared');
    });
    /* ---- a timer's animation: chosen, looked at, and up in the hall to its end ---- */
    const TIMER = 'Placeholder minute';
    const timerRow = win.getByTestId('timers').getByTestId('timer-row').filter({ hasText: TIMER });
    /** A button of a timer's row, brought into sight first, as a hand does. */
    const pressRow = async (row: Locator, which: (row: Locator) => Locator) => {
      await which(row).scrollIntoViewIfNeeded({ timeout: 3000 });
      await filmsOn(win, 60);
      await press(win, which(row));
    };
    const openTimers = async () => {
      if (!(await there(win.getByTestId('timers')))) await press(win, win.getByTestId('tool-rail-timers'));
      await soon('Timers opens', () => there(win.getByTestId('timers')));
      if ((await timerRow.count()) === 0) {
        const made = await win.evaluate(
          (name) =>
            (globalThis as PageGlobals).drashti.timers.create({
              name,
              kind: 'countdown',
              durationMs: 60_000,
              targetTime: null,
              allowsOverrun: false,
            }),
          TIMER,
        );
        ok('a timer of one minute', made.ok);
      }
      await soon('its row', () => there(timerRow));
      await timerRow.scrollIntoViewIfNeeded({ timeout: 3000 });
      await filmsOn(win, 400);
    };
    await at('w-timer-look', 'how a timer looks for the audience', async () => {
      await openTimers();
      await shot(win, 'w-timers');
      await slotRoom();
      const dialog = win.getByTestId('timer-look');
      await film(
        win,
        'w-timer-opens',
        900,
        async (f) => {
          await pressRow(timerRow, (r) => r.getByRole('button', { name: 'How it looks for the audience…' }));
          f.mark();
          await soon('its window', () => there(dialog));
        },
        { every: 3 },
      );
      await shot(win, 'w-timer-look');
      const card = (name: string) => dialog.getByTestId(`timer-digits-${name}`);
      await press(win, card('mandir'));
      ok('Mandir is chosen', (await card('mandir').getAttribute('aria-checked')) === 'true');
      await filmsOn(win, 900);
      await shot(win, 'w-timer-mandir');
      for (const name of ['volcano', 'lotus']) {
        await film(
          win,
          `w-timer-${name}`,
          2500,
          async (f) => {
            await point(win, card(name));
            f.mark();
            await soon(
              `${name} plays`,
              async () => (await card(name).getAttribute('data-playing')) === 'true',
            );
          },
          { every: 6 },
        );
        await shot(win, `w-timer-${name}`);
      }
      await dialog.getByRole('combobox', { name: 'At zero' }).selectOption({ label: 'It goes by itself' });
      ok('Mandir is still the one', (await card('mandir').getAttribute('aria-checked')) === 'true');
      const end = dialog.getByTestId('timer-look-end');
      const from = Date.now();
      await film(
        win,
        'w-timer-end',
        900,
        async (f) => {
          await press(win, end);
          f.mark();
          await soon('it can be stopped', async () => (await end.innerText()).includes('Stop'));
          await soon(
            'its end is over by itself',
            async () => (await end.innerText()).includes('See how'),
            20_000,
          );
        },
        { every: 10 },
      );
      say(`its end took ${String(Date.now() - from)} ms`);
      await shot(win, 'w-timer-end-over');
      await press(win, dialog.getByRole('button', { name: 'Save' }));
      await soon('it is saved and shuts', async () => !(await there(dialog)));
      await filmsOn(win, 400);
      await left(win);
    });
    await at('w-timer-hall', 'the timer up in the hall, a slide under it, and one in its end', async () => {
      if (!hall) throw new Error('no hall');
      const SHORT = 'Placeholder short';
      if (!(await there(slidesOf(win, KIRTAN)))) await press(win, node(PLAYLIST));
      await openTimers();
      const rowOf = (name: string) =>
        win.getByTestId('timers').getByTestId('timer-row').filter({ hasText: name });
      // A second one in the same look, short: its end is met without another minute.
      await win.evaluate(
        async ([from, name]) => {
          const d = (globalThis as PageGlobals).drashti;
          const look = (await d.engine.snapshot()).state.timers.find((t) => t.name === from)?.look;
          await d.timers.create({
            name: name ?? '',
            kind: 'countdown',
            durationMs: 14_000,
            targetTime: null,
            allowsOverrun: false,
            ...(look ? { look } : {}),
          });
        },
        [TIMER, SHORT],
      );
      const up = hall.locator('[data-layer="timer"]');
      const layers = async () => (await engine()).state.layers;
      const timerUp = async () => ((await layers()).timer ?? null) !== null;
      const second = async (name: string) =>
        Number((await rowOf(name).getByTestId('timer-value').innerText()).split(':').at(-1));
      const words = async () => (await hall.locator('[data-element]').allInnerTexts()).join('|');
      const send = async (name: string, nth: number, ms: number) => {
        const before = await words();
        await film(
          hall,
          name,
          ms,
          async (f) => {
            await press(win, slidesOf(win, KIRTAN).nth(nth));
            f.mark();
            await soon('the slide is in the hall', async () => (await words()) !== before);
          },
          { every: 1 },
        );
      };

      await pressRow(timerRow, (r) => r.getByRole('button', { name: 'Start' }));
      await film(
        hall,
        'w-timer-up',
        1500,
        async (f) => {
          await pressRow(timerRow, (r) => r.getByRole('button', { name: 'Show for the audience' }));
          f.mark();
          await soon('it is up in the hall', () => there(up));
        },
        { every: 4 },
      );
      await shot(hall, 'w-hall-timer');
      await shot(win, 'w-timer-live');
      await soon(
        'its last ten seconds',
        async () => (await second(TIMER)) <= 10 && (await second(TIMER)) > 0,
        62_000,
      );
      await send('w-timer-under', 1, 700);
      ok('the timer still lies over the new slide', await timerUp(), `${String(await second(TIMER))} s left`);
      await shot(hall, 'w-hall-timer-over');
      await film(
        hall,
        'w-timer-hide',
        800,
        async (f) => {
          await pressRow(timerRow, (r) => r.getByRole('button', { name: 'Hide', exact: true }));
          f.mark();
          await soon('Hide takes it off', async () => !(await timerUp()));
        },
        { every: 1 },
      );
      say(`hidden with ${String(await second(TIMER))} s left; ${await state()}`);
      ok('nothing of it is left in the hall', (await up.count()) === 0);
      await shot(hall, 'w-hall-timer-hidden');

      // Its end, and a slide in it.
      await pressRow(rowOf(SHORT), (r) => r.getByRole('button', { name: 'Start' }));
      await pressRow(rowOf(SHORT), (r) => r.getByRole('button', { name: 'Show for the audience' }));
      await soon('the short one is up', timerUp);
      await soon('it goes by itself at zero', async () => !(await timerUp()), 20_000);
      ok('its end plays on', (await up.count()) > 0);
      await send('w-timer-end-slide', 2, 1500);
      ok('its end gave way to the slide', (await up.count()) === 0);
      await shot(hall, 'w-hall-end-slide');
      say(await state());

      // Its end with nothing sent into it.
      await pressRow(rowOf(SHORT), (r) => r.getByRole('button', { name: 'Reset' }));
      await pressRow(rowOf(SHORT), (r) => r.getByRole('button', { name: 'Start' }));
      await pressRow(rowOf(SHORT), (r) => r.getByRole('button', { name: 'Show for the audience' }));
      await soon('the short one is up again', timerUp);
      await soon('its last three seconds', async () => (await second(SHORT)) <= 3, 20_000);
      await film(hall, 'w-timer-end-alone', 7000, () => Promise.resolve(), { every: 8 });
      ok('its end is over', (await up.count()) === 0);
      await shot(hall, 'w-hall-end-over');

      await pressRow(timerRow, (r) => r.getByRole('button', { name: 'Reset' }));
      await pressRow(timerRow, (r) => r.getByRole('button', { name: 'Start' }));
      await pressRow(timerRow, (r) => r.getByRole('button', { name: 'Show for the audience' }));
      await soon('the minute is up again', timerUp);
      await filmsOn(win, 900);
      await film(
        hall,
        'w-timer-clear',
        900,
        async (f) => {
          await press(win, win.locator('[data-bar-room="clear-all"] button:not([aria-hidden="true"])'));
          f.mark();
          await soon('Clear all takes both away', async () => {
            const l = await layers();
            return l.slide === null && (l.timer ?? null) === null;
          });
        },
        { every: 2 },
      );
      ok('nothing of the timer is left in the hall', (await up.count()) === 0);
      await shot(hall, 'w-hall-timer-cleared');
      await pressRow(timerRow, (r) => r.getByRole('button', { name: 'Reset' }));
      await soon('Reset: one minute again', async () =>
        (await timerRow.getByTestId('timer-value').innerText()).includes('1:00'),
      );
      await filmsOn(win, 300);
      await shot(win, 'w-timer-reset');
      await left(win);
      await left(hall);
    });
    await at('w-turn-s76', 'to Simple Mode and back, s76', async () => {
      await colour('s76');
      await filmsOn(win, 700);
      await turn('w-s76');
    });
    /* ---- the mends of the last walk's 2 and 3, and whose the line at the Library's edge was ---- */
    const topBar = (name: string) =>
      win
        .evaluate(() => {
          const wide = (what: string) =>
            Math.round(document.querySelector(what)?.getBoundingClientRect().width ?? 0);
          const states = document.querySelector<HTMLElement>('[data-header-states]');
          const own = states?.style.width ?? '';
          const has = wide('[data-header-states]');
          if (states) states.style.width = 'max-content';
          const full = wide('[data-header-states]');
          if (states) states.style.width = own;
          return {
            words: document.querySelector('[data-header]')?.hasAttribute('data-header-words-fit') ?? false,
            says: document.querySelector('[data-testid="live-text"]')?.textContent ?? '',
            has,
            full,
            group: wide('[data-top-group]'),
            pip: wide('[data-top-pip]'),
          };
        })
        .then((bar) => {
          say(`${name}: ${JSON.stringify(bar)}`);
          return bar;
        });
    await at('n-top', 'the top bar has its words back after Simple Mode', async () => {
      await topBar('a slide is up');
      await press(win, win.locator('[data-bar-room="clear-all"] button:not([aria-hidden="true"])'));
      await filmsOn(win, 900);
      const was = await topBar('cleared');
      await press(win, mode('Simple'), { twice: true });
      await soon('Simple Mode', () => there(win.getByTestId('simple-mode')));
      await filmsOn(win, 1200);
      await film(
        win,
        'n-top',
        900,
        async (f) => {
          f.mark();
          await press(win, mode('Pro'), { twice: true });
          await soon('Pro Mode', async () => !(await there(win.getByTestId('simple-mode'))));
        },
        { every: 2 },
      );
      const is = await topBar('back in Pro Mode');
      ok('its words are as they were', is.words === was.words && is.says === was.says);
      await shot(win, 'n-top');
      for (const wide of [1439, 1440]) {
        await app.evaluate(({ BrowserWindow }, w) => {
          const own = BrowserWindow.getAllWindows().find((b) =>
            b.webContents.getURL().includes('index.html'),
          );
          own?.setContentSize(w, own.getContentSize()[1] ?? 831);
        }, wide);
        await filmsOn(win, 500);
        await topBar(`${String(wide)} px wide`);
      }
    });
    await at('n-mark', 'a double click marks no words', async () => {
      const marked = async (name: string) => {
        const words = await win.evaluate(() => getSelection()?.toString() ?? '');
        ok(`${name}: no words marked`, words.trim() === '', JSON.stringify(words));
        await win.evaluate(() => getSelection()?.removeAllRanges());
      };
      await press(win, win.getByTestId('tool-rail-messages'));
      const row = win.getByTestId('message-row').first();
      await soon('Messages opens', () => there(row));
      await filmsOn(win, 600);
      const field = row.getByRole('textbox').first();
      await press(win, field);
      await win.keyboard.type('PLACE 1', { delay: 20 });
      await press(win, row.getByRole('button', { name: 'Show', exact: true }));
      await soon('it is up', async () => (await row.getAttribute('data-shown')) === 'true');
      await filmsOn(win, 400);
      await press(win, row.getByRole('button', { name: 'Take off', exact: true }), { twice: true });
      await filmsOn(win, 500);
      ok('it is off', (await row.getAttribute('data-shown')) !== 'true');
      await marked('Take off');
      await shot(win, 'n-mark');
      const cards = win.getByTestId('status-cards');
      await press(win, cards.getByText('Stage off'), { twice: true });
      await marked('the words Stage off themselves');
      await press(win, field, { twice: true });
      ok(
        'a word in the field is still marked by a double click',
        await field.evaluate((el: HTMLInputElement) => (el.selectionEnd ?? 0) > (el.selectionStart ?? 0)),
      );
      await press(win, win.getByTestId('tool-rail-messages'));
    });
    await at('n-line', 'whose the line at the Library’s edge is', async () => {
      await openLib();
      await press(win, win.getByTestId('library-tab-presentations'));
      const rows = win.getByTestId('presentation-row');
      await soon('its rows', () => there(rows));
      await filmsOn(win, 400);
      await press(win, rows.first(), { button: 'right' });
      const item = win.getByRole('menuitem', { name: 'Delete…' });
      await soon('its menu', () => there(item));
      const p = await press(win, item);
      await filmsOn(win, 1500);
      const under = () =>
        win.evaluate(({ x, y }) => {
          const on = document.elementFromPoint(x, y);
          const line = document.querySelector('.splitter-column-target > span');
          const has = document.activeElement;
          return `at ${String(Math.round(x))}: ${on?.getAttribute('class')?.slice(0, 40) ?? ''}; the divider under the mouse: ${String(document.querySelector('.splitter-column-target')?.matches(':hover'))}, its line ${line ? getComputedStyle(line).backgroundColor : 'none'}; the keyboard is on ${has?.tagName ?? ''} ${has?.getAttribute('data-testid') ?? ''}`;
        }, p);
      say(`the mouse where the menu was, ${await under()}`);
      await shot(win, 'n-line-under-mouse');
      await win.mouse.move(700, 500, { steps: 3 });
      await filmsOn(win, 400);
      say(`the mouse away, ${await under()}`);
      await shot(win, 'n-line-away');
      await closeLib();
    });
    await at('n-next', 'the keyboard goes to the next row after a delete in the Library', async () => {
      await importAndGetIds(win, songs(9, 'Placeholder next'));
      await openLib();
      await press(win, win.getByTestId('library-tab-presentations'));
      const rows = win.getByTestId('presentation-row');
      const names = () =>
        rows.evaluateAll((all) => all.map((el) => el.querySelector('span')?.innerText.split('\n')[0] ?? ''));
      await soon('the new ones are there', async () => (await names()).some((n) => n.includes('next 009')));
      await filmsOn(win, 500);
      const at0 = await names();
      const has = async (what: string, name: string | undefined) => {
        const is = await win.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          const s = el ? getComputedStyle(el) : null;
          return {
            on: `${el?.tagName ?? ''} ${el?.dataset['testid'] ?? ''}`,
            name:
              el?.dataset['testid'] === 'presentation-row'
                ? (el.querySelector('span')?.innerText.split('\n')[0] ?? '')
                : '',
            ring: el?.matches(':focus-visible') ?? false,
            line: `${s?.outlineStyle ?? ''} ${s?.outlineWidth ?? ''} ${s?.outlineColor ?? ''}`,
          };
        });
        ok(`${what}: the keyboard is on ${name ?? 'a row'}`, is.name === name, JSON.stringify(is));
        ok(`${what}: its ring is drawn`, is.ring);
      };
      /** One press of Delete takes `name` and nothing else. */
      const key = async (what: string, name: string) => {
        const was = await names();
        await win.keyboard.press('Delete');
        await filmsOn(win, 1200);
        const now = await names();
        const went = was.filter((n) => !now.includes(n));
        ok(`${what}: Delete took ${name} alone`, went.length === 1 && went[0] === name, went.join(' | '));
      };
      const byMouse = async (name: string) => {
        const row = rows.filter({ hasText: name });
        await press(win, row, { button: 'right' });
        const item = win.getByRole('menuitem', { name: 'Delete…' });
        await soon('its menu', () => there(item));
        await press(win, item);
        await soon(`${name} is gone`, async () => (await row.count()) === 0);
        await filmsOn(win, 700);
      };
      const n = (i: number) => at0.find((name) => name.includes(`next 00${String(i)}`)) ?? '';
      const row = (i: number) => rows.filter({ hasText: `Placeholder next 00${String(i)}` });
      await byMouse('Placeholder next 002');
      await has('by the mouse', n(3));
      await shot(win, 'n-next-mouse');
      await key('by the key', n(3));
      await has('by the key', n(4));
      await shot(win, 'n-next-key');
      // The next one Cmd-clicked in and out again: the first Delete takes the other, the second that one.
      const more = process.platform === 'darwin' ? 'Meta' : 'Control';
      await press(win, row(5));
      await win.keyboard.down(more);
      await press(win, row(6));
      await filmsOn(win, 300);
      await press(win, row(6));
      await win.keyboard.up(more);
      await filmsOn(win, 300);
      await key('in and out', n(5));
      await has('in and out', n(6));
      await shot(win, 'n-next-in-and-out');
      await key('in and out again', n(6));
      // A right click on a row, its menu let go by a click beside it: Delete is still the chosen one's.
      await press(win, row(1));
      await filmsOn(win, 300);
      await press(win, row(7), { button: 'right' });
      await soon('its menu', () => there(win.getByRole('menuitem', { name: 'Delete…' })));
      const tools = await win.getByTestId('library-tools').boundingBox();
      if (!tools) throw new Error('nowhere beside it to click');
      await win.mouse.click(tools.x + tools.width - 4, tools.y + tools.height - 3);
      await filmsOn(win, 400);
      const was7 = await names();
      await win.keyboard.press('Delete');
      await filmsOn(win, 1200);
      const now7 = await names();
      const went7 = was7.filter((name) => !now7.includes(name));
      // The chosen one, or nothing when the keyboard is no longer in the list: never the one right-clicked.
      ok(
        'a right click let go: never the one it was on',
        went7.every((name) => name === n(1)),
        went7.join(' | ') || 'nothing went',
      );
      // A box over two rows, from beside them.
      // In the middle of the list: at its foot a box scrolls it and takes more, as it should.
      await row(7).evaluate((el) => {
        el.scrollIntoView({ block: 'center' });
      });
      await filmsOn(win, 200);
      const list = await win.getByTestId('presentation-list').boundingBox();
      const top = await row(7).boundingBox();
      const foot = await row(8).boundingBox();
      if (!list || !top || !foot) throw new Error('no rows to draw a box over');
      await win.mouse.move(list.x + 3, top.y + 6);
      await win.mouse.down();
      await win.mouse.move(list.x + 60, foot.y + foot.height / 2, { steps: 6 });
      await filmsOn(win, 200);
      await win.mouse.up();
      await filmsOn(win, 300);
      await shot(win, 'n-next-box');
      await win.keyboard.press('Delete');
      await filmsOn(win, 1200);
      const kept = await names();
      ok('the box: its two went', !kept.includes(n(7)) && !kept.includes(n(8)), kept.join(' | '));
      await has('the box', n(9));
      await shot(win, 'n-next-box-gone');
      const last = kept.at(-1) ?? '';
      const before = kept.at(-2);
      await byMouse(last);
      await has('the last one', before);
      await shot(win, 'n-next-last');
      const undo = win.getByTestId('undo-removal').getByRole('button', { name: /^Undo/u });
      for (let i = 0; i < 7 && (await rows.count()) < at0.length; i++) {
        const n = await rows.count();
        await press(win, undo);
        await soon('Undo brings back what went', async () => (await rows.count()) > n);
        await filmsOn(win, 500);
      }
      ok('all are back, in order', JSON.stringify(await names()) === JSON.stringify(at0));
      await shot(win, 'n-next-back');
      // Media: the only chosen file Cmd-clicked out, then Delete.
      await press(win, win.getByTestId('library-tab-media'));
      const media = win.getByTestId('media-item');
      await soon('its files', () => there(media));
      await filmsOn(win, 500);
      const files0 = await media.count();
      await press(win, media.first());
      await win.keyboard.down(more);
      await press(win, media.first());
      await win.keyboard.up(more);
      await filmsOn(win, 300);
      await win.keyboard.press('Delete');
      await filmsOn(win, 900);
      ok(
        'Media: nothing is chosen, and Delete takes nothing',
        (await media.count()) === files0 && !(await there(win.getByRole('alertdialog'))),
        `${String(files0)} to ${String(await media.count())}`,
      );
      await press(win, win.getByTestId('library-tab-presentations'));
      await closeLib();
    });
    await at('r2-simple', 'Simple Mode at 1280 x 720 in White Royale', async () => {
      await film(
        win,
        'r2-cube',
        1100,
        async (f) => {
          await press(win, mode('Simple'), { twice: true });
          f.mark();
          await soon('Simple Mode', () => there(win.getByTestId('simple-mode')));
        },
        { every: 2 },
      );
      await press(win, slidesOf(win, KIRTAN).first());
      await filmsOn(win, 700);
      await shot(win, 'r2-simple-s79');
    });
    await at('08', 'a new colour spreads from its card', async () => {
      await film(win, '34-appearance-opens', 500, () => chooseMenuItem(app, 'appearance-window'), {
        every: 3,
      });
      await soon('Appearance opens', () => there(look));
      await shot(win, '08-appearance-s12');
      const card = look.locator('[data-choice="s76"]').first();
      await card.scrollIntoViewIfNeeded();
      await filmsOn(win, 250);
      await film(
        win,
        '08-colour',
        1300,
        async (f) => {
          await press(win, card);
          f.mark();
        },
        { every: 3 },
      );
      ok('it is Black Royale', (await win.locator('html').getAttribute('data-appearance')) === 's76');
      await shot(win, '08-appearance-s76');
      await left(win);
    });
    await at('32', 'the heart', async () => {
      const heart = look.getByTestId('appearance-favourite');
      await placeOf(heart);
      await filmsOn(win, 250);
      await film(
        win,
        '32-heart',
        800,
        async (f) => {
          await press(win, heart);
          f.mark();
        },
        { every: 3, big: true },
      );
      ok('starred', (await heart.getAttribute('aria-pressed')) === 'true');
      await left(win);
    });
    await at('37', 'spring at a list’s end', async () => {
      await point(win, look.getByTestId('appearance-choice').last());
      await filmsOn(win, 100);
      await film(
        win,
        '37-spring',
        900,
        async () => {
          for (let i = 0; i < 14; i++) {
            await win.mouse.wheel(0, 60);
            await filmsOn(win, 12);
          }
        },
        { every: 3 },
      );
      await win.keyboard.press('Escape');
      await soon('Appearance closes', async () => !(await there(look)));
    });

    /* ---- 9, 19, 23, 24, 27, 28, 31, 34, 35, 36: the Library ---- */
    await at('19', 'the Library, its search light, clearing the search', async () => {
      if (!(await there(win.getByTestId('open-playlist')))) await press(win, node(PLAYLIST));
      await film(
        win,
        '35-library-opens',
        700,
        async (f) => {
          await point(win, win.getByTestId('library-button'));
          f.mark();
          await openLib();
        },
        { every: 3 },
      );
      await shot(win, '19-library-s76');
      const search = win.getByTestId('library-search');
      await film(
        win,
        '19-search-light',
        1000,
        async (f) => {
          await press(win, search);
          f.mark();
        },
        { every: 3, big: true },
      );
      await win.keyboard.type('Placeholder', { delay: 40 });
      await filmsOn(win, 250);
      const b = (await placeOf(search)).box;
      const inside = await search.evaluate((n) => parseFloat(getComputedStyle(n).paddingRight));
      await film(
        win,
        '36-clear-search',
        500,
        async (f) => {
          await win.mouse.move(b.x + b.width - inside - 6, b.y + b.height / 2, { steps: 4 });
          await filmsOn(win, 60);
          f.mark();
          await win.mouse.down();
          await win.mouse.up();
          await soon('the search is empty', async () => (await search.inputValue()) === '');
        },
        { every: 2, big: true },
      );
      await left(win);
    });
    await at('35', 'Library tabs', async () => {
      const lib = await openLib();
      await film(
        win,
        '35-media',
        700,
        async (f) => {
          await press(win, lib.getByRole('tab', { name: 'Media', exact: true }));
          f.mark();
          await soon('Media', () => there(win.getByTestId('media-row')));
        },
        { every: 3 },
      );
      await film(
        win,
        '35-presentations',
        700,
        async (f) => {
          await press(win, lib.getByRole('tab', { name: 'Presentations', exact: true }));
          f.mark();
          await soon('Presentations', () => there(win.getByTestId('presentation-row')));
        },
        { every: 3 },
      );
    });
    await at('09', 'a picture flies to the playlist', async () => {
      const lib = await openLib();
      await press(win, lib.getByRole('tab', { name: 'Media', exact: true }));
      await soon('Media', () => there(win.getByTestId('media-row')));
      await filmsOn(win, 450);
      const rows = win.getByTestId('open-playlist').locator('[data-item-row]');
      const before = await rows.count();
      await press(win, win.getByTestId('media-row').filter({ hasText: 'Placeholder river' }));
      await soon('Add to playlist can be pressed', () => win.getByTestId('add-to-playlist').isEnabled());
      await filmsOn(win, 200);
      await film(
        win,
        '09-fly',
        1200,
        async (f) => {
          await press(win, win.getByTestId('add-to-playlist'));
          f.mark();
        },
        { every: 3 },
      );
      ok('it is in the playlist', (await rows.count()) === before + 1);
      await left(win);
    });
    await at('31', 'Copy’s tick', async () => {
      await openLib();
      await press(win, win.getByTestId('media-row').filter({ hasText: VIDEO }), { button: 'right' });
      await press(win, win.getByRole('menuitem', { name: 'Media information…' }));
      const info = win.getByTestId('media-info');
      const copy = info.getByRole('button', { name: 'Copy', exact: true });
      await soon('Media information', () => copy.isEnabled());
      await filmsOn(win, 350);
      await shot(win, '31-info');
      await film(
        win,
        '31-tick',
        500,
        async (f) => {
          await press(win, copy);
          f.mark();
          await soon('Copied', () => there(info.getByRole('button', { name: 'Copied', exact: true })));
        },
        { every: 2, big: true },
      );
      await win.keyboard.press('Escape');
      await filmsOn(win, 300);
    });
    await at('28', 'New…: a dialog grows, and shakes when refused', async () => {
      const lib = await openLib();
      const editor = win.getByTestId('words-editor');
      await film(
        win,
        '34-new-grows',
        600,
        async (f) => {
          await press(win, lib.getByRole('button', { name: 'New…' }));
          f.mark();
          await soon('New… opens', () => there(editor));
        },
        { every: 3 },
      );
      await film(
        win,
        '28-shake',
        600,
        async (f) => {
          await press(win, editor.getByRole('button', { name: /^Make slides/u }));
          f.mark();
          await soon('it says why', () => there(editor.getByText('Give the presentation a name.')));
        },
        { every: 3 },
      );
      await shot(win, '28-refused');
      await press(win, editor.getByRole('textbox').first());
      await win.keyboard.type('Placeholder nine words', { delay: 10 });
      await press(win, editor.locator('textarea').first());
      await win.keyboard.type('Placeholder line one', { delay: 10 });
      await film(
        win,
        '27-ring',
        1100,
        async (f) => {
          await press(win, editor.getByRole('button', { name: /^Make slides/u }));
          f.mark();
          await soon('it closes', async () => !(await there(editor)), 5000);
        },
        { every: 3 },
      );
      await left(win);
    });
    await at('23', 'the Import button fills, and says Done', async () => {
      const lib = await openLib();
      const button = lib.getByRole('button', { name: /^Import…(?: — Done)?$/u });
      await pick(songs(150, 'Placeholder song'));
      await press(win, button);
      await soon('Import’s menu', () => there(win.getByRole('menuitem', { name: 'Files…' })));
      await filmsOn(win, 150);
      await film(
        win,
        '23-import',
        700,
        async (f) => {
          await press(win, win.getByRole('menuitem', { name: 'Files…' }));
          f.mark();
          await soon(
            'it works',
            async () => (await button.getAttribute('data-console-work-state30')) === 'busy',
          );
          await soon(
            'Done',
            async () => (await button.getAttribute('data-console-work-state30')) === 'done',
            15_000,
          );
        },
        { every: 5 },
      );
      await shot(win, '23-after-import');
      await filmsOn(win, 900);
      await left(win);
    });
    await at('24', 'confetti', async () => {
      const lib = await openLib();
      const button = lib.getByRole('button', { name: /^Import…(?: — Done)?$/u });
      await pick(songs(3, 'Placeholder good'));
      await press(win, button);
      await filmsOn(win, 200);
      await film(win, '24-confetti', 2300, async (f) => {
        await press(win, win.getByRole('menuitem', { name: 'Files…' }));
        f.mark();
      });
      await left(win);
    });
    await at('06b', 'a presentation goes as dust', async () => {
      const lib = await openLib();
      await press(win, lib.getByRole('tab', { name: 'Presentations', exact: true }));
      const row = win.getByTestId('presentation-row').filter({ hasText: 'Placeholder good 001' });
      await row.first().scrollIntoViewIfNeeded({ timeout: 3000 });
      await filmsOn(win, 300);
      await press(win, row, { button: 'right' });
      await press(win, win.getByRole('menuitem', { name: 'Delete…' }));
      const yes = win.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true });
      await soon('it asks', () => there(yes));
      await filmsOn(win, 250);
      await film(win, '06b-dust', 1200, async (f) => {
        await press(win, yes);
        f.mark();
      });
      const undo = win.getByTestId('undo-removal').getByRole('button', { name: /^Undo/u });
      await soon('Undo is in sight', () => there(undo));
      await shot(win, '06b-undo-line');
      await film(win, '06b-gather', 1200, async (f) => {
        await press(win, undo);
        f.mark();
      });
      await left(win);
    });
    await at('lib-close', 'the Library closes', closeLib);

    /* ---- 10, 25, 26, 29: the open playlist ---- */
    const list = win.getByTestId('playlist-items');
    await at('25', 'one message, from a pill', async () => {
      await win.mouse.move(700, 500, { steps: 3 });
      await film(
        win,
        '25-pill',
        1000,
        async () => {
          await dropFiles(win, list, [write('Placeholder page.html', '<p>Placeholder</p>')], {
            overlay: false,
          });
        },
        { every: 3 },
      );
      await shot(win, '25-notice');
    });
    await at('10', 'messages as a stack', async () => {
      await film(win, '10-stack', 1000, () =>
        dropFiles(
          win,
          list,
          [1, 2, 3, 4].map((n) => write(`Placeholder saved page ${String(n)}.html`, '<p>Placeholder</p>')),
          { overlay: false },
        ),
      );
      await shot(win, '10-stack-closed');
      const front = win.locator("[data-stand31='front'], [data-testid='import-notice']");
      say(
        `notices: ${String(await win.locator('[data-stand31]').count())} stacked, ${String(await win.getByTestId('import-notice').count())} import`,
      );
      await film(win, '10-stack-opens', 800, async () => {
        await point(win, front);
      });
      await shot(win, '10-stack-open');
      for (let i = 0; i < 8; i++) {
        const x = win.getByRole('button', { name: /^Dismiss/u });
        if ((await x.count()) === 0) break;
        await press(win, x.last());
        await filmsOn(win, 120);
      }
      await left(win);
    });
    await at('26', 'the number pops as a picture is added', async () => {
      await pick([join(files, 'Placeholder dawn.png')]);
      const number = node(PLAYLIST).locator('[data-roll-number30]');
      const was = await number.textContent();
      await film(
        win,
        '26-number',
        1400,
        async (f) => {
          await press(win, win.getByTestId('open-playlist').getByRole('button', { name: 'Add files…' }));
          f.mark();
          await soon('the number is one more', async () => (await number.textContent()) !== was, 5000);
        },
        { every: 3 },
      );
      await left(win);
    });
    await at('29', 'a row is lifted and lands', async () => {
      const items = win.getByTestId('open-playlist').getByTestId('playlist-item');
      const names = () => items.evaluateAll((r) => r.map((x) => x.textContent.trim().slice(0, 26)));
      const before = await names();
      await items.nth(before.length - 1).scrollIntoViewIfNeeded();
      const a = (await placeOf(items.nth(before.length - 1))).box;
      const b = (await placeOf(items.nth(before.length - 3))).box;
      await film(
        win,
        '29-lift',
        900,
        async (f) => {
          await win.mouse.move(a.x + 60, a.y + a.height / 2, { steps: 4 });
          await win.mouse.down();
          f.mark();
          await win.mouse.move(a.x + 66, a.y + a.height / 2 - 6, { steps: 3 });
          await filmsOn(win, 200);
          await win.mouse.move(b.x + 80, b.y + 6, { steps: 12 });
          for (const by of [81, 82]) await win.mouse.move(b.x + by, b.y + 6);
          await filmsOn(win, 300);
          await win.mouse.up();
        },
        { every: 3 },
      );
      ok('it has moved', JSON.stringify(await names()) !== JSON.stringify(before));
      await left(win);
    });

    /* ---- 11, 12: Today's words ---- */
    await at('11', 'rising words', async () => {
      await film(
        win,
        '11-words',
        1300,
        async (f) => {
          await press(win, win.getByTestId('drashti-home'));
          f.mark();
          await soon('Today', () => there(win.getByTestId('today')));
        },
        { every: 3 },
      );
      await shot(win, '11-today-s76');
    });
    await at('12', 'the headline’s light', async () => {
      const words = win.locator('[data-today-greeting]');
      const b = (await placeOf(words)).box;
      for (const [i, x] of [0.1, 0.5, 0.9].entries()) {
        await win.mouse.move(b.x + b.width * x, b.y + b.height / 2, { steps: 8 });
        await filmsOn(win, 260);
        await shot(win, `12-headline-${String(i + 1)}`, words, 20);
      }
    });

    /* ---- 18, 20, 21, 33, 39 ---- */
    await at('18', 'glass: the sound sliders', async () => {
      await press(win, win.getByTestId('tool-rail-audio'));
      await soon('Audio opens', () => there(win.locator('[data-testid^="sound-level-"]')));
      await filmsOn(win, 350);
      await shot(win, '18-audio-s76');
      await shot(win, '18-sliders', win.getByTestId('tool-drawer'), 0);
    });
    await at('20', 'a light round the projector’s card', async () => {
      await press(win, win.getByRole('button', { name: 'Screens', exact: true }));
      await soon('Screens opens', () => there(win.locator('[data-testid^="screens-card-"]')));
      await filmsOn(win, 500);
      await shot(win, '20-screens-s76');
      await film(
        win,
        '20-screen-light',
        2200,
        async (f) => {
          await plugIn(2);
          f.mark();
        },
        { every: 4 },
      );
      await shot(win, '20-screens-two');
      await win.keyboard.press('Escape');
      await filmsOn(win, 300);
    });
    await at('21', 'the phones’ code leans', async () => {
      await press(win, win.getByTestId('open-network'));
      const panel = win.getByTestId('network-panel');
      await soon('Phones opens', () => there(panel));
      await filmsOn(win, 350);
      await press(win, panel.getByText('Let paired phones and tablets connect', { exact: true }));
      await soon('it is on', () => there(panel.getByTestId('network-addresses')), 6000);
      await shot(win, '21-phones');
      await press(win, panel.getByTestId('pair-remote'));
      const card = panel.locator('[data-tilt-code31]');
      await soon('its code', () => there(card));
      await card.scrollIntoViewIfNeeded();
      await filmsOn(win, 300);
      const b = (await placeOf(card)).box;
      await win.mouse.move(b.x + 8, b.y + 8, { steps: 6 });
      await filmsOn(win, 300);
      await shot(win, '21-code-leans', card, 40);
      ok('it leans', (await card.getAttribute('data-tilting31')) !== null);
      await press(win, panel.getByRole('button', { name: 'Cancel', exact: true }));
      await press(win, panel.getByText('Let paired phones and tablets connect', { exact: true }));
      await win.keyboard.press('Escape');
      await filmsOn(win, 300);
      if (await there(panel)) say('Escape did not close Phones');
    });
    await at('33', 'the studio’s template grows', async () => {
      await press(win, win.getByTestId('tool-rail-lower-thirds'));
      await soon('Lower Thirds opens', () => there(win.getByTestId('lower-third-studio')));
      await press(win, win.getByTestId('lower-third-studio'));
      const studio = await windowShowing(app, (p) => p.url().includes('lower-thirds.html'), 'the studio');
      await studio.getByTestId('studio-templates').waitFor({ state: 'visible', timeout: 8000 });
      await watch(studio, false);
      await filmsOn(studio, 500);
      await press(studio, studio.getByTestId('studio-templates'));
      await soon('Templates', () => there(studio.getByTestId('studio-template')));
      await filmsOn(studio, 950);
      await shot(studio, '33-templates');
      await film(
        studio,
        '33-grow',
        900,
        async (f) => {
          await press(studio, studio.getByTestId('studio-template').nth(1));
          f.mark();
        },
        { every: 3 },
      );
      await shot(studio, '33-studio');
      await closeWindow('lower-thirds.html');
    });
    await at('39', 'the Manual', async () => {
      await chooseMenuItem(app, 'manual');
      const chapter = win
        .getByTestId('manual')
        .getByRole('navigation', { name: 'Chapters' })
        .getByRole('button');
      await soon('the Manual opens', () => there(chapter));
      await filmsOn(win, 450);
      await film(
        win,
        '39-manual',
        500,
        async () => {
          await point(win, chapter.nth(4));
        },
        { every: 2, big: true },
      );
      await shot(win, '39-manual');
      await win.keyboard.press('Escape');
      await filmsOn(win, 300);
    });

    /* ---- 22: Palace Sunrise, still and live; then the round in Pro, small, in White Royale ---- */
    await at('22', 'Palace Sunrise', async () => {
      await colour('s75');
      await film(win, '22-sunrise', 2500, () => Promise.resolve(), { every: 12 });
      await shot(win, '22-sunrise-idle');
      if (!(await there(slidesOf(win, KIRTAN)))) await press(win, node(PLAYLIST));
      await soon('its slides', () => there(slidesOf(win, KIRTAN)));
      await press(win, slidesOf(win, KIRTAN).first());
      await filmsOn(win, 1500);
      const run = () =>
        win.evaluate(
          () =>
            document
              .getAnimations()
              .filter(
                (a) => a.effect?.getComputedTiming().iterations === Infinity && a.playState === 'running',
              ).length,
        );
      say(`moving without end while live: ${String(await run())}`);
      await film(win, '22-sunrise-live', 1500, () => Promise.resolve(), { every: 12 });
      await clearAll();
      say(`moving without end after: ${String(await run())}`);
    });
    await at('small', 'the window at 1280 x 720 in White Royale', async () => {
      await colour('s79');
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().includes('index.html'))
          ?.setContentSize(1280, 720);
      });
      await filmsOn(win, 700);
      say(`size ${JSON.stringify(await win.evaluate(() => [innerWidth, innerHeight]))}`);
    });
    await at('p-round', 'Pro Mode: the ordinary round, 1280 x 720', async () => {
      if (!(await there(slidesOf(win, KIRTAN)))) await press(win, node(PLAYLIST));
      await soon('its slides', () => there(slidesOf(win, KIRTAN)));
      await round('pro');
    });
    await at('p-messages', 'Messages', async () => {
      await press(win, win.getByTestId('tool-rail-messages'));
      const row = win.getByTestId('message-row').first();
      await soon('Messages opens', () => there(row));
      await press(win, row.getByRole('textbox').first());
      await win.keyboard.type('PLACE 1', { delay: 20 });
      await press(win, row.getByRole('button', { name: 'Show', exact: true }));
      await soon('it is up', async () => (await row.getAttribute('data-shown')) === 'true');
      await filmsOn(win, 500);
      await shot(win, 'p-messages-s79');
      if (hall) await shot(hall, 'p-message-hall');
      await press(win, row.getByRole('button', { name: 'Take off', exact: true }));
    });
    await at('p-pip', 'Pro Mode: Picture in Picture', async () => {
      const page = await pip();
      await shot(page, 'p-pip-window');
      await closeWindow('pip.html');
    });
    await at('p-simple', 'Simple Mode at 1280 x 720 in White Royale', async () => {
      await clearAll();
      await press(win, mode('Simple'), { twice: true });
      await soon('Simple Mode', () => there(win.getByTestId('simple-mode')));
      await filmsOn(win, 1000);
      await press(win, slidesOf(win, KIRTAN).first());
      await filmsOn(win, 700);
      await shot(win, 'p-simple-s79');
    });
  } finally {
    step = 'end';
    for (const p of pages()) {
      const w = await p.evaluate(() => (globalThis as Watch).ow ?? null).catch(() => null);
      if (!w) continue;
      const name = p.url().split('/').at(-1)?.split('?')[0] ?? 'page';
      writeFileSync(join(OUT, `watch-${name}.json`), JSON.stringify(w, null, 1));
      say(
        `${name}: ${String(w.gaps.length)} gaps over 100 ms, ${String(w.moved.length)} moves of a show control, pieces ${w.pieces.join(' ')}`,
      );
    }
    writeFileSync(join(OUT, 'errors.json'), JSON.stringify(errors, null, 1));
    say(`errors ${String(errors.length)}`);
    await app.close();
    say('closed');
  }
});
