import { expect, type ElectronApplication, type Page, test } from '@playwright/test';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { flowTablePage, makeFlowPdf } from '../../../src/main/documents/testing/sabha-flow-pdfs';
import { placeholderComputer } from '../../access-core';
import { everyThing, focusNow, focusOn, kitIn, type Thing } from '../hard/people/everyone';
import { fillLibrary } from '../hard/upgrade/hard-upgrade-data';
import { PLACEHOLDER_PERSON } from './access';
import { sayAs, scriptPerson } from '../chat/chat-people';
import { NETWORK_ENV, networkOn, pairToken } from './shows/devices';
import { dispatch } from './seeing/hall-looks';
import {
  chooseMenuItem,
  closeLibrary,
  importAndGetIds,
  launchApp,
  LIVE_SECTIONS,
  type LiveSection,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  type PageGlobals,
  setUpScreen,
  showExtras,
  slideEditorWindow,
  slidesOf,
  windowShowing,
} from './helpers';
import { generatedPdf, PDF_PAGES } from '../pdf/pdf-tools-fixtures';
import { practicePlaylist } from '../pip/pip-window';
import { KIRTAN, PLAYLIST } from './shows/placeholder-show';
import { makeTestTone, makeTestVideo } from './shows/test-media';
import { sizeOperatorWindow } from './seeing/window-size';

/*
 * A walk through Drashti that finds its places in the app itself (alpha.31, the hard tests): the application's menu, the
 * tools in the rail, and in each window, dialog and menu whatever says that it opens something: words that end with "…",
 * aria-haspopup, a tab, a fold, an `open-…` button, the menu under the right button. A window or dialog made tomorrow is
 * walked tomorrow; what is written here is only the rooms a walk starts from. The keyboard opens everything and closes
 * it again, and what does not give the keyboard back is said.
 *   A31_PLACES=Pro,menu,tool timers,slide editor, PDF   the rooms it starts from (roomsOf; all when not said)
 *   A31_MINUTES=8   A31_OUT=<folder>   what was met and what was wrong, kept there
 */
const only = process.env['A31_PLACES']?.split(/,(?! )/u); // "Simple, covered" is one name.
const MINUTES = Number(process.env['A31_MINUTES'] ?? '8');
export const outFolder = (name: string): string => {
  const out = process.env['A31_OUT'] ?? join('test-results', name);
  mkdirSync(out, { recursive: true });
  return out;
};

/** What a mandir has gathered beside its library: a calendar, a book, a Sabha flow, a template's slot, phones and a chat. */
async function gather(win: Page): Promise<void> {
  const kept = (name: string) => test.info().outputPath(name);
  const day = { date: new Date().toISOString().slice(0, 10), samvat: 1001, festivals: [] };
  const words = { gu: 'નમૂનો', en: 'Placeholder' };
  writeFileSync(
    kept('placeholder-calendar.json'),
    JSON.stringify({
      format: 'drashti-calendar',
      version: 1,
      name: 'Placeholder calendar',
      days: [{ ...day, month: words, paksha: words, tithi: words }],
    }),
  );
  const book = 'placeholder-granth.json';
  copyFileSync(join(__dirname, '../../../docs/examples', book), kept(book));
  await importAndGetIds(win, [kept('placeholder-calendar.json'), kept(book)]);
  const rows = ['Opening', 'Talk', 'Closing'].map((what, i) => [String(i + 1), what, '10 min']);
  const page = flowTablePage({
    title: 'Placeholder evening',
    headers: ['No.', 'Program', 'Duration'],
    widths: [44, 260, 100],
    rows,
    total: 'Total 30 min',
    borders: 'lines',
  });
  writeFileSync(kept('placeholder-flow.pdf'), await makeFlowPdf([page]));
  await win.evaluate(async (flow) => {
    const d = (globalThis as PageGlobals).drashti;
    const chosen = await d.flow.choose(flow);
    if (!chosen?.ok) throw new Error(chosen?.message ?? 'no Sabha flow');
    const template = (await d.playlists.templates()).find((t) => t.name === 'Placeholder Sunday');
    const slot = { label: 'Placeholder slot', category: 'Kirtan' };
    // First: a list's first rows are asked for their menu.
    const added = await d.playlists.addSlot(template?.id ?? '', 0, slot);
    if (!added.ok) throw new Error(added.message);
    const made = await d.playlists.newFromTemplate(template?.id ?? '', 'Placeholder next Sunday', null);
    if (!made.ok) throw new Error(made.message);
    // One picture is changed in the picture's own window, several in the wallpaper's.
    const pictures = (await d.library.listMedia()).filter((m) => m.kind === 'image').map((m) => m.id);
    const own = (await d.wallpapers.view()).wallpapers.find((w) => w.name === 'Placeholder wallpaper');
    const wall = await d.wallpapers.add(pictures.slice(0, 2), own?.id ?? '');
    if (!wall.ok) throw new Error(wall.message);
    const camera = { name: 'Placeholder camera', device: 'fake_device_0', fit: 'fit' } as const;
    const input = await d.videoInputs.add(camera);
    if (!input.ok) throw new Error(input.message);
  }, kept('placeholder-flow.pdf'));
  const { port } = await networkOn(win);
  await pairToken(win, port, 'stage', 'Placeholder tablet');
  const person = await scriptPerson(win, port, 'Placeholder Person');
  await sayAs(port, person, 'Placeholder words from a phone');
}

