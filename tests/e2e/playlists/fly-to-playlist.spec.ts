import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { closeLibrary, dropFiles, importAndGetIds, openLibrary, type PageGlobals } from '../helpers/helpers';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * What is added to a playlist flies there (the owner's pictures; motion/cards/fly.ts), and the Import button fills with the
 * true count of files done (library/import/import-store.ts). A flight takes no press and leaves nothing behind; none flies for
 * the keyboard, for a drop, while anything is live or with movement off, and the add is the same each time. The count in
 * the button is there for everyone. Placeholder names only.
 */
interface Flown {
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** Whether it goes in an arc: somewhere on its way it is well off the straight line. */
  arc: boolean;
  /** Its picture's own size, and what is behind the slide in it: never an empty frame. */
  picture: { width: number; height: number; ground: string };
  takesPresses: boolean;
}
type Seen = typeof globalThis & {
  flown31: Flown[];
  bounced31: number;
  button31: {
    state: string | null;
    morph: string | null;
    share: number | null;
    /** What a screen reader hears of it as it shows its tick. */
    ticked: string | null;
  }[];
  changed31: number;
};

/** A row's own picture, 16 by 9: its slide on black, or its icon until that is read, and never seen through. */
const isPicture = (seen: Flown | undefined) => {
  expect(seen?.picture).toMatchObject({ width: 80, height: 45 });
  expect(seen?.picture.ground).not.toMatch(/^(?:none|transparent|rgba\(0, 0, 0, 0\))$/u);
};

/** Everything here lasts under two seconds, so the page itself keeps count. */
async function watch(win: Page): Promise<void> {
  await win.evaluate(() => {
    const seen = globalThis as unknown as Seen & PageGlobals;
    Object.assign(seen, { flown31: [], bounced31: 0, button31: [], changed31: performance.now() });
    seen.drashti.engine.onMessage(() => (seen.changed31 = performance.now()));
    const place = (frame: Keyframe | undefined) => {
      const [, x, y] = /translate\(([-\d.]+)px, ([-\d.]+)px\)/u.exec(String(frame?.['transform'])) ?? [];
      return { x: Number(x), y: Number(y) };
    };
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes)
          if (node instanceof HTMLElement && node.dataset['showpiece31'] === 'fly') {
            const effect = node.getAnimations()[0]?.effect;
            const way = effect instanceof KeyframeEffect ? effect.getKeyframes().map(place) : [];
            const [from, to] = [place(undefined), place(undefined)];
            Object.assign(from, way[0]);
            Object.assign(to, way.at(-1));
            const long = Math.hypot(to.x - from.x, to.y - from.y);
            const box = node.querySelector<HTMLElement>('[data-item-preview]');
            seen.flown31.push({
              picture: {
                width: box?.offsetWidth ?? 0,
                height: box?.offsetHeight ?? 0,
                ground: box ? getComputedStyle(box).backgroundColor : 'none',
              },
              from,
              to,
              arc: way.some(
                (p) =>
                  Math.abs((to.x - from.x) * (from.y - p.y) - (from.x - p.x) * (to.y - from.y)) / long > 30,
              ),
              takesPresses: getComputedStyle(node).pointerEvents !== 'none',
            });
          }
    }).observe(document.body, { childList: true });
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own element below
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...given) {
      if (this.matches('[data-row-icon31]')) seen.bounced31++;
      return animate.apply(this, given);
    };
  });
}
/** The flights since the last look. */
const flown = (win: Page) =>
  win.evaluate(() => (globalThis as unknown as Seen).flown31.splice(0, Number.POSITIVE_INFINITY));
/** The window keeps still for 0.8 s after anything changes on the screens (QUIET_MS, ui/movement/motion.ts). */
const quiet = async (win: Page) => {
  await win.waitForFunction(() => performance.now() - (globalThis as unknown as Seen).changed31 > 850);
};
/** Two frames on, by when a flight would have left. */
const drawn = (win: Page) =>
  win.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
