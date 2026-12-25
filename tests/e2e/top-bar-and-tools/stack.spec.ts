import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { NETWORK_ENV, networkOn } from '../helpers/shows/devices';
import { openPlaylist } from '../helpers/seeing/hall-looks';
import { dropFiles, holdStill, openLibrary, outputPages, type PageGlobals } from '../helpers/helpers';
import { selectLiveTool } from '../helpers/seeing/live-tools';
import { pointAtNotices } from '../helpers/seeing/notices';
import { launchMotionApp, owner } from '../helpers/operator-motion-native';
import { qrIn, wholePicture } from '../access/wifi-exit-private';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Four of the owner's twenty (23 Dec 2026): notices that stand at once lie as a stack of cards, a light goes round a search
 * box clicked into and round the card of a screen that comes on, and the card with a phone's QR code leans toward the
 * mouse. The stack is information and is there live too, without movement; the rest plays only while nothing is live, never
 * for the keyboard, never with reduced motion. Placeholder words only; no code or address is ever printed.
 */
type Action = Parameters<PageGlobals['drashti']['engine']['dispatch']>[0];
const dispatch = (win: Page, action: Action) =>
  win.evaluate((a) => (globalThis as PageGlobals).drashti.engine.dispatch(a), action);
const LIVE: Action = { type: 'showMessage', message: { id: 'placeholder', text: 'Placeholder message' } };

async function start(env: Record<string, string> = {}) {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively', ...env });
  const errors: string[] = [];
  win.on('pageerror', (e) => errors.push(e.message));
  await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
  await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('s76'));
  await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'on');
  await quiet(win);
  return { app, win, errors };
}
/** The window keeps still for 0.8 s after anything changes on the screens (QUIET_MS, ui/movement/motion.ts). */
const quiet = (win: Page) =>
  expect
    .poll(async () => (await owner(win)).sinceShow ?? 0, 'the window’s own quiet after the show changed')
    .toBeGreaterThan(800);
const boxOf = async (part: Locator) => {
  const box = await part.boundingBox();
  if (!box) throw new Error('not on screen');
  return box;
};

/** `count` files refused by a watched folder, then what the window itself says, as the main process tells them. */
const tell = (app: ElectronApplication, count: number, text: string | null) =>
  app.evaluate(
    ({ BrowserWindow }, { count, text }) => {
      const refused = Array.from({ length: count }, (_, i) => ({
        name: `Placeholder file ${String(i + 1)} with a name longer than its line.odt`,
        reason: 'Drashti doesn’t read .odt files.',
      }));
      for (const w of BrowserWindow.getAllWindows()) {
        if (!w.webContents.getURL().includes('index.html')) continue;
        if (count > 0) w.webContents.send('library:automatic-import-notice', { refused });
        if (text !== null) w.webContents.send('app:notice', { text });
      }
    },
    { count, text },
  );
const cards = (win: Page) => win.locator('[data-stand]');
const front = (win: Page) => win.locator("[data-stand='front']");
const open = (win: Page, is: '0' | '1') => expect(win.locator('[data-stack]')).toHaveCSS('--open', is);
/** Nothing of the stack is on its way. */
const still = (win: Page, stack = win.locator('[data-stack]')) =>
  expect
    .poll(() =>
      stack.evaluate(
        (area) =>
          area
            .getAnimations({ subtree: true })
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity && a.playState === 'running')
            .length,
      ),
    )
    .toBe(0);
/** Every movement of the cards since the page was told to look. */
const travels = (win: Page) =>
  win.evaluate(() => {
    const w = globalThis as typeof globalThis & { travels31?: string[] };
    const was = w.travels31 ?? [];
    if (!w.travels31)
      for (const kind of ['animationstart', 'transitionrun'] as const)
        document.addEventListener(kind, (event) => {
          if (!(event.target instanceof Element) || !event.target.matches('[data-stand]')) return;
          w.travels31?.push(event instanceof AnimationEvent ? event.animationName : event.type);
        });
    w.travels31 = [];
    return was;
  });
const settledFrames = (win: Page) =>
  win.evaluate(async () => {
    for (let frame = 0; frame < 20; frame++) await new Promise((drawn) => requestAnimationFrame(drawn));
  });