/** Drashti with the placeholder show up and a piece of everything it can keep. Nothing of the computer's own opens: every file box is cancelled. */
export async function showUp(
  size: { width: number; height: number },
  env: Record<string, string> = {},
): Promise<{ app: ElectronApplication; win: Page }> {
  test.setTimeout((MINUTES + 5) * 60_000);
  const own = {
    ...NETWORK_ENV,
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_FAKE_DEVICES: '1',
  };
  // As the owner: the Access List is one of the windows.
  const { app, access } = await launchApp({ ...own, ...env }, undefined, { as: 'owner' }, [
    '--force-color-profile=srgb',
  ]);
  access.grant(PLACEHOLDER_PERSON, placeholderComputer('a31-walk'));
  await app.evaluate(({ dialog, shell }) => {
    Object.assign(dialog, {
      showOpenDialog: () => Promise.resolve({ canceled: true, filePaths: [] }),
      showSaveDialog: () => Promise.resolve({ canceled: true, filePath: '' }),
      showMessageBox: () => Promise.resolve({ response: 1, checkboxChecked: false }),
      showMessageBoxSync: () => 1,
    });
    Object.assign(shell, {
      openPath: () => Promise.resolve(''),
      openExternal: () => Promise.resolve(),
      showItemInFolder: () => undefined,
      trashItem: () => Promise.resolve(),
    });
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  const look = await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.view());
  const { left } = await fillLibrary(win);
  expect(left, 'what could not be made for the walk').toEqual([]);
  // fillLibrary changes each setting once: the window looks and answers as a new Drashti's again.
  await win.evaluate(async ({ choice, motion, moving }) => {
    const { app, appearance } = (globalThis as PageGlobals).drashti;
    await app.setSingleKeys(true);
    await appearance.setMotion(motion);
    await appearance.setMoving(moving);
    await appearance.choose(choice);
  }, look);
  await gather(win);
  await sizeOperatorWindow(app, win, size);
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await slidesOf(win, KIRTAN).nth(1).click();
  await win.mouse.move(1, 1);
  return { app, win };
}

export interface Place {
  /** What it is, the same wherever it is opened from. */
  key: string;
  page: Page;
  /** What of the page it is, as a selector. */
  root: string;
  /** The way to it. */
  trail: string;
  /** Tab must stay in it. */
  modal: boolean;
  menu: boolean;
}

/** Never pressed: what leaves this computer, ends Drashti, changes what it is, or writes outside the test's folder. */
const NEVER =
  /\bquit\b|print|sign out|sign in|another gmail|check (for|now|again)|install|download|restart|as a node|back up library|restore library|diagnostics|^send/iu;
/** In the menu, by its exact words: what opens a window of the Mac's own, which no page has (macsOwnOpens). */
const MACS_OWN = new Set(['Automatic Error Reports…']);
/** And Save Diagnostics' three: each saves a file on the Desktop, which here is a folder of the test's (savesOnDesktop). */
const SAVES = new Set(['Today…', 'Yesterday…', 'The Last 7 Days…']);
/** Not pressed either where the words do not say, with "…", that it asks first. */
const NOT_UNASKED =
  /broadcast|start (stream|record)|^record|^start$|start again|transfer|back ?up now|^restore|website|e-?mail|delete|remove|throw away|clear all|empty the|simple mode$|pro mode$|^simple|^pro$|get wi-?fi|open logs|show in f|reveal|turn (on|off) phones|turn on\b|copy|dismiss|^minimi|^maximi/iu;
/** What opens something, or asks before it does anything, and has nothing on it that says so. */
const OPENS =
  /^(open-|today-calendar$|screens-summary$|bar-lower-thirds$|lower-third-studio$|switch-audience$|add-table$|crop-picture$|adjust-picture-open$|apply-look$|appearance-delete$|chat-(clear|delete|remove-all|remove-person|people-toggle)$|flow-remove$|music-track-delete$|remove-device$|access-(add-open|approve|regrant|revoke|note|length|mode)$)/u;
/** And these by their words: no test id is their own. */
const OPENS_TOO =
  /^(Screens|New message|New timer|Edit|Slot: Placeholder slot.*|Delete “Placeholder camera”)$/u;
/** In a dialog or a window of its own, "Remove Placeholder calendar" asks too; the question's own "Remove" names nothing. */
const ASKS = /^(remove|delete) \S/iu;
/** The windows the hall and the stream see, and those no one sees: nobody works in them. */
const NOBODYS = /(output|stream|stage-display|stream-sound|audio|pdf|pdf-export|display-copy|sharpen)\.html/u;

const kindOf = (t: Thing) => t.testid || `${t.role} ${t.name}`;
const called = (t: Thing) => `${t.role} ${t.testid} “${t.name}”`;

/**
 * The rooms of `names` (in the order a walk goes) that the walk kept in `file` did not come to the end of: a walk stops
 * when its time is over, and what it met names the rooms it was in; it has left a room when it was in a later one.
 */
export function roomsNotEnded(names: readonly string[], file: string): string[] {
  const met = existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [];
  const last = names.findLastIndex((name) =>
    met.some(
      (line) =>
        line.startsWith(`${name}  =>  `) || (line.startsWith(`${name} > `) && line.includes('  =>  ')),
    ),
  );
  return names.slice(Math.max(0, last));
}

export class Walk {
  readonly problems: string[] = [];
  /** The Desktop of the walk's app: never this computer's. */
  private desktop = '';
  readonly notes: string[] = [];
  readonly met: string[] = [];
  private readonly kinds = new Map<string, Set<string>>();
  private readonly pressed = new Set<string>();
  private readonly asked = new Map<string, number>();
  private readonly until: number;
  constructor(
    private readonly app: ElectronApplication,
    private readonly win: Page,
    /** What is done in each place, once. */
    private readonly look: (place: Place) => Promise<unknown>,
    /** Everything that can be pressed is, not only what opens something; and so deep. */
    private readonly how: {
      everything?: boolean;
      depth?: number;
      /** So long, where it is not A31_MINUTES; and then every room must be ended. */
      minutes?: number;
      /** Only these of the rooms, by the names of all. */
      rooms?: (names: string[]) => string[];
      /** A place has been left, for the page it was opened from. */
      left?: (place: Place, from: Page) => Promise<unknown>;
    } = {},
  ) {
    this.until = Date.now() + (how.minutes ?? MINUTES) * 60_000;
  }
  late(): boolean {
    return Date.now() > this.until;
  }
  bad(where: string, what: string): void {
    const line = `${where}: ${what}`;
    if (!this.problems.includes(line)) this.problems.push(line);
  }

  /** Through every room asked for, and everything they open; what was met and what was wrong, kept and told. */
  async everywhere(name: string, out: string): Promise<void> {
    test.setTimeout(((this.how.minutes ?? MINUTES) + 5) * 60_000);
    // Nothing the walk presses writes on this computer's own Desktop.
    mkdirSync((this.desktop = join(out, 'desktop')), { recursive: true });
    await this.app.evaluate(({ app }, dir) => {
      app.setPath('desktop', dir);
    }, this.desktop);
    const rooms = await roomsOf(this.app, this.win);
    const names = rooms.map((room) => room.name);
    const those = this.how.rooms?.(names) ?? names;
    for (const room of rooms) {
      if (!those.includes(room.name) || !(only?.includes(room.name) ?? true)) continue;
      await this.room(room);
      if (this.how.minutes !== undefined && this.late()) this.bad(room.name, 'the time was over in it');
    }
    const part = (title: string, lines: readonly string[]) =>
      `--- ${title} (${String(lines.length)})\n${lines.join('\n')}\n`;
    writeFileSync(
      join(out, `${[name, ...(only ?? [])].join(' ')}.txt`.replace(/[ ,/]+/gu, '-')),
      [part('wrong', this.problems), part('met', this.met), part('notes', this.notes)].join('\n'),
    );
    console.log(
      `${name}: ${String(this.met.length)} places, ${String(this.problems.length)} faults${this.late() ? ', OUT OF TIME' : ''}`,
    );
    expect(this.problems).toEqual([]);
    expect(this.met.length, 'places walked').toBeGreaterThan(0);
  }
  /** A room a walk starts from, and everything it opens. */
  private async room(room: Room): Promise<void> {
    if (this.late()) return;
    try {
      const at = await room.go();
      if (room.menus) await this.menus(room.name);
      else await this.go({ key: room.name, trail: room.name, modal: false, menu: false, ...at });
    } catch (error) {
      this.bad(room.name, `could not be looked at: ${String(error).split('\n').slice(0, 2).join(' ')}`);
    }
    await room.back().catch((error: unknown) => {
      this.bad(room.name, `could not be left: ${String(error).split('\n')[0] ?? ''}`);
    });
  }

  /** What stands over the page now: dialogs and menus, the last one drawn last. */
  private over(page: Page): Promise<Omit<Place, 'page' | 'trail'>[]> {
    return page.evaluate(() => {
      const out: { root: string; key: string; modal: boolean; menu: boolean }[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(
        '[aria-modal="true"], [role="dialog"], [role="menu"]',
      )) {
        if (el.closest('[inert], [data-leaving]') || el.getClientRects().length === 0) continue;
        if (!el.checkVisibility({ visibilityProperty: true })) continue;
        const by = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/u)[0] ?? '';
        const title = el.getAttribute('aria-label') ?? document.getElementById(by)?.textContent ?? '';
        el.dataset['a31'] ??= `s${String(Math.floor(performance.now()))}${String(out.length)}`;
        out.push({
          root: `[data-a31="${el.dataset['a31']}"]`,
          key: `${el.getAttribute('role') ?? 'dialog'} ${el.dataset['testid'] ?? ''} “${title.trim().replace(/[“"].*[”"]/u, '…')}”`,
          modal: el.getAttribute('aria-modal') === 'true',
          menu: el.getAttribute('role') === 'menu',
        });
      }
      return out;
    });
  }
  private async stands(page: Page, root: string): Promise<boolean> {
    return (
      !page.isClosed() &&
      (!root.startsWith('[data-a31') || (await this.over(page)).some((o) => o.root === root))
    );
  }
  private async waits(so: () => boolean | Promise<boolean>, ms: number): Promise<void> {
    const end = Date.now() + ms;
    while (!(await so()) && Date.now() < end)
      await this.win.evaluate(() => new Promise((next) => requestAnimationFrame(next)));
  }
  private async settled(page: Page): Promise<void> {
    await page
      .evaluate(async () => {
        const until = performance.now() + 1500;
        const moving = () =>
          document
            .getAnimations()
            .some(
              (a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity,
            ) || (document.querySelector('[aria-modal="true"]')?.textContent ?? '').includes('Loading');
        do await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)));
        while (performance.now() < until && moving());
      })
      .catch(() => undefined);
  }

  /** What this act opens, at rest: something over the page, or a window of its own. */
  private async opens(
    page: Page,
    trail: string,
    ms: number,
    act: () => Promise<unknown>,
  ): Promise<Place | null> {
    // What a window of its own opens may stand in the main one: Picture in Picture's layouts do.
    const pages = [...new Set([page, this.win])];
    const overAll = async () =>
      (
        await Promise.all(
          pages.map(async (p) =>
            p.isClosed() ? [] : (await this.over(p)).map((o) => ({ ...o, page: p, on: p.url() + o.root })),
          ),
        )
      ).flat();
    const before = new Set((await overAll()).map((o) => o.on));
    const windows = new Set(this.app.windows());
    const fresh = async () => (await overAll()).filter((o) => !before.has(o.on)).at(-1);
    const window = () => this.app.windows().find((w) => !windows.has(w));
    await act();
    await this.waits(
      async () => page.isClosed() || window() !== undefined || (await fresh()) !== undefined,
      ms,
    );
    const own = window();
    if (own) {
      await this.waits(() => own.isClosed() || own.url().includes('.html'), 8000);
      await own.waitForLoadState('domcontentloaded').catch(() => undefined);
      const url = new URL(own.url());
      if (NOBODYS.test(url.pathname)) return null;
      await this.waits(async () => own.isClosed() || (await own.locator('button').count()) > 0, 8000);
      await this.settled(own);
      const key =
        `window ${url.pathname.split('/').at(-1) ?? ''} ${url.searchParams.get('tool') ?? ''}`.trim();
      return { key, page: own, root: 'body', trail, modal: false, menu: false };
    }
    if (page.isClosed()) return null;
    await this.settled(page);
    const over = await fresh();
    return over ? { ...over, trail } : null;
  }

  /** Whether there is more here than this place had before; and what there is, kept. */
  private isNew(place: Place, things: Thing[]): boolean {
    const had = this.kinds.get(place.key);
    const now = new Set(things.map(kindOf));
    const more = [...now].filter((k) => !had?.has(k)).length;
    this.kinds.set(place.key, new Set([...(had ?? []), ...now]));
    return !had || more >= (place.menu ? 1 : 3);
  }
  private presses(t: Thing, own: boolean): boolean {
    if (NEVER.test(t.name) || NEVER.test(t.testid.replace(/-/gu, ' '))) return false;
    if (t.name.endsWith('…') || t.popup !== '' || /^(tab|summary)$/u.test(t.role) || OPENS.test(t.testid))
      return true;
    if (OPENS_TOO.test(t.name)) return true;
    if (own && ASKS.test(t.name)) return true;
    return (
      this.how.everything === true &&
      /^(button|a|menuitem|switch|input:checkbox)/u.test(t.role) &&
      !t.danger &&
      !NOT_UNASKED.test(t.name) &&
      !NOT_UNASKED.test(t.testid.replace(/-/gu, ' '))
    );
  }

  /** Into a place: looked at, then each thing in it that opens something is pressed. `again` opens it once more. */
  async go(place: Place, depth = this.how.depth ?? 4, again?: () => Promise<Place | null>): Promise<void> {
    const { page, key, trail } = place;
    let { root } = place;
    // "Pro, covered" is Pro again, and a PDF's slide editor the one words have: only what is new in it is pressed.
    const its = root.startsWith('[data-a31') ? key : (key.split(', ')[0] ?? key);
    await kitIn(page);
    if (this.late() || !this.isNew(place, await everyThing(page, root))) return;
    this.met.push(`${trail}  =>  ${key}`);
    await this.look(place);
    if (depth <= 0) return;
    if (!place.menu) await this.rightMenus({ ...place, root }, depth);
    for (let n = 0; n < 200 && !this.late() && !page.isClosed(); n++) {
      if (!(await this.stands(page, root))) {
        // Its choice closed it: opened again, for the next one.
        const back = await again?.();
        if (!back) return;
        root = back.root;
      }
      const left = (await everyThing(page, root)).filter(
        (t) => this.presses(t, place.modal || page !== this.win) && !this.pressed.has(`${its}|${kindOf(t)}`),
      );
      // A tab last, and after them what takes the tabs away: what stands on this one is pressed before it goes.
      const last = (t: Thing) => (t.testid === 'design-master' ? 2 : t.role === 'tab' ? 1 : 0);
      const next = [...left].sort((a, b) => last(a) - last(b))[0];
      if (!next) return;
      this.pressed.add(`${its}|${kindOf(next)}`);
      if (!(await focusOn(page, next.id))) continue;
      const press = () => page.keyboard.press(next.role === 'input:checkbox' ? 'Space' : 'Enter');
      const way = `${trail} > ${next.testid || next.name}`;
      const inner = await this.opens(page, way, next.name.endsWith('…') || next.popup ? 1500 : 350, press);
      if (inner) {
        // A menu's own menu takes the first one with it as it closes.
        const reopen = async () => {
          if (!(await this.stands(page, root))) {
            const back = await again?.();
            if (!back) return null;
            root = back.root;
          }
          const same = (await everyThing(page, root)).find((t) => kindOf(t) === kindOf(next));
          return same && (await focusOn(page, same.id)) ? this.opens(page, way, 1500, press) : null;
        };
        await this.go(inner, depth - 1, reopen);
        await this.leave(inner, next, page, root);
      } else if (await this.stands(page, root)) {
        // In place: a tab, a fold, a tool. What came with it is looked at where it stands.
        if (!(await focusNow(page, root)))
          this.bad(key, `after Enter on ${called(next)} the keyboard is nowhere`);
        const here = { ...place, root, key, trail: way };
        if (!this.isNew(here, await everyThing(page, root))) continue;
        await this.settled(page);
        await focusOn(page, next.id);
        this.met.push(`${way}  =>  ${key}`);
        await this.look({ ...here, key: `${key} after ${next.testid || next.name}` });
        await this.rightMenus(here, depth);
      }
    }
  }

  /** The menu under the right button, on one of each kind of thing that has one: opened with Shift+F10, as by hand. */
  private async rightMenus(place: Place, depth: number): Promise<void> {
    const { page, root, key, trail } = place;
    if (page.isClosed()) return;
    for (const t of await everyThing(page, root)) {
      const kind = `${key}|${t.testid || t.role}`;
      // Two without one: this kind has none. Six with one: a list's rows are all alike by now.
      if (this.late() || !t.inSight || (this.asked.get(kind) ?? 0) >= 6) continue;
      const way = `${trail} > the menu of ${t.testid || t.name}`;
      const taken = () =>
        page.evaluate((id) => {
          const el = (globalThis as { a31Kit?: { of(id: number): Element | null } }).a31Kit?.of(id);
          const { x = 0, y = 0, width = 0, height = 0 } = el?.getBoundingClientRect() ?? {};
          const at = { clientX: x + width / 2, clientY: y + height / 2 };
          const ask = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, ...at });
          return el ? !el.dispatchEvent(ask) : false;
        }, t.id);
      let took = false as boolean;
      const byMouse = await this.opens(page, way, 60, async () => (took = await taken()));
      this.asked.set(kind, (this.asked.get(kind) ?? 0) + (took ? 1 : 3));
      if (!byMouse?.menu) continue;
      const had = this.kinds.get(byMouse.key);
      const items = await everyThing(page, byMouse.root);
      await this.leave(byMouse, null, page, root);
      if (had && items.every((i) => had.has(kindOf(i)))) continue;
      const press = async () => ((await focusOn(page, t.id)) ? page.keyboard.press('Shift+F10') : undefined);
      const reopen = () => this.opens(page, way, 1500, press);
      const menu = await reopen();
      if (!menu) {
        this.bad(key, `the menu of ${called(t)} opens under the right button, not with Shift+F10`);
        continue;
      }
      await this.go(menu, depth - 1, reopen);
      await this.leave(menu, t, page, root);
    }
  }

  /** Everything the application's own menu opens. */
  private async menus(name: string): Promise<void> {
    const { win } = this;
    for (const { id, label } of await menuItems(this.app)) {
      if (this.late() || NEVER.test(label)) continue;
      if (MACS_OWN.has(label)) {
        if (!(await macsOwnOpens(this.app, id)))
          this.bad(`${name} > ${label}`, 'no window of the Mac’s own opened');
        continue;
      }
      if (SAVES.has(label)) {
        if (!(await this.savesOnDesktop(id)))
          this.bad(`${name} > ${label}`, 'no file on the Desktop, or nobody is told of it');
        continue;
      }
      await win.getByRole('button', { name: /^Next/u }).first().focus();
      await kitIn(win);
      const had = await focusNow(win);
      const open = () => this.opens(win, `${name} > ${label}`, 5000, () => chooseMenuItem(this.app, id));
      const place = await open();
      if (!place) {
        this.bad(`${name} > ${label}`, 'nothing opened');
        continue;
      }
      await this.go(place, (this.how.depth ?? 4) - 1, open);
      await this.leave(place, had, win, 'body');
    }
  }

  /** Whether this item of the menu saves one file on the Desktop, and says so with the file's name. */
  private async savesOnDesktop(id: string): Promise<boolean> {
    for (const old of readdirSync(this.desktop)) rmSync(join(this.desktop, old));
    await chooseMenuItem(this.app, id);
    const told = async () => {
      const [file, ...more] = readdirSync(this.desktop);
      const notice = this.win.getByRole('alert').filter({ hasText: `saved on the Desktop: ${file ?? ''}` });
      return file !== undefined && more.length === 0 && (await notice.count()) > 0;
    };
    await expect
      .poll(told, { timeout: 15_000 })
      .toBe(true)
      .catch(() => undefined);
    return told();
  }

  /** Closed with Esc, as a person would; and the keyboard is back on what opened it. */
  private async leave(place: Place, opener: Thing | null, from: Page, base: string): Promise<void> {
    const { page, key } = place;
    let { root } = place;
    // Opened again for another of its choices: the one that stands now.
    if (page === from && !(await this.stands(page, root)))
      root = (await this.over(page)).find((o) => o.key === key)?.root ?? root;
    for (let i = 0; i < (page === from ? 4 : 2) && (await this.stands(page, root)); i++) {
      // Something it asks first (Keep your changes?): thrown away.
      const away = page
        .locator('[role="alertdialog"], [aria-modal="true"]')
        .getByRole('button', { name: /throw|discard|don.t (save|keep)|close anyway|leave without/iu })
        .last();
      if (i > 0 && (await away.count()) > 0) await away.press('Enter').catch(() => undefined);
      else await page.keyboard.press('Escape').catch(() => undefined);
      await this.waits(async () => !(await this.stands(page, root)), 800);
    }
    if (await this.stands(page, root)) {
      if (page === from) {
        this.bad(key, 'Esc does not close it');
        const close = page.locator(root).getByRole('button', { name: /^(close|cancel|done)/iu });
        await close
          .first()
          .click({ timeout: 2000 })
          .catch(() => undefined);
      } else {
        this.notes.push(`${key}: its window does not close with Esc`);
        await page.close().catch(() => undefined);
      }
    }
    if (from.isClosed()) return;
    await this.how.left?.(place, from);
    if (!opener) return;
    await this.waits(async () => (await focusNow(from))?.id === opener.id, 700);
    const now = await focusNow(from);
    if (now?.id === opener.id) return;
    if (!now) this.bad(key, `closed, and the keyboard is nowhere (it came from ${called(opener)})`);
    else if ((await everyThing(from, base)).some((t) => t.id === opener.id))
      this.bad(key, `closed, and the keyboard is on ${called(now)}, not back on ${called(opener)}`);
  }
}

