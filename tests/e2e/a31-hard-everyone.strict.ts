import { expect, type ElectronApplication, type Page, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  arrows,
  everyThing,
  focusNow,
  focusOn,
  forTheMouseAlone,
  kitIn,
  ringSeen,
  type Thing,
  told,
  walk,
  wrongNames,
} from './a31-everyone';
import { problemsNow } from './fit-sweep';
import { dispatch } from './hall-looks';
import {
  letTimePass,
  chooseMenuItem,
  importAndGetIds,
  launchApp,
  LIVE_SECTIONS,
  type LiveSection,
  openSection,
  operatorPage,
  operatorReady,
  type PageGlobals,
  setUpScreen,
  slidesOf,
} from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { sizeOperatorWindow } from './window-size';

/*
 * Every person (alpha.31, the hard tests of 23 Dec 2026): the keyboard alone goes through every window, tool, dialog and
 * menu it can open from where it starts, opening each with Enter and leaving it with Esc. In each one: every control is
 * reached, by Tab or by its group's arrows; Tab goes round and never leaves a dialog; the keyboard's place is always
 * seen, at 3 to 1; nothing is for the mouse alone; every name a screen reader says is there; nothing is cut off or lies
 * over another thing in the smallest window; and closing gives the keyboard back to what opened it.
 *   A31_FROM=pro,tools,menus,simple,editor,studio   where it starts (all when not said)
 *   A31_DEPTH=3   A31_MINUTES=25   for each start
 */
const FROM = (process.env['A31_FROM'] ?? 'pro,tools,menus,simple,editor,studio').split(',');
const DEPTH = Number(process.env['A31_DEPTH'] ?? '3');
const MINUTES = Number(process.env['A31_MINUTES'] ?? '25');
const OUT = process.env['A31_OUT'] ?? join('test-results', 'a31-everyone');
const SMALL = { width: 1024, height: 645 } as const;

/** Never pressed: what leaves this computer, ends Drashti, changes what it is, or writes outside the test's folder. */
const NEVER =
  /\bquit\b|print|sign out|sign in|check (for|now|again)|broadcast|start (stream|record)|^record|^start$|install|download|restart|start again|as a node|transfer|back ?up now|back up library|restore library|^restore|^send|website|e-?mail|delete|remove|throw away|clear all|empty the|simple mode$|pro mode$|^simple|^pro$|get wi-?fi|open logs|show in f|reveal|turn (on|off) phones|turn on\b|copy|dismiss|^minimi|^maximi/iu;

interface Surface {
  key: string;
  page: Page;
  root: string;
  trail: string;
  /** Tab must stay in it. */
  modal: boolean;
  menu: boolean;
}

class Crawl {
  readonly problems: string[] = [];
  readonly notes: string[] = [];
  readonly met: string[] = [];
  private readonly pressed = new Set<string>();
  private readonly surfaces = new Set<string>();
  private readonly ringed = new Map<string, true>();
  private groupsWalked: string[] = [];
  private readonly until: number;
  constructor(
    private readonly app: ElectronApplication,
    private readonly win: Page,
    minutes: number,
  ) {
    this.until = Date.now() + minutes * 60_000;
    mkdirSync(OUT, { recursive: true });
  }
  get late(): boolean {
    return Date.now() > this.until;
  }
  private bad(where: string, what: string): void {
    const line = `${where}: ${what}`;
    if (!this.problems.includes(line)) this.problems.push(line);
  }

