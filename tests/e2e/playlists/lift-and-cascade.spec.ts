import { expect, type Locator, type Page, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { settled } from '../helpers/a11y';
import {
  chooseMenuItem,
  closeLibrary,
  importAndGetIds,
  openLibrary,
  type PageGlobals,
} from '../helpers/helpers';
import { inLibrarySheet, libraryAside } from '../helpers/mouse-drag';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { standsStill } from '../helpers/seeing/every-frame';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Three movements made to be seen (alpha.31; the owner, 23 Dec 2026: "this seems that not much has been used", "could be
 * more better in all sense, with buttons"): a list that opens comes in row by row, a dragged row is lifted and lands,
 * and a button or a card answers the mouse. Paint alone: whatever takes a press is where it was in its list from the first frame.
 * None of it while anything is live, for the keyboard, or with movement off. Placeholder names only.
 */
interface Play {
  /** What moved: a row's own part, or the row itself, by its words; `presses` where it is the place pressed. */
  words: string;
  presses: boolean;
  from: string;
  delay: number;
}
type Watched = typeof globalThis & { rose31?: Play[]; moved31?: string[]; took31?: number };
/** Every part of a row that comes in from off its place, as it starts, and whether its row's own box ever moved. */
const watch = (win: Page) =>
  win.evaluate(() => {
    const page = globalThis as Watched;
    page.rose31 = [];
    page.moved31 = [];
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own element below
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
      const [frames, options] = args;
      const from = Array.isArray(frames) ? String(frames[0]?.['translate'] ?? '') : '';
      const row = this.closest('li, [role="menuitem"]');
      if (/^0(?:px)? -?14px$/u.test(from) && row && typeof options === 'object') {
        page.rose31?.push({
          words: row.textContent.trim().slice(0, 24),
          presses: this.matches('button, [data-show-control]'),
          from,
          delay: options.delay ?? 0,
        });
        const pressed = row.matches('button') ? row : (row.querySelector('button') ?? row);
        // In its own list, at its own size: the Library grows out of its button as it opens, list and all
        // (motion/showpieces/pour.ts), and that is not what is asked here.
        const list = row.parentElement;
        const place = () => {
          const [at, all] = [pressed.getBoundingClientRect(), (list ?? row).getBoundingClientRect()];
          const [across, down] = [
            all.width / Math.max(list?.offsetWidth ?? 1, 1),
            all.height / Math.max(list?.offsetHeight ?? 1, 1),
          ];
          return [
            (at.left - all.left) / across,
            (at.top - all.top) / down,
            at.width / across,
            at.height / down,
          ];
        };
        const played = animate.apply(this, args);
        const during = place();
        void played.finished.then(
          () => {
            if (place().some((now, i) => Math.abs(now - (during[i] ?? 0)) > 1))
              page.moved31?.push(row.textContent);
          },
          () => undefined,
        );
        return played;
      }
      return animate.apply(this, args);
    };
  });
interface Rose {
  delays: number[];
  from: string[];
  rows: number;
}
/** The rows that came in since the last look, each with when it started, and none of them by the place it is pressed. */
async function rose(win: Page, forget = true): Promise<Rose> {
  const plays = await win.evaluate((forget) => {
    const was = (globalThis as Watched).rose31 ?? [];
    if (forget) (globalThis as Watched).rose31 = [];
    return was;
  }, forget);
  expect(plays.filter((p) => p.presses)).toEqual([]);
  return {
    delays: [...new Set(plays.map((p) => p.delay))].sort((a, b) => a - b),
    from: [...new Set(plays.map((p) => p.from))],
    rows: new Set(plays.map((p) => p.words)).size,
  };
}
/** Just these come in. Looked at again and again without being forgotten, so that a red one says what did come. */
async function rises(win: Page, want: Rose): Promise<void> {
  await expect.poll(() => rose(win, false)).toEqual(want);
  await rose(win);
}
const SIX = { delays: [0, 40, 80, 120, 160, 200], rows: 6 };
const NONE = { delays: [], from: [], rows: 0 };
/** Nothing of these movements is left on the page: no part aside, no card, no hollow, no light. */
const nothingLeft = (win: Page) =>
  expect
    .poll(() =>
      win.evaluate(
        () =>
          document.querySelectorAll(
            '[data-cascade], [data-cascade-soon], [data-lifted], [data-roomy], [data-console-drag-ghost], [data-card-edge], [data-console-magnetic-active]',
          ).length +
          [...document.querySelectorAll<HTMLElement>('[data-testid="playlist-items"] *')].filter(
            (part) => part.style.translate !== '',
          ).length,
      ),
    )
    .toBe(0);

const LIST = 'Placeholder order of service';
const ITEMS = ['Welcome', 'Dhun', 'Prarthana', 'Kirtan', 'Katha', 'Arti', 'Thal', 'Closing'];
async function start() {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
  await importAndGetIds(
    win,
    ITEMS.map((name) => {
      const file = test.info().outputPath(`Placeholder ${name}.txt`);
      writeFileSync(file, `Placeholder ${name} line\n`);
      return file;
    }),
  );
  await win.evaluate(
    async ([list, items]) => {
      const d = (globalThis as PageGlobals).drashti;
      await d.appearance.choose('s76');
      const folder = await d.playlists.create('Placeholder folder', null, true);
      if (!folder.ok) throw new Error('No folder');
      for (const name of ['One', 'Two', 'Three'])
        await d.playlists.create(`Placeholder ${name}`, folder.ids[0] ?? null, false);
      const made = await d.playlists.create(list, null, false);
      if (!made.ok || !made.ids[0]) throw new Error('No playlist');
      await d.playlists.addItems(
        made.ids[0],
        null,
        items.map((label) => ({ kind: 'header' as const, label })),
      );
    },
    [LIST, ITEMS] as const,
  );
  await expect(node(win, LIST)).toBeVisible();
  await watch(win);
  return { app, win };
}
const node = (win: Page, name: string) =>
  win.getByTestId('playlists').getByTestId('playlist-node').filter({ hasText: name });
const items = (win: Page) => win.getByTestId('open-playlist').getByTestId('playlist-item');
const labels = (win: Page) => items(win).evaluateAll((rows) => rows.map((row) => row.textContent.trim()));
const boxOf = async (at: Locator) => {
  const box = await at.boundingBox();
  if (!box) throw new Error('Not in sight');
  return box;
};
const places = (at: Locator) =>
  at.evaluateAll((rows) => rows.map((row) => Math.round(row.getBoundingClientRect().top * 10) / 10));
/** Takes a row up by its left end and holds it over another's upper half, until the line says it would land there. */
async function hold(win: Page, from: Locator, over: Locator, down = 6): Promise<void> {
  // At rest first: the Library may still be growing out of its button, and its rows with it.
  await from.scrollIntoViewIfNeeded();
  const [a, b] = [await boxOf(from), await boxOf(over)];
  const fromSheet = await inLibrarySheet(from);
  await win.mouse.move(a.x + 60, a.y + a.height / 2);
  await win.mouse.down();
  await win.mouse.move(a.x + 66, a.y + a.height / 2 - 6, { steps: 3 });
  await expect(win.locator('[data-console-drag-ghost]')).toBeVisible();
  await libraryAside(win, fromSheet);
  await win.mouse.move(b.x + 80, b.y + down, { steps: 8 });
  // Chromium tells a row first that a drag has entered it, and that it is over it only at the next movement: a hand is
  // never quite still, and the system says it again and again besides.
  for (const by of [81, 82]) await win.mouse.move(b.x + by, b.y + down);
  await expect(over.locator('xpath=ancestor::li[1]')).toHaveAttribute('data-drop', 'before');
}

test('a list opened by the mouse comes in row by row, once, and is pressed where it is', async () => {
  test.setTimeout(90_000);
  const { app, win } = await start();
  try {
    await win.getByTestId('library-button').click();
    await rises(win, { ...SIX, from: ['0 14px'] });
    await nothingLeft(win);

    // Not for a letter typed in the search, nor as it is emptied again. Filled and emptied without a key, so that the
    // mouse is still the last thing used: a key alone would keep every list still, and this would prove nothing.
    const search = win.getByTestId('library-search');
    await search.fill('Placeholder');
    await expect(win.getByTestId('presentation-list')).toHaveCount(0);
    await search.fill('');
    await expect(win.getByTestId('presentation-list')).toBeVisible();
    expect(await rose(win)).toEqual(NONE);
    await closeLibrary(win);

    // A playlist's rows are show controls: what is drawn on them comes in, and the button never moves.
    await node(win, LIST).click();
    await rises(win, { ...SIX, from: ['0 14px'] });
    await expect(items(win)).toHaveCount(ITEMS.length);
    await nothingLeft(win);

    // A folder's playlists drop out of it.
    const folder = win
      .getByTestId('playlists')
      .getByRole('button', { name: 'Placeholder folder', exact: true });
    // Where the computer is too busy to show them within half a second they are simply there, and that is right
    // (library/list/filter-motion.ts): only a folder opened in time says anything here.
    let took = Infinity;
    for (let tries = 0; took > 500 && tries < 5; tries++) {
      if ((await node(win, 'Placeholder Two').count()) > 0) await folder.click();
      await expect(node(win, 'Placeholder Two')).toHaveCount(0);
      await rose(win);
      await win.evaluate(() => {
        const page = globalThis as Watched;
        delete page.took31;
        const press = () => {
          const at = performance.now();
          const shown = new MutationObserver(() => {
            if (!document.querySelector('[data-testid="playlists"]')?.textContent.includes('Placeholder Two'))
              return;
            page.took31 = performance.now() - at;
            shown.disconnect();
          });
          shown.observe(document.body, { childList: true, subtree: true });
        };
        addEventListener('click', press, { capture: true, once: true });
      });
      await folder.click();
      await expect(node(win, 'Placeholder Two')).toHaveCount(1);
      took = await win.evaluate(() => (globalThis as Watched).took31 ?? Infinity);
    }
    expect(took, 'a folder took more than half a second to open, five times').toBeLessThanOrEqual(500);
    await rises(win, { delays: [0, 40, 80], from: ['0 -14px'], rows: 3 });
    await nothingLeft(win);
    expect(await win.evaluate(() => (globalThis as Watched).moved31)).toEqual([]);
  } finally {
    await app.close();
  }
});

test('a row in the hand is a card over a hollow, the others make way, and it lands or flies back', async () => {
  test.setTimeout(90_000);
  const { app, win } = await start();
  try {
    await node(win, LIST).click();
    await expect(items(win)).toHaveCount(ITEMS.length);
    await nothingLeft(win);
    const before = await places(items(win));

    await hold(win, items(win).nth(5), items(win).nth(2));
    const card = win.locator('[data-console-drag-ghost]');
    await expect(card).toHaveCSS('scale', '1.05');
    expect(
      Math.abs(await card.evaluate((node) => Number.parseFloat(node.style.rotate || '0'))),
    ).toBeLessThanOrEqual(8);
    await expect(card.locator('[data-drag-shadow]')).toHaveCSS('opacity', '1');
    const source = items(win).nth(5);
    await expect(source.locator('> *').first()).toHaveCSS('opacity', '0');
    // The rows beside the line are drawn aside, 10 px and less further off, and not one of them has moved.
    const drawn = () =>
      items(win).evaluateAll((rows) => rows.map((row) => getComputedStyle(row.children[0] ?? row).translate));
    await expect
      .poll(drawn)
      .toEqual(['0px -5px', '0px -10px', '0px 10px', '0px 5px', '0px 2px', 'none', 'none', 'none']);
    expect(await places(items(win))).toEqual(before);

    await win.mouse.up();
    const landed = ['Welcome', 'Dhun', 'Arti', 'Prarthana', 'Kirtan', 'Katha', 'Thal', 'Closing'];
    await expect.poll(() => labels(win)).toEqual(landed);
    await nothingLeft(win);

    // Held still on a row's words until they have made way, it is over the row's edge as it is let go: taken there too.
    const taken = [...landed.slice(0, 2), 'Thal', ...landed.slice(2, 6), 'Closing'];
    await hold(win, items(win).nth(6), items(win).nth(2), 15);
    await expect.poll(() => drawn().then((all) => all[2])).toBe('0px 10px');
    const under = await boxOf(items(win).nth(2));
    expect(
      await win.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [
        under.x + 82,
        under.y + 15,
      ] as const),
    ).toBe('BUTTON');
    await win.mouse.up();
    await expect.poll(() => labels(win)).toEqual(taken);
    await nothingLeft(win);

    // Let go where nothing takes it, it flies back, and nothing has changed.
    await hold(win, items(win).nth(4), items(win).nth(1));
    await win.mouse.move(700, 8, { steps: 4 });
    await win.mouse.up();
    await nothingLeft(win);
    expect(await labels(win)).toEqual(taken);
    expect(
      await items(win)
        .nth(4)
        .evaluate((row) => row.style.opacity),
    ).toBe('');

    // From the Library, beside the playlist: it lands as a row of its own.
    const sheet = await openLibrary(win);
    await standsStill(win, ['[data-testid="library-sheet"] [data-testid="presentation-row"]'], 'the Library');
    await hold(win, sheet.getByTestId('presentation-row').first(), items(win).nth(3));
    await expect(card).toHaveCSS('scale', '1.05');
    await win.mouse.up();
    await expect(items(win)).toHaveCount(ITEMS.length + 1);
    await nothingLeft(win);
  } finally {
    await app.close();
  }
});