async function nothingLeft(win: Page): Promise<void> {
  await expect(win.locator('[data-showpiece31]')).toHaveCount(0);
  await expect(win.locator('[data-lands31]')).toHaveCount(0);
  await expect(win.locator('[data-roll-figures31]')).toHaveCount(0);
}
const middle = async (win: Page, selector: string) =>
  win
    .locator(selector)
    .last()
    .evaluate((el) => {
      const box = el.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    });
const near = (a: { x: number; y: number } | undefined, b: { x: number; y: number }) => {
  expect(Math.hypot((a?.x ?? NaN) - b.x, (a?.y ?? NaN) - b.y)).toBeLessThan(3);
};
const items = (win: Page) => win.getByTestId('open-playlist').locator('[data-item-row]');
const playlist = (win: Page) => win.getByTestId('playlist-node').filter({ hasText: 'Placeholder sabha' });
const song = (win: Page, name: string) => win.getByTestId('presentation-row').filter({ hasText: name });

function songs(count: number, name: string): string[] {
  const folder = test.info().outputPath(name);
  mkdirSync(folder, { recursive: true });
  return Array.from({ length: count }, (_, i) => {
    const file = join(folder, `${name} ${String(i + 1).padStart(3, '0')}.txt`);
    writeFileSync(file, `${name} ${String(i + 1)} line one\n\n${name} ${String(i + 1)} line two\n`);
    return file;
  });
}
const pickNext = (app: ElectronApplication, files: string[]) =>
  app.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths });
  }, files);

async function start() {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
  await importAndGetIds(win, songs(3, 'Placeholder song'));
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    await d.appearance.choose('s76');
    await d.playlists.create('Placeholder sabha', null, false);
    await d.engine.dispatch({ type: 'clearAll' });
  });
  await playlist(win).click();
  await expect(items(win)).toHaveCount(0);
  await watch(win);
  return { app, win };
}

/** So many that the window draws while they come: 150 were in after 75 ms, between two of its pictures. */
const MANY = 900;
/** What the Import button showed from its press to its tick, each time it changed. */
async function importMany(app: ElectronApplication, win: Page, files: string[]) {
  await pickNext(app, files);
  // One button with two names: with its tick it says "Import… — Done" (ui/buttons/Button.tsx).
  const button = (await openLibrary(win)).getByRole('button', { name: /^Import…(?: — Done)?$/u });
  await button.evaluate((el) => {
    const seen = globalThis as unknown as Seen;
    seen.button31 = [];
    const look = () => {
      const fill = el.querySelector<HTMLElement>('[data-console-work30="known"] > span');
      const share = /scaleX\(([\d.]+)\)/u.exec(fill?.style.transform ?? '')?.[1];
      seen.button31.push({
        state: el.getAttribute('data-console-work-state30'),
        morph: el.getAttribute('data-console-work-morph30'),
        share: share === undefined ? null : Number(share),
        ticked: el.querySelector('[data-console-work-label30][data-done]')
          ? el.getAttribute('aria-label')
          : null,
      });
    };
    new MutationObserver(look).observe(el, { subtree: true, childList: true, attributes: true });
  });
  await button.click();
  await win.getByRole('menuitem', { name: 'Files…' }).click();
  await expect(button).toHaveAttribute('data-console-work-state30', 'busy');
  await expect(button).toHaveAttribute('data-console-work-state30', 'done', { timeout: 60_000 });
  // Its tick is there for a moment only, so it is asked of what the page saw.
  await expect
    .poll(() => win.evaluate(() => (globalThis as unknown as Seen).button31.map((s) => s.ticked)))
    .toContain('Import… — Done');
  const seen = await win.evaluate(() => (globalThis as unknown as Seen).button31);
  const shares = seen.flatMap((s) => (s.share === null ? [] : [s.share]));
  // Files done only ever grow, and were seen part-way, not only at nought and at the end.
  expect(shares).toEqual([...shares].sort((a, b) => a - b));
  expect(shares.filter((s) => s > 0 && s < 1).length).toBeGreaterThan(0);
  // Every time it was looked at with a count while it worked; with its tick it is the button again.
  await expect(button).not.toHaveAttribute('data-console-work-morph30');
  return new Set(seen.filter((s) => s.state === 'busy' && s.share !== null).map((s) => s.morph));
}