  private async frames(page: Page): Promise<void> {
    await page
      .evaluate(
        () =>
          new Promise<void>((done) => {
            requestAnimationFrame(() => requestAnimationFrame(() => done()));
          }),
      )
      .catch(() => undefined);
  }
  /** What is open over the page now: dialogs and menus, the last one drawn last. */
  private over(page: Page): Promise<{ sel: string; key: string; modal: boolean; menu: boolean }[]> {
    return page.evaluate(() => {
      const out: { sel: string; key: string; modal: boolean; menu: boolean }[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(
        '[aria-modal="true"], [role="dialog"], [role="menu"]',
      )) {
        if (el.closest('[inert]') || !el.checkVisibility({ visibilityProperty: true })) continue;
        if (el.closest('[data-leaving]') || el.getClientRects().length === 0) continue;
        const by = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/u)[0] ?? '';
        const title = (
          el.getAttribute('aria-label') ??
          document.getElementById(by)?.textContent ??
          ''
        ).trim();
        const testid = el.getAttribute('data-testid') ?? '';
        el.setAttribute(
          'data-a31',
          el.getAttribute('data-a31') ?? `s${String(Math.floor(performance.now()))}${String(out.length)}`,
        );
        out.push({
          sel: `[data-a31="${el.getAttribute('data-a31') ?? ''}"]`,
          key: `${el.getAttribute('role') ?? 'dialog'} ${testid || title.replace(/[“"].*[”"]/u, '“…”')}`,
          modal: el.getAttribute('aria-modal') === 'true',
          menu: el.getAttribute('role') === 'menu',
        });
      }
      return out;
    });
  }

  /** Everything that is checked where a surface stands open. */
  async check(s: Surface): Promise<void> {
    const { page, root, key } = s;
    await kitIn(page);
    this.met.push(`${s.trail}  =>  ${key}`);
    // The keyboard goes round it.
    let start = await focusNow(page, root);
    if (!s.modal && !s.menu && root !== 'body' && !start?.inRoot) {
      const first = (await everyThing(page, root))[0];
      if (first && (await focusOn(page, first.id))) start = await focusNow(page, root);
    }
    if (s.modal || s.menu) {
      if (!start?.inRoot)
        this.bad(key, `the keyboard is not in it as it opens (${start ? start.name : 'nowhere'})`);
    }
    const reached = new Map<number, Thing>();
    if (start?.inRoot) reached.set(start.id, start);
    // The arrows may choose, and what is chosen may draw other controls: each is known by its words, too.
    const called = (t: Thing) => `${t.role} ${t.testid} “${t.name}”`;
    if (s.menu) {
      const met = await arrows(page, root);
      if (start) for (const id of met.keys()) reached.set(id, start);
    } else {
      const there = await walk(page, root);
      for (const stop of there.stops) reached.set(stop.id, stop);
      if (s.modal && there.left.length > 0)
        this.bad(
          key,
          `Tab leaves it, to ${there.left.map((l) => `${l.role} ${l.testid} “${l.name}”`).join(', ')}`,
        );
      if (s.modal && there.nowhere > 0)
        this.bad(key, `Tab leaves the keyboard nowhere, ${String(there.nowhere)} times`);
      if (s.modal && !there.round && there.stops.length > 0)
        this.bad(
          key,
          `Tab does not come round to its first stop (${String(there.stops.length)} stops, then ${(await focusNow(page, root))?.name ?? 'nowhere'})`,
        );
      const other = await walk(page, root, 'Shift+Tab');
      if (s.modal && other.left.length > 0)
        this.bad(
          key,
          `Shift+Tab leaves it, to ${other.left.map((l) => `${l.role} ${l.testid} “${l.name}”`).join(', ')}`,
        );
      const missed = there.stops.filter((a) => !other.stops.some((b) => b.id === a.id));
      if (there.round && other.round && missed.length > 0)
        this.bad(
          key,
          `Shift+Tab passes by ${missed.map((m) => `${m.role} ${m.testid} “${m.name}”`).join(', ')}`,
        );
      for (const stop of there.stops) {
        const at = `${stop.role} ${stop.testid} “${stop.name}”`;
        if (!stop.inSight) this.bad(key, `the keyboard is on ${at}, out of sight`);
        else if (stop.under) {
          await focusOn(page, stop.id);
          await letTimePass(page, 500, 'what it scrolled is at rest');
          const now = await focusNow(page, root);
          if (!now?.under || now.id !== stop.id) continue;
          writeFileSync(join(OUT, `under-${String(this.problems.length)}.png`), await page.screenshot());
          this.bad(key, `the keyboard is on ${at}, under ${now.under}`);
        }
        if (stop.name === '' && stop.testid === '') this.bad(key, `a stop with no name: ${at} (${stop.tag})`);
      }
      this.notes.push(
        `${key} (${String(there.stops.length)} stops): ${there.stops.map((t) => `${t.role} ${t.testid || `“${t.name.slice(0, 24)}”`} @${String(Math.round(t.x))},${String(Math.round(t.y))}`).join(' > ')}`,
      );
      // Its composites, by their own arrows.
      const groups = new Map<number, Thing>();
      for (const stop of there.stops)
        if (stop.group > 0 && !groups.has(stop.group)) groups.set(stop.group, stop);
      this.groupsWalked = [];
      for (const first of groups.values()) {
        // A choice before it may have drawn this group anew, or taken it away: then it is met below.
        if (!(await focusOn(page, first.id))) continue;
        for (const [id, name] of await arrows(page, root)) {
          reached.set(id, first);
          this.groupsWalked.push(name);
        }
      }
    }
    if (page.isClosed()) return;
    let all = await everyThing(page, root);
    // A choice may have drawn other controls: they are gone round once more before any is called unreached.
    if (!s.menu && all.some((t) => !reached.has(t.id))) {
      const met = new Set(reached.keys());
      const again = new Map<number, Thing>();
      for (const stop of (await walk(page, root)).stops) {
        reached.set(stop.id, stop);
        if (stop.group > 0 && !met.has(stop.id) && !again.has(stop.group)) again.set(stop.group, stop);
      }
      for (const first of again.values()) {
        if (!(await focusOn(page, first.id))) continue;
        for (const [id, name] of await arrows(page, root)) {
          reached.set(id, first);
          this.groupsWalked.push(name);
        }
      }
      if (page.isClosed()) return;
      all = await everyThing(page, root);
    }
    const radios = await page.evaluate(() => {
      const kit = (globalThis as { a31Kit?: { id(el: Element): number } }).a31Kit;
      return [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((r) => ({
        id: kit?.id(r) ?? 0,
        name: r.name,
      }));
    });
    const radioName = new Map(radios.map((r) => [r.id, r.name]));
    const reachedRadios = new Set([...reached.keys()].flatMap((id) => radioName.get(id) ?? []));
    const reachedNames = new Set([...reached.values()].map(called));
    const reachedGroups = new Set(this.groupsWalked);
    for (const t of all) {
      if (reached.has(t.id) || (radioName.has(t.id) && reachedRadios.has(radioName.get(t.id) ?? '')))
        continue;
      if (reachedNames.has(called(t)) || (t.group > 0 && reachedGroups.has(called(t)))) continue;
      this.bad(
        key,
        `not reached by the keyboard: ${t.role} ${t.testid} “${t.name}”${t.group ? ` in a ${t.groupRole}` : ''}`,
      );
    }
    for (const line of await forTheMouseAlone(page, root)) this.bad(key, `for the mouse alone: ${line}`);
    // Its place is seen: each kind of control once in each surface.
    for (const t of [...reached.values()]) {
      const kind = `${key} ${t.testid || `${t.role} ${t.name.slice(0, 12)}`}`;
      if (this.ringed.has(kind) || this.late) continue;
      this.ringed.set(kind, true);
      let seen = await ringSeen(page, t);
      // On a loaded Mac the ring may still have been on its way.
      if (seen && seen.share < 0.9) {
        await letTimePass(page, 500, 'the ring is at rest');
        seen = await ringSeen(page, t);
      }
      if (!seen) continue;
      if (seen.share < 0.9) {
        writeFileSync(join(OUT, `ring-${String(this.problems.length)}.png`), seen.picture);
        this.bad(
          key,
          `the keyboard on ${t.role} ${t.testid} “${t.name}” is hardly seen: ${seen.share.toFixed(2)} of a line round it at 3 to 1 (best ${seen.best.toFixed(1)}, ${String(seen.changed)} px; ring-${String(this.problems.length)}.png)`,
        );
      }
    }
    for (const line of wrongNames(await told(page))) this.bad(key, line);
    // The main window's own floating drawers lie over its columns, rightly: fit-sweep.spec.ts opens each of those.
    if (root === '#root') return;
    // Closed by itself meanwhile (a notice, a menu whose time is over): said, and nothing more is looked for in it.
    if ((await page.locator(root).count()) === 0) this.notes.push(`${key}: gone before its fit was read`);
    else
      for (const line of await problemsNow(page.locator(root).last(), ['access-table']))
        this.bad(key, `does not fit: ${line}`);
  }

  /** Whatever stands over the base is closed with Esc, the way a person would. */
  private async leave(s: Surface, opener: Thing | null, from: Page, base: string): Promise<void> {
    const { page, key } = s;
    if (page !== from) {
      if (!page.isClosed()) {
        await page.keyboard.press('Escape').catch(() => undefined);
        await this.closes(() => page.isClosed(), 700);
        if (!page.isClosed()) {
          this.notes.push(`${key}: its window does not close with Esc`);
          await page.close().catch(() => undefined);
        }
      }
    } else {
      for (let i = 0; i < 4; i++) {
        const still = (await this.over(page)).some((o) => o.sel === s.root);
        if (!still) break;
        await page.keyboard.press('Escape');
        await this.closes(async () => !(await this.over(page)).some((o) => o.sel === s.root), 800);
        if ((await this.over(page)).some((o) => o.sel === s.root)) {
          // Something it asks first (Keep your changes?): thrown away.
          const away = page
            .getByRole('button', { name: /throw|discard|don.t (save|keep)|close anyway|leave/iu })
            .last();
          if ((await away.count()) > 0) await away.press('Enter').catch(() => undefined);
          else if (i === 3) this.bad(key, 'Esc does not close it');
          await this.frames(page);
        }
      }
      if ((await this.over(page)).some((o) => o.sel === s.root)) {
        const close = page
          .locator(s.root)
          .getByRole('button', { name: /^(close|cancel|done)/iu })
          .first();
        if ((await close.count()) > 0) await close.click().catch(() => undefined);
      }
    }
    if (!opener || from.isClosed()) return;
    await this.closes(async () => (await focusNow(from))?.id === opener.id, 700);
    const now = await focusNow(from);
    if (now?.id === opener.id) return;
    const there = (await everyThing(from, base)).some((t) => t.id === opener.id);
    if (!now)
      this.bad(
        key,
        `closed, and the keyboard is nowhere (it came from ${opener.role} ${opener.testid} “${opener.name}”)`,
      );
    else if (there)
      this.bad(
        key,
        `closed, and the keyboard is on ${now.role} ${now.testid} “${now.name}”, not back on ${opener.role} ${opener.testid} “${opener.name}”`,
      );
  }
  private async closes(gone: () => boolean | Promise<boolean>, ms: number): Promise<void> {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      if (await gone()) return;
      await this.frames(this.win);
    }
  }

  /** Through a surface: checked, then everything in it that can be pressed is pressed with Enter. */
  async go(s: Surface, depth: number): Promise<void> {
    if (this.late || this.surfaces.has(s.key)) return;
    this.surfaces.add(s.key);
    await this.check(s);
    if (depth <= 0) return;
    const { page, root, key } = s;
    const late = () => this.late;
    for (let guard = 0; guard < 160 && !late() && !page.isClosed(); guard++) {
      if ((s.modal || s.menu) && !(await this.over(page)).some((o) => o.sel === root)) return;
      const next = (await everyThing(page, root)).find((t) => {
        const kind = `${key}|${t.testid || `${t.role} ${t.name}`}`;
        const pressable =
          /^(button|a|summary|tab|menuitem|switch|input:checkbox)/u.test(t.role) || t.popup === 'dialog';
        return (
          pressable &&
          !t.danger &&
          !this.pressed.has(kind) &&
          !NEVER.test(t.name) &&
          !NEVER.test(t.testid.replace(/-/gu, ' '))
        );
      });
      if (!next) return;
      this.pressed.add(`${key}|${next.testid || `${next.role} ${next.name}`}`);
      if (!(await focusOn(page, next.id))) continue;
      const before = new Set((await this.over(page)).map((o) => o.sel));
      const windows = new Set(this.app.windows());
      const things = new Set((await everyThing(page, root)).map((t) => t.testid || t.name));
      await page.keyboard.press(next.role === 'input:checkbox' ? 'Space' : 'Enter');
      await this.closes(async () => {
        if (page.isClosed()) return true;
        return (
          (await this.over(page)).some((o) => !before.has(o.sel)) ||
          this.app.windows().some((w) => !windows.has(w))
        );
      }, 350);
      if (page.isClosed()) return;
      const opened = (await this.over(page)).filter((o) => !before.has(o.sel)).at(-1);
      const window = this.app.windows().find((w) => !windows.has(w));
      const trail = `${s.trail} > ${next.testid || next.name}`;
      if (window) {
        await window.waitForLoadState('domcontentloaded').catch(() => undefined);
        const url = new URL(window.url() || 'about:blank');
        const shown =
          /(output|stream|stage-display|stream-sound|audio|pdf-export|display-copy|sharpen|video-out)\.html/u.test(
            url.pathname,
          );
        if (!shown) {
          await window.emulateMedia({ reducedMotion: 'reduce' }).catch(() => undefined);
          await this.closes(
            async () =>
              (await window
                .locator('button')
                .count()
                .catch(() => 1)) > 0,
            4000,
          );
          await this.frames(window);
          const name = `window ${url.pathname.split('/').at(-1) ?? ''}${url.searchParams.get('tool') ?? ''}`;
          const inner: Surface = { key: name, page: window, root: 'body', trail, modal: false, menu: false };
          await this.go(inner, depth - 1);
          await this.leave(inner, next, page, root);
        }
      } else if (opened) {
        await this.settled(page);
        const inner: Surface = {
          key: opened.key,
          page,
          root: opened.sel,
          trail,
          modal: opened.modal,
          menu: opened.menu,
        };
        await this.go(inner, depth - 1);
        await this.leave(inner, next, page, root);
      } else {
        // In place: a tab, a fold, a tool. What came with it is looked at where it stands.
        const now = await everyThing(page, root);
        const fresh = now.filter((t) => !things.has(t.testid || t.name));
        if (!(await focusNow(page, root)) && !page.isClosed())
          this.bad(key, `after Enter on ${next.role} ${next.testid} “${next.name}” the keyboard is nowhere`);
        // Its own Close: the place is gone, and what is seen now is what it lay over.
        if (!page.isClosed() && !['#root', 'body'].includes(root) && (await page.locator(root).count()) === 0)
          return;
        if (fresh.length >= 3) {
          await this.settled(page);
          const again: Surface = { ...s, key: `${key} after ${next.testid || next.name}`, trail };
          if (!this.surfaces.has(again.key)) {
            this.surfaces.add(again.key);
            await focusOn(page, next.id);
            await this.check({ ...again, modal: s.modal });
          }
        }
      }
    }
  }
  private async settled(page: Page): Promise<void> {
    await page
      .evaluate(async () => {
        const until = performance.now() + 1500;
        while (
          performance.now() < until &&
          (document
            .getAnimations()
            .some(
              (a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity,
            ) ||
            (document.querySelector('[aria-modal="true"]')?.textContent ?? '').includes('Loading'))
        )
          await new Promise((next) => requestAnimationFrame(next));
      })
      .catch(() => undefined);
    await this.frames(page);
  }
  /** One opened from the application's menu. */
  async fromMenu(id: string, depth: number): Promise<void> {
    const opener = this.win.getByTestId('show-next');
    await opener.focus();
    await kitIn(this.win);
    const had = await focusNow(this.win);
    const before = new Set((await this.over(this.win)).map((o) => o.sel));
    const windows = new Set(this.app.windows());
    await chooseMenuItem(this.app, id);
    await this.closes(
      async () =>
        (await this.over(this.win)).some((o) => !before.has(o.sel)) ||
        this.app.windows().some((w) => !windows.has(w)),
      5000,
    );
    await this.settled(this.win);
    const opened = (await this.over(this.win)).filter((o) => !before.has(o.sel)).at(-1);
    const window = this.app.windows().find((w) => !windows.has(w));
    if (opened) {
      const inner: Surface = {
        key: opened.key,
        page: this.win,
        root: opened.sel,
        trail: `menu ${id}`,
        modal: opened.modal,
        menu: false,
      };
      await this.go(inner, depth);
      await this.leave(inner, had, this.win, 'body');
    } else if (window) {
      await window.waitForLoadState('domcontentloaded');
      await this.closes(
        async () =>
          (await window
            .locator('button')
            .count()
            .catch(() => 1)) > 0,
        4000,
      );
      const inner: Surface = {
        key: `window ${id}`,
        page: window,
        root: 'body',
        trail: `menu ${id}`,
        modal: false,
        menu: false,
      };
      await this.go(inner, depth);
      await this.leave(inner, had, this.win, 'body');
    } else this.bad(id, 'nothing opened');
  }
}