test('notices that stand at once lie as a stack of cards, say how many wait, open under the pointer, at a press and for the keyboard, and close again', async () => {
  test.setTimeout(90_000);
  const { app, win, errors } = await start();
  try {
    await win.mouse.move(10, 400);
    const controls = async () => [
      await boxOf(win.getByTestId('show-back')),
      await boxOf(win.getByTestId('show-next')),
    ];
    const stood = await controls();
    await tell(app, 5, null);
    await expect(win.getByTestId('import-notice')).toHaveCount(4);
    await tell(app, 0, 'Placeholder news of the window');

    // The newest whole in front, two edges over it, and how many wait: three more lines, a fourth, and one not drawn.
    await expect(front(win)).toHaveText(/Placeholder news of the window/u);
    await expect(cards(win)).toHaveCount(5);
    const pill = win.getByTestId('notices-more');
    await expect(pill).toHaveText('5 more');
    await open(win, '0');
    await still(win);
    const whole = await boxOf(front(win));
    const edges = await cards(win).evaluateAll((all) =>
      all
        .filter(
          (card) => card.getAttribute('data-stand') === 'behind' && getComputedStyle(card).opacity !== '0',
        )
        .map((card) => card.getBoundingClientRect())
        .map(({ top, left, width }) => ({ top, left, width })),
    );
    expect(edges).toHaveLength(2);
    for (const edge of edges) {
      expect(edge.top, 'an edge shows over the front card').toBeLessThan(whole.y - 5);
      expect(edge.width, 'and is a little narrower').toBeLessThan(whole.width - 8);
    }
    // Folded, all of them are still there to be read out.
    await expect(win.getByRole('button', { name: 'Dismiss import notice', exact: true })).toHaveCount(4);
    // “5 more” is hit 32 px tall, though it is drawn smaller.
    const drawn = await boxOf(pill);
    expect(drawn.y + drawn.height, 'it stands over the front card, not on its words').toBeLessThan(
      whole.y + 2,
    );
    const middle = drawn.y + drawn.height / 2;
    for (const y of [middle - 15, middle + 15])
      expect(
        await pill.evaluate((button, at) => button.contains(document.elementFromPoint(at.x, at.y)), {
          x: drawn.x + drawn.width / 2,
          y,
        }),
        `hit ${String(Math.round(y - middle))} px from its middle`,
      ).toBe(true);

    // Pointed at: each whole, none over another, the front one where it was.
    await pointAtNotices(win);
    await still(win);
    const boxes = await cards(win).evaluateAll((all) =>
      all
        .map((card) => card.getBoundingClientRect())
        .sort((a, b) => a.top - b.top)
        .map(({ top, bottom }) => ({ top, bottom })),
    );
    boxes.reduce((over, card) => {
      expect(card.top, 'no card lies over another').toBeGreaterThanOrEqual(over.bottom);
      return card;
    });
    expect((await boxOf(front(win))).y).toBeCloseTo(whole.y, 0);
    // Whole across too: a long line never makes a card wider than the place it lies in.
    const area = await boxOf(win.getByTestId('notice-area'));
    for (const card of await cards(win).all()) {
      const { x, width } = await boxOf(card);
      expect(x).toBeGreaterThanOrEqual(area.x);
      expect(x + width).toBeLessThanOrEqual(area.x + area.width);
    }
    expect(await controls(), 'Back and Next never move').toEqual(stood);

    // One further back is dismissed where it lies, by a press.
    const second = cards(win).filter({ hasText: 'Placeholder file 2' });
    await second.getByRole('button', { name: 'Dismiss import notice' }).click();
    await expect(second).toHaveCount(0);
    await open(win, '1');

    // Left, it folds; "more" opens it, and it stays open though the pointer goes.
    await win.mouse.move(10, 400);
    await open(win, '0');
    await still(win);
    const more = await boxOf(pill);
    await win.mouse.click(more.x + more.width / 2, more.y + more.height / 2);
    await open(win, '1');
    await win.mouse.move(10, 400);
    await settledFrames(win);
    await settledFrames(win);
    await open(win, '1');
    await pill.evaluate((button: HTMLElement) => button.blur());
    await open(win, '0');

    // The keyboard in a card behind: open at once, and none of them travels.
    await still(win);
    await win.keyboard.press('Shift');
    await travels(win);
    const last = win.getByRole('button', { name: 'Dismiss import notice', exact: true }).first();
    await last.focus();
    await open(win, '1');
    await expect(last).toBeInViewport({ ratio: 1 });
    await settledFrames(win);
    expect(await travels(win)).toEqual([]);

    // Dismissed to the last one, which stands as a notice alone always did.
    for (let left = await win.getByTestId('import-notice').count(); left > 0; left--)
      await win.getByRole('button', { name: 'Dismiss import notice', exact: true }).first().press('Enter');
    await expect(win.getByTestId('import-notice')).toHaveCount(0);
    await expect(win.locator('[data-stack]')).toHaveCount(0);
    await expect(pill).toHaveCount(0);
    await expect(win.getByTestId('operator-notice')).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('live, and with reduced motion, the notices still lie as a stack and open, and no card travels', async () => {
  test.setTimeout(90_000);
  const { app, win, errors } = await start();
  try {
    await win.mouse.move(10, 400);
    await tell(app, 3, 'Placeholder news of the window');
    await expect(cards(win)).toHaveCount(4);
    // It would be seen: with nothing live they travel.
    await still(win);
    await travels(win);
    await pointAtNotices(win);
    await still(win);
    expect(await travels(win)).toContain('fan');
    await win.mouse.move(10, 400);
    await open(win, '0');
    await still(win);

    for (const how of ['live', 'reduced'] as const) {
      if (how === 'live') {
        await dispatch(win, LIVE);
        await expect(win.getByTestId('live-text')).not.toContainText('Nothing live');
      } else {
        await dispatch(win, { type: 'clearAll' });
        await win.emulateMedia({ reducedMotion: 'reduce' });
        await quiet(win);
      }
      await expect(win.locator('[data-stack][data-moves31]')).toHaveCount(0);
      await travels(win);
      await pointAtNotices(win);
      await settledFrames(win);
      await win.mouse.move(10, 400);
      await open(win, '0');
      await settledFrames(win);
      expect(await travels(win), how).toEqual([]);
    }
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

/** Every light that went round something, by what it hung on, and whether it took presses. */
async function watchLights(win: Page): Promise<() => Promise<string[]>> {
  await win.evaluate(() => {
    const w = globalThis as typeof globalThis & { lights31?: string[] };
    w.lights31 = [];
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes) {
          if (!(node instanceof HTMLElement) || node.dataset['answerLayer'] !== 'edge-light') continue;
          const name = node.style.getPropertyValue('position-anchor');
          const on = [...document.querySelectorAll<HTMLElement>('[style*="anchor-name"]')].find(
            (part) => part.style.getPropertyValue('anchor-name') === name,
          );
          const presses = getComputedStyle(node).pointerEvents === 'none' ? '' : ' takes presses';
          w.lights31?.push(`${on?.dataset['testid'] ?? on?.localName ?? 'nothing'}${presses}`);
        }
    }).observe(document.body, { childList: true });
  });
  return () =>
    win.evaluate(() => {
      const w = globalThis as typeof globalThis & { lights31?: string[] };
      const was = w.lights31 ?? [];
      w.lights31 = [];
      return was;
    });
}
const lightsGone = (win: Page) => expect(win.locator("[data-answer-layer='edge-light']")).toHaveCount(0);

test('a light goes once round a search box clicked into and leaves its clear edge; not for a key, live, or with reduced motion', async () => {
  test.setTimeout(90_000);
  const { app, win, errors } = await start();
  try {
    await openLibrary(win);
    const search = win.getByTestId('library-search');
    const lights = await watchLights(win);
    const edge = () => search.evaluate((box) => [getComputedStyle(box).outlineStyle, box.style.outlineColor]);
    const leave = async () => {
      await search.evaluate((box) => (box as HTMLElement).blur());
      await settledFrames(win);
    };

    await search.click();
    await expect.poll(lights).toEqual(['library-search']);
    // It takes typing while the light is on its way.
    await win.keyboard.type('Placeholder');
    await expect(search).toHaveValue('Placeholder');
    await lightsGone(win);
    expect((await edge())[1], 'the box has its own edge back').toBe('');
    expect((await edge())[0], 'and shows it while it is in use').not.toBe('none');
    // Clicked again while in use: nothing more.
    await search.click();
    await settledFrames(win);
    expect(await lights()).toEqual([]);

    await leave();
    await win.keyboard.press('Shift');
    await search.focus();
    await settledFrames(win);
    expect(await lights(), 'given the hand by a key').toEqual([]);

    await leave();
    await dispatch(win, LIVE);
    await quiet(win);
    await search.click();
    await settledFrames(win);
    expect(await lights(), 'while live').toEqual([]);

    await leave();
    await dispatch(win, { type: 'clearAll' });
    await quiet(win);
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await search.click();
    await settledFrames(win);
    expect(await lights(), 'with reduced motion').toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

/** Drashti's pretend displays, set by themselves, their outputs windows (tests/e2e/screens/screens-set-themselves.spec.ts). */
const DISPLAYS = {
  DRASHTI_TEST_AUTO_SCREENS: 'pretend',
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_TEST_DISPLAY_CHANGES: '1',
  DRASHTI_TEST_DISPLAY_SERIALS: 'PJ-A,PJ-B',
};
const plugIn = (app: ElectronApplication, n: number) =>
  app.evaluate((_electron, count) => {
    (globalThis as { drashtiTestDisplays?: (n: number) => void }).drashtiTestDisplays?.(count);
  }, n);

/** The place, the front message and every card that is drawn there, as they are seen (px of each in sight). */
const seenInPlace = (win: Page) =>
  win.getByTestId('notice-place').evaluate((place) => {
    const at = place.getBoundingClientRect();
    const dock = place.closest('[data-testid="tool-dock"]')?.getBoundingClientRect();
    const seen = (part: Element) => {
      const { top, bottom, height } = part.getBoundingClientRect();
      const inSight = Math.min(bottom, at.bottom) - Math.max(top, at.top);
      return inSight <= 0.5
        ? 'out of sight'
        : inSight >= height - 1
          ? 'whole'
          : `${String(inSight)} of ${String(height)}`;
    };
    const hit = (part: Element) => {
      const { left, top, width, height } = part.getBoundingClientRect();
      return part.contains(document.elementFromPoint(left + width / 2, top + height / 2));
    };
    const front = place.querySelector("[data-stand='front']");
    const dismiss = front?.querySelector('[aria-label^="Dismiss"]');
    const more = place.querySelector('[data-testid="notices-more"]');
    return {
      underHeader: dock ? at.top - dock.top : null,
      front: front ? seen(front) : 'none',
      pressed: dismiss ? hit(dismiss) : false,
      more: more ? { words: more.textContent, seen: seen(more), hit: hit(more) } : null,
      // The status cards; those that lie behind the front message are its edges, not cards of their own.
      status: [...place.querySelectorAll('[data-testid="status-cards"] [data-notice-card]')]
        .filter((card) => card.getBoundingClientRect().height > 0)
        .map(seen),
    };
  });

test('Pro Mode, under Stage off, the screens’ line and N items not imported: the front message is whole and can be pressed, and no card is cut through, a tool open or none', async () => {
  test.setTimeout(150_000);
  const { app, win, errors } = await start(DISPLAYS);
  try {
    // The owner's walk of 23 Dec: a hall screen plugged in, Stage off, and files dropped that Drashti does not read.
    await plugIn(app, 1);
    await expect(win.getByTestId('screens-said')).toBeVisible();
    const off = await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.screenSwitches.turn('stage', false),
    );
    expect(off.ok).toBe(true);
    await expect(win.getByTestId('switch-off-stage')).toHaveCount(1);
    await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.playlists.create('Placeholder evening', null, false),
    );
    await openPlaylist(win, 'Placeholder evening');
    const files = (count: number) =>
      Array.from({ length: count }, (_, i) => {
        const path = test.info().outputPath(`Placeholder saved page ${String(i + 1)}.html`);
        writeFileSync(path, '<p>Placeholder</p>');
        return path;
      });
    const still31 = async () => [
      await boxOf(win.getByTestId('live-preview')),
      await boxOf(win.getByTestId('show-back')),
      await boxOf(win.getByTestId('show-next')),
      await boxOf(win.getByTestId('show-oops')),
    ];
    const imports = win.getByTestId('import-notice');
    const timers = win.getByTestId('tool-rail-timers');

    for (const [width, height] of [
      [1440, 831],
      [1280, 720],
      [1024, 645],
      [1366, 540],
    ] as const) {
      await sizeOperatorWindow(app, win, { width, height });
      for (const tool of ['Timers open', 'no tool open']) {
        if (tool === 'Timers open') await selectLiveTool(win, 'timers');
        else if ((await timers.getAttribute('aria-expanded')) === 'true') await timers.click();
        await expect(timers).toHaveAttribute('aria-expanded', String(tool === 'Timers open'));
        // The tool has come or gone, and what stands over it is where it stays.
        await settledFrames(win);
        await expect
          .poll(async () => {
            const was = await still31();
            await settledFrames(win);
            return JSON.stringify(await still31()) === JSON.stringify(was);
          })
          .toBe(true);
        const stood = await still31();
        for (const count of [1, 4]) {
          const where = `${String(width)} × ${String(height)}, ${tool}, ${String(count)} dropped`;
          await win.mouse.move(10, 400);
          await dropFiles(win, win.getByTestId('playlist-items'), files(count), { overlay: false });
          await expect(imports, where).toHaveCount(count);
          await expect(win.getByTestId('import-result'), where).toContainText(
            count === 1 ? '1 item not imported' : `${String(count)} items not imported`,
          );
          await still(win, win.getByTestId('notice-area'));
          const now = await seenInPlace(win);
          expect(now.front, where).toBe('whole');
          expect(now.pressed, `${where}: its Dismiss is hit`).toBe(true);
          expect(now.status, `${where}: Stage off, the screens’ line and what was not imported`).toHaveLength(
            3,
          );
          for (const card of now.status) expect(['whole', 'out of sight'], where).toContain(card);
          // The open tool keeps its header, and 72 px under it for Show, Start and Stop, but in the shortest window.
          expect(now.underHeader, `${where}: the tool's own room`).toBeGreaterThanOrEqual(
            height > 540 ? 32 + 72 : 32,
          );
          if (tool === 'Timers open') {
            const header = win.getByTestId('tool-slot-timers').getByTestId('group-timers-toggle');
            expect(
              await header.evaluate((part) => {
                const { left, top, width, height } = part.getBoundingClientRect();
                return part.contains(document.elementFromPoint(left + width / 2, top + height / 2));
              }),
              `${where}: its header is hit`,
            ).toBe(true);
          }
          if (count === 4) {
            // They lie on each other, and say how many wait, wherever there is room to say it: everywhere but over an
            // open tool in the shortest window, 44 px, where they are open and scrolled to.
            if (!(height === 540 && tool === 'Timers open')) {
              expect(now.more, where).toEqual({ words: '3 more', seen: 'whole', hit: true });
              await open(win, '0');
              await pointAtNotices(win);
              await still(win);
            } else {
              expect(now.more?.seen, `${where}: no room to say how many`).not.toBe('whole');
              await open(win, '1');
            }
            // Every one of the four can be pressed.
            for (const dismiss of await win.getByRole('button', { name: 'Dismiss import notice' }).all()) {
              await dismiss.scrollIntoViewIfNeeded();
              expect(
                await dismiss.evaluate((button) => {
                  const { left, top, width, height } = button.getBoundingClientRect();
                  return button.contains(document.elementFromPoint(left + width / 2, top + height / 2));
                }),
                `${where}: each Dismiss is hit`,
              ).toBe(true);
            }
          }
          expect(await still31(), `${where}: LIVE and the show's keys never move`).toEqual(stood);
          for (let left = count; left > 0; left--) {
            await win.getByRole('button', { name: 'Dismiss import notice' }).last().click();
            await expect(imports).toHaveCount(left - 1);
          }
        }
      }
    }
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('Pro Mode over an open tool in a small window: “+2” says how many cards are out of sight, a press brings the next, and nothing moves for it', async () => {
  test.setTimeout(120_000);
  const { app, win, errors } = await start(DISPLAYS);
  try {
    await plugIn(app, 1);
    await expect(win.getByTestId('screens-said')).toBeVisible();
    await win.evaluate(() => (globalThis as PageGlobals).drashti.screenSwitches.turn('stage', false));
    await expect(win.getByTestId('switch-off-stage')).toHaveCount(1);
    await win.mouse.move(10, 400);
    await selectLiveTool(win, 'timers');
    await tell(app, 1, null);
    await expect(win.getByTestId('import-notice')).toHaveCount(1);
    const sign = win.getByTestId('notices-hidden');
    const still31 = async () => [
      await boxOf(win.getByTestId('live-preview')),
      await boxOf(win.getByTestId('show-back')),
      await boxOf(win.getByTestId('show-next')),
      await boxOf(win.getByTestId('show-oops')),
      await boxOf(win.getByTestId('group-timers-toggle')),
      await boxOf(win.getByTestId('notice-place')),
    ];
    /** What the place shows, the lowest first: the message, and the status cards. */
    const cards31 = async () => {
      const { front, status } = await seenInPlace(win);
      return [front, ...status];
    };

    for (const [width, height, least] of [
      [1024, 645, 1],
      [1093, 540, 2],
    ] as const) {
      const where = `${String(width)} × ${String(height)}`;
      await sizeOperatorWindow(app, win, { width, height });
      await settledFrames(win);
      // A card of which less than half shows (the edge of one that ends at the place's end) is out of sight too.
      const outOfSight = async () =>
        (await cards31()).filter((card) => {
          const [seen, , height] = card.split(' ');
          return card === 'out of sight' || Number(seen) < Number(height) / 2;
        }).length;
      expect(await outOfSight(), where).toBeGreaterThanOrEqual(least);
      await expect(sign, where).toHaveText(`+${String(await outOfSight())}`);
      const stood = await still31();
      await win.screenshot({ path: test.info().outputPath(`hidden-${String(width)}.png`) });

      // On no word and no sign of the message it lies beside, and 32 px of it take the press.
      const drawn = await boxOf(sign);
      const icon = await boxOf(front(win).locator('svg').first());
      expect(drawn.x + drawn.width, where).toBeLessThanOrEqual(icon.x + 1);
      const middle = drawn.y + drawn.height / 2;
      for (const [x, y] of [
        [drawn.x + 1, middle - 15],
        [drawn.x + 1, middle + 15],
        [drawn.x + 30, middle],
      ] as const)
        expect(
          await sign.evaluate((button, at) => button.contains(document.elementFromPoint(at.x, at.y)), {
            x,
            y,
          }),
          `${where}: hit at ${String(Math.round(x - drawn.x))}, ${String(Math.round(y - middle))}`,
        ).toBe(true);

      // Press by press each card comes whole into sight, and the message again after the last.
      await win.getByTestId('show-next').focus();
      const met = new Set<number>();
      for (let press = 0; press < 3; press++) {
        (await cards31()).forEach((card, nth) => card === 'whole' && met.add(nth));
        await win.mouse.click(drawn.x + drawn.width / 2, middle);
        await expect(sign, where).toHaveText(`+${String(await outOfSight())}`);
      }
      expect([...met].sort(), where).toEqual([0, 1, 2]);
      await expect(win.getByTestId('show-next'), 'the keyboard stays where it was').toBeFocused();
      expect(await still31(), `${where}: LIVE, the show's keys, the tool and the place`).toEqual(stood);
      await win.getByTestId('notice-place').evaluate((place) => {
        place.scrollTop = 0;
      });
    }

    // Where all go in, nothing is said.
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await expect(sign).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

/** A screen computer, as the main process tells the window of it: offline, or none at all. */
const screenComputer = async (app: ElectronApplication, win: Page, offline: boolean) => {
  const status = await win.evaluate(() => (globalThis as PageGlobals).drashti.nodes.status());
  await app.evaluate(
    ({ BrowserWindow }, { status, offline }) => {
      const node = {
        id: 'placeholder-node',
        name: 'Placeholder hall 2',
        pairedAt: '2026-12-23T08:00:00.000Z',
        online: false,
        since: '2026-12-23T08:02:00.000Z',
        lastSeenAt: null,
        address: null,
        health: null,
        latencyMs: null,
        versionRefused: null,
        everything: false,
        behindSince: null,
      };
      for (const w of BrowserWindow.getAllWindows())
        if (w.webContents.getURL().includes('index.html'))
          w.webContents.send('nodes:changed', { ...status, nodes: offline ? [node] : [] });
    },
    { status, offline },
  );
};
/** Whether a card is whole in the notices' place, and the last button in it is what a press there reaches. */
const wholeAndPressed = (card: Locator) =>
  card.evaluate((inside) => {
    const whole = inside.closest('[data-notice-card]') ?? inside;
    const place = whole.closest('[data-testid="notice-place"]')?.getBoundingClientRect();
    const { top, bottom } = whole.getBoundingClientRect();
    const button = [...whole.querySelectorAll('button')].at(-1);
    if (!place || !button) return 'no place or no button';
    const at = button.getBoundingClientRect();
    if (top < place.top - 1 || bottom > place.bottom + 1)
      return `${String(top - place.top)} to ${String(bottom - place.top)} of ${String(place.height)}`;
    return button.contains(document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2))
      ? 'whole and pressed'
      : 'something lies over its button';
  });

test('a screen computer offline, or this computer’s screen mirrored onto the hall’s, is in sight before any message in the smallest window over an open tool, and the message is there again as it goes', async () => {
  test.setTimeout(90_000);
  const { app, win, errors } = await start({ ...DISPLAYS, DRASHTI_TEST_MIRRORED_ONTO: 'PLACEHOLDER PJ' });
  try {
    const mirrored = win.locator('[data-testid="screens-said"][data-kind="mirroring"]');
    const offline = win.getByTestId('node-warning');
    const message = win.getByTestId('operator-notice');
    await expect(mirrored).toBeVisible();
    // A 1366 × 768 laptop at 125 %: all the room it has for Drashti (main/windows/operator-window.ts).
    await sizeOperatorWindow(app, win, { width: 1093, height: 540 });
    await selectLiveTool(win, 'timers');
    await settledFrames(win);
    const still31 = async () => [
      await boxOf(win.getByTestId('live-preview')),
      await boxOf(win.getByTestId('show-back')),
      await boxOf(win.getByTestId('show-next')),
      await boxOf(win.getByTestId('show-oops')),
      await boxOf(win.getByTestId('group-timers-toggle')),
    ];
    const stood = await still31();
    await win.mouse.move(10, 400);
    await tell(
      app,
      0,
      `Placeholder news of the window. ${'Words that go on for some lines more. '.repeat(8)}`,
    );
    await expect(message).toBeVisible();
    await expect.poll(() => wholeAndPressed(mirrored), 'the mirrored screen').toBe('whole and pressed');

    await screenComputer(app, win, true);
    await expect(offline).toContainText('offline since');
    await expect.poll(() => wholeAndPressed(offline), 'the screen computer').toBe('whole and pressed');
    expect(await still31(), 'LIVE, the show’s keys and the open tool never move').toEqual(stood);

    // Each only while it is so.
    await screenComputer(app, win, false);
    await expect(offline).toHaveCount(0);
    await expect.poll(() => wholeAndPressed(mirrored), 'the mirrored screen again').toBe('whole and pressed');
    await mirrored.getByRole('button', { name: 'Dismiss' }).click();
    await expect(mirrored).toHaveCount(0);
    // The message again, from its first words, its Dismiss at hand.
    const dismiss = message.getByRole('button', { name: 'Dismiss', exact: true });
    await expect(dismiss).toBeInViewport({ ratio: 1 });
    const place = await boxOf(win.getByTestId('notice-place'));
    expect((await boxOf(message)).y).toBeGreaterThanOrEqual(place.y - 1);
    expect(await still31()).toEqual(stood);
    await dismiss.click();
    await expect(message).toHaveCount(0);

    // Where there is a little more room, with the front message and how many wait.
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await settledFrames(win);
    await tell(app, 4, null);
    await expect(win.getByTestId('import-notice')).toHaveCount(4);
    await screenComputer(app, win, true);
    await expect(offline).toContainText('offline since');
    await still(win);
    await expect.poll(() => wholeAndPressed(offline), 'at 1024 × 645').toBe('whole and pressed');
    expect(await wholeAndPressed(front(win))).toBe('whole and pressed');
    await expect(win.getByTestId('notices-more')).toHaveText('3 more');
    await open(win, '0');
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('a projector plugged in while Screens is open has a light round its card, once; no hall screen has any, and none while live', async () => {
  test.setTimeout(120_000);
  const { app, win, errors } = await start(DISPLAYS);
  try {
    await win.getByRole('button', { name: 'Screens', exact: true }).click();
    const card = win.getByTestId('screens-card-projector');
    await expect(card).toBeVisible();
    const lights = await watchLights(win);
    await plugIn(app, 1);
    // Its card, or its display's own row where that is what is whole in sight; once, though it is told in parts.
    const lit: string[] = [];
    await expect.poll(async () => lit.push(...(await lights())), 'a light goes round it').toBeGreaterThan(0);
    expect(['screens-card-projector', 'display-row']).toContain(lit[0]);
    await lightsGone(win);
    const [hall] = outputPages(app);
    if (!hall) throw new Error('an output was expected');
    expect(await hall.locator('[data-answer-layer]').count()).toBe(0);
    expect([...lit, ...(await lights())], 'once').toHaveLength(1);

    await dispatch(win, LIVE);
    await quiet(win);
    await plugIn(app, 2);
    await holdStill(
      async () => (await win.locator("[data-answer-layer='edge-light']").count()) === 0,
      2500,
      'no light while live, nor once the window is quiet again',
    );
    expect(await lights(), 'while live').toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('the card with a phone’s QR code leans toward the mouse, 4 degrees at the most and with no light on it, and the code is read from the picture of it', async () => {
  test.setTimeout(120_000);
  const { app, win, errors } = await start(NETWORK_ENV);
  try {
    await win.getByTestId('open-network').click();
    const panel = win.getByTestId('network-panel');
    await networkOn(win);
    await panel.getByTestId('pair-name').fill('Placeholder phone');
    await panel.getByTestId('pair-remote').click();
    const card = panel.getByTestId('pairing-offer').locator('[data-tilt-code]');
    await expect(card).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    await quiet(win);
    const box = await boxOf(card);
    const code = card.getByTestId('qr-code');
    const leans = () =>
      code.evaluate((part) => {
        const m = new DOMMatrixReadOnly(getComputedStyle(part.closest('[data-tilt-part]') ?? part).transform);
        const degrees = (n: number) => (Math.asin(Math.max(-1, Math.min(1, n))) * 180) / Math.PI;
        return Math.max(Math.abs(degrees(m.m13)), Math.abs(degrees(m.m23)));
      });
    // Read from a picture of the code alone, and only told to be the one it should be.
    const read = async () => {
      const at = await boxOf(code);
      const picture = await win.screenshot({
        clip: { x: at.x - 8, y: at.y - 8, width: at.width + 16, height: at.height + 16 },
        scale: 'device',
      });
      const words = qrIn(wholePicture(picture));
      return win.evaluate(
        async (words) =>
          words !== null &&
          words === (await (globalThis as PageGlobals).drashti.network.status()).pairing?.url,
        words,
      );
    };
    expect(await read(), 'flat, the code is read').toBe(true);
    // At its corners, where it leans the most.
    for (const [x, y] of [
      [box.x + 6, box.y + 6],
      [box.x + 6, box.y + box.height - 6],
    ] as const) {
      await win.mouse.move(x + 30, y > box.y + 20 ? y - 30 : y + 30);
      await win.mouse.move(x, y, { steps: 4 });
      await expect(card).toHaveAttribute('data-tilting', '');
      await expect.poll(leans, 'it leans').toBeGreaterThan(3);
      await settledFrames(win);
      expect(await leans()).toBeLessThanOrEqual(4.01);
      expect(await read(), 'leaning, the code is read').toBe(true);
      await expect(win.locator('[data-tilt-light][data-lit]')).toHaveCount(0);
    }
    // Its button is pressed as ever.
    await panel.getByTestId('pairing-offer').getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(card).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});
