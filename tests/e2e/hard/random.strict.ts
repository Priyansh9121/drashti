import { expect, type Page, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, operatorPage, operatorReady, setUpScreen, slidesOf } from '../helpers/helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * alpha.31, the owner: "there will be a lot of failures … start rigorous testing". An operator in a hurry who presses
 * whatever is there: random clicks, double and right clicks, keys, words, scrolls and window sizes, in both modes and
 * in the colours with moving light. After every act the window must still answer, say no error, never stand still for
 * long, never scroll sideways as a whole, and Back, Next, Oops, Black-out and Clear all must stand where they stood.
 * The same A31_SEED does the same again.
 *   A31_SEED=1   A31_STEPS=2500
 */
const SEED = Number(process.env['A31_SEED'] ?? '1');
const STEPS = Number(process.env['A31_STEPS'] ?? '2500');
const LONG_MS = 400;
const SIZES = [
  [1024, 645],
  [1280, 720],
  [1440, 831],
  [1920, 1080],
] as const;
const COLOURS = ['s76', 's78', 's79', 's80', 's81', 's75', 's58', 's01', 's02'];
/** Never pressed: what leaves this computer, opens its own boxes, ends Drashti, or writes into the owner's folders. */
const NEVER =
  /quit|print|sign out|check for updates|stream|broadcast|record|install|restart|start again|another computer|node|transfer|backup|back up|export|save (a|the) copy|report a problem|website|e-?mail/iu;
const KEYS = [
  ...['Space', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'Escape', 'Tab', 'Tab'],
  ...['Shift+Tab', 'F9', 'F2', 'Home', 'End', 'PageDown', '3', '9', 'b', 'Delete', 'Backspace'],
];

/** A small generator of its own (mulberry32), so a run can be done again exactly. */
function chance(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Watch {
  long: { at: number; ms: number }[];
}
type Watched = typeof globalThis & { a31Watch?: Watch };
const watch = (page: Page) =>
  page.evaluate(() => {
    const seen: Watch = { long: [] };
    (globalThis as Watched).a31Watch = seen;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) seen.long.push({ at: e.startTime, ms: Math.round(e.duration) });
    }).observe({ type: 'longtask' });
  });

/** What can be pressed now, with nothing over it, by its place and its name. */
const pressable = (page: Page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        'button, a[href], [role="tab"], [role="option"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="switch"], [role="radio"], [role="slider"], input, select, textarea, summary, [data-testid="playlist-item"], [data-testid="playlist-node"]',
      ),
    ].flatMap((el) => {
      const r = el.getBoundingClientRect();
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      if (r.width < 4 || r.height < 4 || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return [];
      const top = document.elementFromPoint(x, y);
      if (!top || !(el.contains(top) || top.contains(el))) return [];
      const name = `${el.getAttribute('aria-label') ?? ''} ${el.textContent} ${el.title}`.trim().slice(0, 60);
      return [{ x, y, name, id: el.dataset['testid'] ?? el.tagName.toLowerCase(), tag: el.tagName }];
    }),
  );