async function start(env: Record<string, string> = {}): Promise<{ app: ElectronApplication; win: Page }> {
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_FAKE_DEVICES: '1',
    DRASHTI_TEST_NETWORK_LOCAL: '1',
    ...env,
  });
  // Nothing of the computer's own opens: every file box is cancelled, no page, folder or mail app is opened.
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
  await win.emulateMedia({ reducedMotion: 'reduce' });
  await win.addStyleTag({ content: '[role="tooltip"] { visibility: hidden !important; }' });
  await setUpScreen(win, 'Main Hall', 0);
  await setUpPlaceholderShow(win, { video: true });
  await sizeOperatorWindow(app, win, SMALL);
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await slidesOf(win, KIRTAN).nth(1).click();
  await win.mouse.move(1, 1);
  return { app, win };
}

function end(name: string, crawl: Crawl): void {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(
    join(OUT, `${name}.txt`),
    `${crawl.problems.join('\n')}\n\n--- met (${String(crawl.met.length)})\n${crawl.met.join('\n')}\n\n--- order\n${crawl.notes.join('\n')}\n`,
  );
  console.log(
    `${name}: ${String(crawl.met.length)} surfaces, ${String(crawl.problems.length)} problems${crawl.late ? ', out of time' : ''}`,
  );
}