test('a light runs along the edge of the card pointed at, and is gone with the mouse', async () => {
  const { app, win } = await start();
  try {
    await chooseMenuItem(app, 'appearance-window');
    const choice = win.getByTestId('appearance-dialog').getByTestId('appearance-choice').first();
    // The window opens at the colour chosen, and there are others over it now. At rest first: the panel comes in from the
    // right, and its cards with it.
    await choice.scrollIntoViewIfNeeded();
    await expect(choice).toBeInViewport({ ratio: 1 });
    await settled(win);
    const box = await boxOf(choice);
    await win.mouse.move(box.x + 12, box.y + 12, { steps: 2 });
    const light = choice.locator('[data-card-edge] > i');
    await expect(light).toHaveCount(1);
    const at = () => light.evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).e);
    const left = await at();
    await win.mouse.move(box.x + box.width - 12, box.y + 12, { steps: 4 });
    await expect.poll(at).toBeGreaterThan(left + box.width / 2);
    // Where it is pressed has not moved.
    expect(await boxOf(choice)).toEqual(box);
    await win.keyboard.press('Escape');
    await win.mouse.move(720, 600);
    await nothingLeft(win);
  } finally {
    await app.close();
  }
});

test('none of it while something is live, from the keyboard, or with movement off', async () => {
  test.setTimeout(90_000);
  const { app, win } = await start();
  try {
    // Opened by a key, the Library is there at once.
    await win.getByTestId('library-button').focus();
    await win.keyboard.press('Enter');
    await expect(win.getByTestId('presentation-row').first()).toBeVisible();
    expect(await rose(win)).toEqual(NONE);
    await closeLibrary(win);

    await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'showMessage',
        message: { id: 'placeholder', text: 'Placeholder message' },
      }),
    );
    await expect(win.getByTestId('live-text')).not.toContainText('Nothing live');
    await node(win, LIST).click();
    await expect(items(win)).toHaveCount(ITEMS.length);
    expect(await rose(win)).toEqual(NONE);
    const drawnAside = () =>
      win.evaluate(() => document.querySelectorAll('[data-lifted], [data-roomy]').length);
    await hold(win, items(win).nth(5), items(win).nth(2));
    await expect(win.locator('[data-console-drag-ghost]')).toHaveCSS('scale', '1.02');
    expect(await drawnAside()).toBe(0);
    await win.mouse.up();
    await expect.poll(() => labels(win).then((all) => all[2])).toBe('Arti');
    await nothingLeft(win);

    await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await win.getByTestId('library-button').click();
    await expect(win.getByTestId('presentation-row').first()).toBeVisible();
    expect(await rose(win)).toEqual(NONE);
    await nothingLeft(win);
  } finally {
    await app.close();
  }
});