/** Whether this item of the menu asks a question in a window of the Mac's own; answered Cancel. */
async function macsOwnOpens(app: ElectronApplication, id: string): Promise<boolean> {
  type Own = typeof globalThis & { a31Own?: { asked: number; back: () => void } };
  await app.evaluate(({ dialog }) => {
    // eslint-disable-next-line @typescript-eslint/unbound-method -- put back as it was, never called apart from it
    const { showMessageBox } = dialog;
    const own = { asked: 0, back: () => void Object.assign(dialog, { showMessageBox }) };
    (globalThis as Own).a31Own = own;
    Object.assign(dialog, {
      showMessageBox: (...args: { cancelId?: number }[]) => {
        own.asked++;
        return Promise.resolve({ response: args.at(-1)?.cancelId ?? 0, checkboxChecked: false });
      },
    });
  });
  const asked = () => app.evaluate(() => (globalThis as Own).a31Own?.asked ?? 0);
  try {
    await chooseMenuItem(app, id);
    await expect
      .poll(asked, { timeout: 5000 })
      .toBeGreaterThan(0)
      .catch(() => undefined);
    return (await asked()) > 0;
  } finally {
    await app.evaluate(() => {
      (globalThis as Own).a31Own?.back();
    });
  }
}

/** Every item of the application's menu, as it is now, that opens something: its words end with "…"; and About. */
export const menuItems = (app: ElectronApplication): Promise<{ id: string; label: string }[]> =>
  app.evaluate(
    ({ Menu }) =>
      new Promise<{ id: string; label: string }[]>((resolve) => {
        // As chooseMenuItem does: never in the middle of Main's other work.
        setImmediate(() => {
          const out: { id: string; label: string }[] = [];
          const walk = (items: Electron.MenuItem[]) => {
            for (const item of items) {
              if (item.submenu) walk(item.submenu.items);
              else if (item.id && item.enabled && item.visible && /…$|^About/u.test(item.label))
                out.push({ id: item.id, label: item.label });
            }
          };
          walk(Menu.getApplicationMenu()?.items ?? []);
          resolve(out.filter((item, i) => out.findIndex((o) => o.label === item.label) === i));
        });
      }),
  );