const limit = () => {
  test.setTimeout((MINUTES + 5) * 60_000);
};

if (FROM.includes('pro'))
  test('Pro Mode by the keyboard alone, everything it opens', async () => {
    limit();
    const { app, win } = await start();
    const crawl = new Crawl(app, win, MINUTES);
    try {
      await crawl.go(
        { key: 'Pro Mode', page: win, root: '#root', trail: 'Pro', modal: false, menu: false },
        DEPTH,
      );
    } finally {
      end('pro', crawl);
      await app.close();
    }
    expect(crawl.problems).toEqual([]);
  });

if (FROM.includes('tools'))
  test('Every tool by the keyboard alone: its panel, its small windows and its galleries', async () => {
    limit();
    const { app, win } = await start();
    const crawl = new Crawl(app, win, MINUTES);
    const words = (n: number) => `Placeholder ${String(n)}`;
    try {
      // One of each to stand in the lists.
      await dispatch(win, { type: 'showMessage', message: { id: 'a31-m', text: words(1) } });
      for (const tool of (process.env['A31_TOOLS'] ?? LIVE_SECTIONS.join(',')).split(',')) {
        if (crawl.late) break;
        await openSection(win, tool as LiveSection);
        const root = `[data-testid="tool-slot-${tool}"]`;
        await expect(win.locator(root)).toBeVisible();
        await crawl.go(
          { key: `tool ${tool}`, page: win, root, trail: tool, modal: false, menu: false },
          DEPTH,
        );
      }
    } finally {
      end('tools', crawl);
      await app.close();
    }
    expect(crawl.problems).toEqual([]);
  });