test('an add flies in an arc from its press to its place, several as a fan of five at most, and an import fills its button', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    // From the library, whose sheet covers the list of playlists: onto the new row's own picture.
    await openLibrary(win);
    await song(win, 'song 001').click();
    const add = win.getByTestId('add-to-playlist');
    const press = await middle(win, '[data-testid="add-to-playlist"]');
    await quiet(win);
    await add.click();
    await expect(items(win)).toHaveCount(1);
    await expect.poll(() => win.evaluate(() => (globalThis as unknown as Seen).flown31.length)).toBe(1);
    const [one] = await flown(win);
    expect(one).toMatchObject({ arc: true, takesPresses: false });
    isPicture(one);
    near(one?.from, press);
    near(one?.to, await middle(win, '[data-item-row] [data-item-preview]'));
    await nothingLeft(win);

    // From a row's own menu: from the menu's entry, under the hand.
    await song(win, 'song 002').click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Add to “Placeholder sabha”' }).click();
    await expect(items(win)).toHaveCount(2);
    await expect.poll(() => win.evaluate(() => (globalThis as unknown as Seen).flown31.length)).toBe(1);
    await flown(win);
    await nothingLeft(win);
    await closeLibrary(win);

    // The list in sight: seven files as a fan of five, into the playlist's own row, whose picture alone bounces.
    const row = playlist(win);
    const count = row.locator('[data-roll-number30]');
    const at = await row.boundingBox();
    await win.evaluate(() => ((globalThis as unknown as Seen).bounced31 = 0));
    await pickNext(app, songs(7, 'Placeholder arti'));
    await win.getByTestId('open-playlist').getByRole('button', { name: 'Add files…' }).first().click();
    await expect(items(win)).toHaveCount(9, { timeout: 30_000 });
    const fan = await flown(win);
    expect(fan).toHaveLength(5);
    const icon = await middle(
      win,
      '[data-testid="playlist-node"]:has-text("Placeholder sabha") [data-row-icon31]',
    );
    for (const each of fan) {
      near(each.to, icon);
      isPicture(each);
    }
    await expect.poll(() => win.evaluate(() => (globalThis as unknown as Seen).bounced31)).toBe(5);
    await nothingLeft(win);
    expect(await row.boundingBox()).toEqual(at);
    await expect(count).toHaveText('9');

    expect(await importMany(app, win, songs(MANY, 'Placeholder kirtan'))).toEqual(new Set(['bar']));
  } finally {
    await app.close();
  }
});

test('nothing flies for the keyboard, a drop, while something is live or with movement off; the import still shows its count', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    const none = async (count: number) => {
      await expect(items(win)).toHaveCount(count);
      await drawn(win);
      expect(await flown(win)).toEqual([]);
      await nothingLeft(win);
    };
    await openLibrary(win);
    await song(win, 'song 001').click();
    await quiet(win);
    await win.getByTestId('add-to-playlist').press('Enter');
    await none(1);

    await win.mouse.move(700, 500);
    await dropFiles(win, win.getByTestId('playlist-items'), songs(2, 'Placeholder dropped'), {
      overlay: false,
    });
    await none(3);

    await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'showMessage',
        message: { id: 'placeholder', text: 'Placeholder message' },
      }),
    );
    await expect(win.getByTestId('live-text')).not.toContainText('Nothing live');
    await song(win, 'song 002').click();
    await quiet(win);
    await win.getByTestId('add-to-playlist').click();
    await none(4);

    await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
    await expect(win.getByTestId('live-text')).toContainText('Nothing live');
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await song(win, 'song 003').click();
    await quiet(win);
    await win.getByTestId('add-to-playlist').click();
    await none(5);
    // The count is information: a still bar at the button's foot, the button itself as it always is.
    expect(await importMany(app, win, songs(MANY, 'Placeholder kirtan'))).toEqual(new Set(['count']));
  } finally {
    await app.close();
  }
});