const STILL = ['show-back', 'show-next', 'show-oops', 'blackout-button', 'clear-all-button'];
/** Where they stand; `rests`: once the window's new size or mode has them the same for three frames, within a second. */
const standing = (page: Page, rests = false) =>
  page.evaluate(
    async ({ ids, rests }) => {
      const read = () => {
        const out: Record<string, string> = {};
        for (const id of ids) {
          const el =
            document.querySelector(`[data-testid="${id}"]`) ??
            (id === 'clear-all-button' ? document.querySelector('[data-bar-room="clear-all"]') : null);
          const r = el?.getBoundingClientRect();
          // Where Simple Mode's live column has too little room it scrolls as one (LiveColumn.tsx, since alpha.25): by the
          // wheel only, and that is not a control that moved.
          const scrolled = el?.closest('[data-testid="live-scroll"]')?.scrollTop ?? 0;
          if (r && r.width > 0) out[id] = `${r.x.toFixed(0)},${(r.y + scrolled).toFixed(0)}`;
        }
        return out;
      };
      let out = read();
      let alike = rests ? 0 : 3;
      for (const began = performance.now(); alike < 3 && performance.now() - began < 1000;) {
        await new Promise(requestAnimationFrame);
        const now = read();
        alike = JSON.stringify(now) === JSON.stringify(out) ? alike + 1 : 0;
        out = now;
      }
      const root = document.scrollingElement;
      // The live column's own parts and their heights, to say what grew when a control has moved.
      const column = document
        .querySelector('[data-testid="show-next"]')
        ?.closest('[data-testid="column-right"]');
      const parts = [...(column?.querySelectorAll('*') ?? [])].flatMap((el) => {
        const r = el.getBoundingClientRect();
        const name = el instanceof HTMLElement ? (el.dataset['testid'] ?? el.className.slice(0, 50)) : '';
        return r.height > 0 && name !== '' ? [`${name} ${r.y.toFixed(0)}+${r.height.toFixed(0)}`] : [];
      });
      return {
        out,
        rested: alike >= 3,
        parts,
        // The practice show has LIVE and the controls to itself, in places of their own (hard-monkey.ts too).
        mode: document.querySelector('[data-testid="practice-banner"]')
          ? ('practice' as const)
          : document.querySelector('[data-testid="simple-mode"]')
            ? ('simple' as const)
            : ('pro' as const),
        sideways: root ? root.scrollWidth - root.clientWidth : 0,
        long: ((globalThis as Watched).a31Watch?.long ?? []).splice(0),
        gone: document.querySelector('.console-mode-group, [data-testid="column-right"]') === null,
      };
    },
    { ids: STILL, rests },
  );

/**
 * LIVE's divider with the keyboard on it (Tab or Shift+Tab reached it) and its width now, or null. There ←, →, Home, End
 * and Enter are the divider's own (docs/design.md, Splitter; the same in alpha.32): whoever presses one asks for another
 * width of LIVE, and Back, Next and Oops go with their column. Nothing else may move them.
 */
const LIVE_DIVIDER = 'Resize the live column';
const DIVIDER_KEYS = ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter'];
const onLiveDivider = (page: Page) =>
  page.evaluate((label) => {
    const el = document.activeElement;
    return el?.getAttribute('role') === 'separator' && el.getAttribute('aria-label') === label
      ? Number(el.getAttribute('aria-valuenow'))
      : null;
  }, LIVE_DIVIDER);
/** The width its divider says LIVE has, wherever the keyboard is by now (a menu that shuts gives it back to its button). */
const liveWidth = (page: Page) =>
  page.evaluate((label) => {
    const el = document.querySelector(`[role="separator"][aria-label="${label}"]`);
    return el ? Number(el.getAttribute('aria-valuenow')) : null;
  }, LIVE_DIVIDER);
/** These stand along the window's foot: another width of LIVE is no reason for them to move. */
const AT_THE_FOOT = ['blackout-button', 'clear-all-button'];