if (FROM.includes('studio'))
  test('The Lower Thirds studio by the keyboard alone, everything it opens', async () => {
    limit();
    const { app, win } = await start();
    const crawl = new Crawl(app, win, MINUTES);
    try {
      const coming = app.waitForEvent('window');
      await win.getByTestId('bar-lower-thirds').press('Enter');
      const studio = await coming;
      await expect(studio.locator('button').first()).toBeVisible();
      await studio.emulateMedia({ reducedMotion: 'reduce' });
      await studio.addStyleTag({ content: '[role="tooltip"] { visibility: hidden !important; }' });
      await crawl.go(
        { key: 'Lower Thirds', page: studio, root: 'body', trail: 'Studio', modal: false, menu: false },
        DEPTH,
      );
    } finally {
      end('studio', crawl);
      await app.close();
    }
    expect(crawl.problems).toEqual([]);
  });

if (FROM.includes('menus'))
  test('What the application’s menu opens, by the keyboard alone', async () => {
    limit();
    const { app, win } = await start();
    const crawl = new Crawl(app, win, MINUTES);
    try {
      for (const id of (
        process.env['A31_MENUS'] ??
        'import-from-link,scheduled-backups,drop-folder,events-out,opening,simple-features,set-up-screens,zoom-window,appearance-window,manual,guides,keyboard-shortcuts,report-problem,about'
      ).split(','))
        if (!crawl.late) await crawl.fromMenu(id, DEPTH - 1);
    } finally {
      end('menus', crawl);
      await app.close();
    }
    expect(crawl.problems).toEqual([]);
  });