/** Where a walk starts. */
interface Room {
  name: string;
  /** The application's menu, in the window as it is. */
  menus?: true;
  go(): Promise<{ page: Page; root: string }>;
  back(): Promise<unknown>;
}

/** The window in both modes with its drawers and every tool of its rail, its menu, and the slide editor on each kind of file. */
async function roomsOf(app: ElectronApplication, win: Page): Promise<Room[]> {
  const press = (testid: string) => win.getByTestId(testid).click();
  const mode = async (to: 'pro' | 'simple') => {
    await win.evaluate((to) => (globalThis as PageGlobals).drashti.app.setMode(to), to);
    await win.getByTestId(to === 'pro' ? 'simple-mode-switch' : 'simple-mode').waitFor();
    await kitIn(win);
  };
  // One cover at a time: what goes on takes the other off (one-at-a-time.ts).
  const cover = (which: 'setBlackout' | 'setWallpaper', on: boolean) => dispatch(win, { type: which, on });
  const nothing = () => Promise.resolve();
  const noExtras = () =>
    win.evaluate(() => (globalThis as PageGlobals).drashti.library.setExtras(false).then(() => undefined));
  const room = (
    name: string,
    root: string,
    go: () => Promise<unknown>,
    back: () => Promise<unknown> = nothing,
  ): Room => ({
    name,
    go: async () => {
      await go();
      await win.locator(root).first().waitFor();
      return { page: win, root };
    },
    back,
  });
  const window = (name: string, open: () => Promise<Page>, root = 'body'): Room => {
    let page: Page | undefined;
    return {
      name,
      go: async () => ({ page: (page = await open()), root }),
      back: async () => page?.close(),
    };
  };
  /** The slide editor on a file brought in for it; closed with its window, nothing kept. */
  const editor = (
    kind: string,
    file: (name: string) => string | Promise<string>,
    first?: (id: string) => Promise<unknown>,
    then?: (ed: Page) => Promise<unknown>,
    root?: string,
  ): Room =>
    window(
      `slide editor, ${kind}`,
      async () => {
        const [id = ''] = await importAndGetIds(win, [await file(`Placeholder ${kind}`)]);
        await first?.(id);
        const opened = await win.evaluate(
          (id) => (globalThis as PageGlobals).drashti.slideEditor.open(id, null),
          id,
        );
        if (!opened.ok) throw new Error(opened.message);
        const { ed } = await slideEditorWindow(app);
        await then?.(ed);
        return ed;
      },
      root,
    );
  const rail = await win
    .locator('[data-testid^="tool-rail-"][aria-expanded]')
    .evaluateAll((all) => all.map((el) => (el.dataset['testid'] ?? '').replace('tool-rail-', '')));
  const kept = (name: string) => test.info().outputPath(name);
  return [
    room('Pro', '#root', nothing),
    room(
      'Pro, covered',
      '#root',
      () => cover('setBlackout', true),
      () => cover('setBlackout', false),
    ),
    room(
      'home',
      '[data-testid="today"]',
      () => press('drashti-home'),
      async () => {
        await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
        await expect(slidesOf(win, KIRTAN).first()).toBeVisible();
      },
    ),
    room(
      'library',
      '[data-testid="library-sheet"]',
      async () => {
        // A sound beside the picture, the video and the words: each kind of file has a menu of its own.
        await importAndGetIds(win, [makeTestTone(kept('Placeholder sound.wav'), { seconds: 2 })]);
        await openLibrary(win);
      },
      () => closeLibrary(win),
    ),
    room(
      'wallpapers',
      '#wallpaper-picker',
      () => win.getByRole('button', { name: 'Choose the wallpaper', exact: true }).click(),
      () => win.keyboard.press('Escape'),
    ),
    room(
      'Sabha flow',
      '[data-testid="sabha-flow"]',
      () => press('sabha-flow-button'),
      () => press('sabha-flow-close'),
    ),
    ...[...new Set<string>([...LIVE_SECTIONS, ...rail])].map((tool) =>
      room(`tool ${tool}`, `[data-testid="tool-slot-${tool}"]`, () => openSection(win, tool as LiveSection)),
    ),
    room(
      'template',
      '#root',
      async () => {
        await showExtras(win);
        await press('playlist-view-tab-templates');
        await win.getByTestId('template-node').filter({ hasText: 'Placeholder Sunday' }).click();
      },
      async () => {
        await press('playlist-view-tab-playlists');
        await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
        await noExtras();
      },
    ),
    room(
      'Pro, from a template',
      '#root',
      async () => {
        await showExtras(win);
        await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder next Sunday' }).click();
      },
      async () => {
        // The walk's last tab may have been Templates.
        await press('playlist-view-tab-playlists');
        await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
        await noExtras();
      },
    ),
    // Its menu has "Save as template…" only with the extras.
    room(
      'a playlist’s heading, with the extras',
      '[data-testid="open-playlist"] > :first-child',
      async () => {
        await showExtras(win);
        await win.getByTestId('playlist-title').scrollIntoViewIfNeeded();
      },
      noExtras,
    ),
    room(
      'library, books',
      '[data-testid="library-sheet"]',
      async () => {
        await showExtras(win);
        await openLibrary(win);
        await press('library-tab-shastra');
      },
      () => closeLibrary(win).then(noExtras),
    ),
    room(
      'library, several chosen',
      '[data-testid="library-sheet"]',
      async () => {
        const film = kept('Placeholder other film.webm');
        await importAndGetIds(win, [
          await makeTestVideo(win, film, { seconds: 2, width: 320, height: 180, hue: 30 }),
        ]);
        await openLibrary(win);
        await press('library-tab-media');
        const films = win.getByTestId('media-item').filter({ hasText: /\.webm/u });
        await films.first().click();
        await films.nth(1).click({ modifiers: ['ControlOrMeta'] });
      },
      () => closeLibrary(win),
    ),
    room(
      'Pro, a film live',
      '#root',
      async () => {
        // Long enough to be up all the while.
        const film = kept('Placeholder long film.webm');
        const long = { seconds: 600, width: 64, height: 36, hue: 90 };
        const [mediaId = ''] = await importAndGetIds(win, [await makeTestVideo(win, film, long)]);
        await win.evaluate(
          async ([mediaId, name]) => {
            const { playlists } = (globalThis as PageGlobals).drashti;
            const id = (await playlists.tree()).find((p) => p.name === name)?.id ?? '';
            const added = await playlists.addItems(id, 0, [{ kind: 'media', mediaId }]);
            if (!added.ok) throw new Error(added.message);
          },
          [mediaId, PLAYLIST] as const,
        );
        await win.getByTestId('playlist-item').filter({ hasText: 'long film.webm' }).first().click();
      },
      () => slidesOf(win, KIRTAN).nth(1).click(),
    ),
    room(
      'practising',
      '#root',
      async () => {
        // A name of its own each time: the room is gone into again where its look was broken off.
        const name = await practicePlaylist(win, `Placeholder practice ${String(Date.now())}`);
        await win.getByTestId('playlist-node').filter({ hasText: name }).click();
        await win.getByTestId('open-playlist').getByRole('button', { name: 'Playlist actions' }).click();
        await win.getByRole('menuitem', { name: 'Practise this playlist' }).click();
        await win.getByTestId('practice-banner').waitFor();
      },
      async () => {
        await win.getByTestId('practice-banner').getByRole('button', { name: 'Stop practising' }).click();
        await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
      },
    ),
    { ...room('menu', '#root', nothing), menus: true },
    // Its buttons come with the person chosen in it.
    window('Access List', async () => {
      await chooseMenuItem(app, 'access-list');
      const list = await windowShowing(app, (p) => p.url().includes('access-list.html'), 'the Access List');
      await list.getByRole('button', { name: PLACEHOLDER_PERSON }).click();
      return list;
    }),
    editor('words', (name) => {
      writeFileSync(kept(`${name}.txt`), '[Verse]\nPlaceholder words\n\nPlaceholder second words\n');
      return kept(`${name}.txt`);
    }),
    editor('PDF', (name) => {
      writeFileSync(kept(`${name}.pdf`), generatedPdf(PDF_PAGES));
      return kept(`${name}.pdf`);
    }),
    // A picture on a slide, and chosen: it is cropped, or linked to the page it once was.
    editor(
      'a picture',
      (name) => {
        writeFileSync(kept(`${name}.txt`), '[Verse]\nPlaceholder words\n');
        return kept(`${name}.txt`);
      },
      (id) =>
        win.evaluate(async (id) => {
          const d = (globalThis as PageGlobals).drashti;
          const read = await d.library.slidesForEdit(id);
          if (!read.ok) throw new Error(read.message);
          const mediaId = (await d.library.listMedia()).find((m) => m.kind === 'image')?.id ?? '';
          const frame = { x: 480, y: 270, width: 960, height: 540 };
          read.doc.groups[0]?.slides[0]?.elements.push({
            id: 'placeholder-picture',
            kind: 'image',
            mediaId,
            fit: 'fit',
            frame,
          });
          const saved = await d.library.saveSlides(id, read.doc, read.stamp);
          if (!saved.ok) throw new Error(saved.message);
        }, id),
      async (ed) => {
        await ed.getByTestId('editor-canvas').click();
        // Where it is cropped; the walk pressed this tab in the words' room, where no picture was chosen.
        await ed.getByTestId('editor-tab-insert').click();
      },
    ),
    // As it opens nothing is chosen, and the slide's own settings stand beside it: gone with the first thing chosen.
    editor(
      'its settings',
      (name) => {
        writeFileSync(kept(`${name}.txt`), '[Verse]\nPlaceholder words\n\nPlaceholder second words\n');
        return kept(`${name}.txt`);
      },
      undefined,
      undefined,
      '[data-testid="inspector"]',
    ),
    editor('PowerPoint', () => join(__dirname, '../../fixtures/decks/placeholder-keynote-copy.pptx')),
    room(
      'Simple',
      '#root',
      () => mode('simple'),
      () => mode('pro'),
    ),
    room(
      'Simple, covered',
      '#root',
      () => mode('simple').then(() => cover('setWallpaper', true)),
      () => cover('setWallpaper', false).then(() => mode('pro')),
    ),
    {
      ...room(
        'Simple menu',
        '#root',
        () => mode('simple'),
        () => mode('pro'),
      ),
      menus: true,
    },
  ];
}