test(`${String(STEPS)} random acts (seed ${String(SEED)}): Drashti answers after each one, and no show control moves`, async () => {
  test.setTimeout(45 * 60_000);
  const next = chance(SEED);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T;
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  const said: string[] = [];
  const acts: string[] = [];
  /** The acts that gave LIVE another width by its divider's own key, for whoever reads the run. */
  const widened: string[] = [];
  const problem = (what: string) => {
    if (said.length < 200) said.push(`${String(acts.length)} ${what}   <- ${acts.slice(-3).join(' | ')}`);
  };
  try {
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
    await setUpScreen(win, 'Main Hall', 0);
    await setUpPlaceholderShow(win, { video: true });
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
    const listen = (page: Page, name: string) => {
      page.on('pageerror', (e) => {
        problem(`${name} threw: ${e.message.slice(0, 240)}`);
      });
      page.on('console', (m) => {
        if (m.type() === 'error') problem(`${name} said an error: ${m.text().slice(0, 240)}`);
      });
      page.on('crash', () => {
        problem(`${name} crashed`);
      });
    };
    listen(win, 'the window');
    app.on('window', (page) => {
      listen(page, 'another window');
    });
    app.process().stderr?.on('data', (d: Buffer) => {
      const line = d.toString();
      if (/uncaught|unhandled/iu.test(line)) problem(`Main: ${line.slice(0, 240)}`);
    });
    await watch(win);
    let size: readonly [number, number] = SIZES[1];
    let mode: 'pro' | 'simple' | 'practice' = 'pro';
    let places = new Map<string, string>();
    let parts: string[] = [];
    let longest = 0;
    const heard = (long: Watch['long']) => {
      for (const t of long) {
        longest = Math.max(longest, t.ms);
        if (t.ms >= LONG_MS) problem(`stood still for ${String(t.ms)} ms`);
      }
    };
    // LIVE's picture and what its block gives take a new width a frame or two after the columns have it: from there on
    // nothing moves, the first act after it included. A key pressed 9 ms after a new size was blamed for those frames.
    const settle = async () => {
      const now = await standing(win, true);
      heard(now.long);
      if (!now.rested) problem('its show controls still moved a second after a new size or mode');
      places = new Map(Object.entries(now.out));
      parts = now.parts;
    };
    const resize = async () => {
      await sizeOperatorWindow(app, win, { width: size[0], height: size[1] });
      await settle();
    };
    await resize();
    for (let step = 0; step < STEPS; step++) {
      if (step % 250 === 249) {
        mode = mode === 'pro' ? 'simple' : 'pro';
        const id = pick(COLOURS);
        acts.push(`${mode} in ${id}`);
        await win.evaluate(
          async ({ m, id }) => {
            const d = (globalThis as PageGlobals).drashti;
            await d.app.setMode(m);
            await d.appearance.choose(id);
          },
          { m: mode, id },
        );
        await win.waitForFunction(
          (m) => (m === 'simple') === (document.querySelector('[data-console-mode="simple"]') !== null),
          mode,
        );
        await settle();
      }
      if (step % 80 === 79) {
        size = pick(SIZES);
        acts.push(`${String(size[0])} × ${String(size[1])}`);
        await resize();
      }
      const act = next();
      // LIVE's width as a key of its divider's own was pressed on it, or null for every other act.
      let dividerFrom: number | null = null;
      if (act < 0.72) {
        const all = (await pressable(win)).filter((b) => !NEVER.test(`${b.name} ${b.id}`));
        if (all.length === 0) {
          await win.keyboard.press('Escape');
          continue;
        }
        const b = pick(all);
        const how = next();
        acts.push(`${how < 0.88 ? 'click' : how < 0.94 ? 'double' : 'right'} ${b.id} "${b.name}"`);
        if (how < 0.88) await win.mouse.click(b.x, b.y);
        else if (how < 0.94) await win.mouse.dblclick(b.x, b.y);
        else await win.mouse.click(b.x, b.y, { button: 'right' });
        if (/INPUT|TEXTAREA/u.test(b.tag) && next() < 0.6) {
          acts.push('words typed');
          await win.keyboard.type(pick(['Placeholder', '12', 'નમૂના', 'a']));
        }
      } else if (act < 0.9) {
        const key = pick(KEYS);
        if (DIVIDER_KEYS.includes(key)) dividerFrom = await onLiveDivider(win);
        acts.push(`key ${key}${dividerFrom === null ? '' : ` on LIVE's divider, at ${String(dividerFrom)}`}`);
        await win.keyboard.press(key);
      } else {
        const [x, y] = [next() * size[0], next() * size[1]];
        acts.push(`scroll at ${x.toFixed(0)},${y.toFixed(0)}`);
        await win.mouse.move(x, y);
        await win.mouse.wheel(0, (next() - 0.4) * 900);
      }
      const began = Date.now();
      const now = await standing(win);
      const waited = Date.now() - began;
      if (waited > 1500) problem(`the window answered after ${String(waited)} ms`);
      heard(now.long);
      if (now.gone) problem('the window’s own parts are gone');
      if (now.sideways > 0) problem(`scrolls sideways by ${String(now.sideways)} px`);
      // A press on Pro, Simple or Practise changed the mode, whose controls have their own places.
      if (now.mode !== mode) {
        mode = now.mode;
        await settle();
      } else if (dividerFrom !== null && ![null, dividerFrom].includes(await liveWidth(win))) {
        // LIVE was given another width by its divider's own key: its controls stand in new places from here on, and what
        // is along the window's foot stands where it stood.
        const were = places;
        await settle();
        widened.push(
          `${String(acts.length)} ${acts.at(-1) ?? ''} (${mode} ${String(size[0])} × ${String(size[1])}): show-next ${were.get('show-next') ?? ''} -> ${places.get('show-next') ?? ''}`,
        );
        for (const id of AT_THE_FOOT) {
          const [was, at] = [were.get(id), places.get(id)];
          if (was !== undefined && at !== undefined && was !== at)
            problem(
              `${id} moved ${was} -> ${at} with LIVE's width (${mode} ${String(size[0])} × ${String(size[1])})`,
            );
        }
      } else {
        for (const [id, at] of Object.entries(now.out)) {
          const was = places.get(id);
          if (was !== undefined && was !== at) {
            const added = now.parts.filter((part) => !parts.includes(part)).slice(0, 12);
            const gone = parts.filter((part) => !now.parts.includes(part)).slice(0, 12);
            problem(
              `${id} moved ${was} -> ${at} (${mode} ${String(size[0])} × ${String(size[1])}); before: ${gone.join('; ')}; now: ${added.join('; ')}`,
            );
          }
          places.set(id, at);
        }
        parts = now.parts;
      }
      // What opened a window of its own is closed again, so the run stays with the operator's.
      if (step % 40 === 39)
        for (const page of app.windows())
          if (page !== win && /pip|editor|stream-window|help|wizard/u.test(page.url()))
            await page.close().catch(() => undefined);
    }
    // And at the end the show still goes on: the playlist opens, a slide goes up, Next takes it further.
    for (let i = 0; i < 6; i++) await win.keyboard.press('Escape');
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
    // In a narrow window the list folds to the strip beside it, which has a key for each playlist.
    const node = win.locator(
      '[data-testid="playlist-node"]:visible, [data-testid="left-rail-playlist"]:visible',
    );
    await expect(node.first(), 'the playlists are still there').toBeVisible();
  } finally {
    const out = join('test-results', 'a31-random');
    mkdirSync(out, { recursive: true });
    writeFileSync(
      join(out, `seed-${String(SEED)}.txt`),
      `${said.join('\n')}\n\n--- acts\n${acts.join('\n')}\n`,
    );
    await app.close();
  }
  console.log(
    `LIVE_WIDTHS ${String(widened.length)} asked for by key${widened.map((w) => `\n  ${w}`).join('')}`,
  );
  expect(said, 'what went wrong').toEqual([]);
});

test("LIVE's divider, reached by Tab: End widens LIVE and Back, Next and Oops go with it; Enter puts each back where it stood", async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 0);
    await setUpPlaceholderShow(win, { video: true });
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
    await sizeOperatorWindow(app, win, { width: 1920, height: 1080 });
    const before = await standing(win, true);
    expect(before.rested, 'the controls stand').toBe(true);
    // Off it and back onto it, so that the keyboard has reached it, as Shift+Tab did among the random acts.
    await win.getByRole('separator', { name: LIVE_DIVIDER }).focus();
    await win.keyboard.press('Tab');
    expect(await onLiveDivider(win), "Tab goes on from LIVE's divider").toBeNull();
    const after = await win.evaluate(() => {
      const el = document.activeElement;
      return `${el?.tagName ?? ''} ${el?.getAttribute('data-testid') ?? el?.getAttribute('aria-label') ?? ''}`;
    });
    await win.keyboard.press('Shift+Tab');
    const width = await onLiveDivider(win);
    expect(width, "the keyboard is on LIVE's divider").not.toBeNull();
    // Reached, it has moved nothing yet.
    expect((await standing(win)).out).toEqual(before.out);
    await win.keyboard.press('End');
    await expect.poll(() => onLiveDivider(win)).toBeGreaterThan(width ?? Infinity);
    const wide = await standing(win, true);
    console.log(
      `LIVE_DIVIDER by Shift+Tab from ${after}: ${String(width)} ${JSON.stringify(before.out)} -> End ${String(await onLiveDivider(win))} ${JSON.stringify(wide.out)}`,
    );
    for (const id of STILL)
      if (AT_THE_FOOT.includes(id)) expect(wide.out[id], id).toBe(before.out[id]);
      else expect(wide.out[id], id).not.toBe(before.out[id]);
    await win.keyboard.press('Enter');
    await expect.poll(() => onLiveDivider(win)).toBe(width);
    expect((await standing(win, true)).out, 'Enter puts them back').toEqual(before.out);
  } finally {
    await app.close();
  }
});