if (FROM.includes('simple'))
  test('Simple Mode by the keyboard alone, everything it opens', async () => {
    limit();
    const { app, win } = await start();
    const crawl = new Crawl(app, win, MINUTES);
    try {
      await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        await d.app.setMode('simple');
      });
      await expect(win.getByTestId('simple-mode')).toBeVisible();
      await crawl.go(
        { key: 'Simple Mode', page: win, root: '#root', trail: 'Simple', modal: false, menu: false },
        DEPTH,
      );
    } finally {
      end('simple', crawl);
      await app.close();
    }
    expect(crawl.problems).toEqual([]);
  });

if (FROM.includes('editor'))
  test('The slide editor by the keyboard alone, everything it opens', async () => {
    limit();
    const { app, win } = await start();
    const crawl = new Crawl(app, win, MINUTES);
    try {
      const file = test.info().outputPath('Placeholder changes.txt');
      writeFileSync(file, '[Verse]\nPlaceholder words\nPlaceholder more\n\nPlaceholder second words\n');
      const [id = ''] = await importAndGetIds(win, [file]);
      const coming = app.waitForEvent('window');
      const opened = await win.evaluate(
        (pid) => (globalThis as PageGlobals).drashti.slideEditor.open(pid, null),
        id,
      );
      expect(opened.ok).toBe(true);
      const ed = await coming;
      await expect(ed.getByTestId('slide-panel')).toBeVisible();
      await ed.emulateMedia({ reducedMotion: 'reduce' });
      await ed.addStyleTag({ content: '[role="tooltip"] { visibility: hidden !important; }' });
      await crawl.go(
        { key: 'Slide editor', page: ed, root: 'body', trail: 'Editor', modal: false, menu: false },
        DEPTH,
      );
    } finally {
      end('editor', crawl);
      await app.close();
    }
    expect(crawl.problems).toEqual([]);
  });
