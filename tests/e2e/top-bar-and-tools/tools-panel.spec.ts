import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { catchAt, letGo } from '../every-colour/cards';
import { dispatch } from '../helpers/seeing/hall-looks';
import { helpOn } from '../helpers/help';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  setUpScreen,
  slidesOf,
  type PageGlobals,
} from '../helpers/helpers';
import {
  KIRTAN,
  PLAYLIST,
  setUpPlaceholderShow,
  type PlaceholderShow,
} from '../helpers/shows/placeholder-show';
import { cutOff, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The right side and the bar's keys as the owner's film of 25 Dec has them (alpha.31): what goes on in a tool stands under
 * its icon, one card goes from key to key, and the tools' column opens to its whole panel. Whatever opens, nothing of the
 * show is ever covered. Placeholder content only.
 */
const LIVE = "[data-arrangement-slot='live']";
const MIDDLE = "[data-arrangement-slot='middle']";
const PANEL = '#all-tools';
/** Never under anything: LIVE with Up next, Back, Next and Oops, the levels, and the bar with Black-out and the clears. */
const SHOW = [LIVE, "[data-testid='sound-levels']", "[data-arrangement-slot='bar']"];

let app: ElectronApplication;
let win: Page;
let show: PlaceholderShow;
test.beforeEach(async () => {
  test.setTimeout(120_000);
  // GitHub's Windows has no graphics chip, without which the panel does not move.
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_GPU_COMPOSITING: 'enabled' }));
  win = await operatorPage(app);
  await win.emulateMedia({ reducedMotion: 'no-preference' });
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  show = await setUpPlaceholderShow(win);
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
});
test.afterEach(() => app.close());

/** Which parts of the show lie under `over`. */
const covered = (over: string) =>
  win.evaluate(
    ([top, parts]) => {
      const a = document.querySelector(top)?.getBoundingClientRect();
      if (!a) return ['it is not there'];
      return parts.filter((part) => {
        const b = document.querySelector(part)?.getBoundingClientRect();
        return b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      });
    },
    [over, SHOW] as const,
  );
const timers = () =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.timers);

test('a tool’s name stands, pointed at or not; what goes on there comes under it where there is room for both', async () => {
  const rail = win.getByRole('toolbar', { name: 'Tools' });
  const tool = win.getByTestId('tool-rail-timers');
  const said = rail.locator('.placed-tool-now');
  const now = tool.locator('.placed-tool-now');
  const name = tool.locator('.placed-tool-word').first();
  /** The names in sight, as they stand there. */
  const names = () =>
    rail.evaluate((bar) =>
      [...bar.querySelectorAll('.placed-tool-word:first-child')].map((word) =>
        getComputedStyle(word).opacity === '1' ? word.textContent : 'unseen',
      ),
    );
  const sizes = [
    { width: 1024, height: 645, both: false },
    { width: 1440, height: 900, both: true },
  ] as const;
  for (const { width, height } of sizes) {
    await sizeOperatorWindow(app, win, { width, height });
    await win.mouse.move(400, 500);
    const all = await names();
    expect(all).toHaveLength(10);
    expect(all).not.toContain('unseen');
    for (const id of ['audio', 'chat', 'timers', 'osc']) {
      await win.getByTestId(`tool-rail-${id}`).hover();
      await letTimePass(win, 300, 'longer than any of its movements');
      await expect(said, id).toHaveCount(0);
      expect(await names(), id).toEqual(all);
    }
    // By key too.
    await win.mouse.move(400, 500);
    await tool.focus();
    await win.keyboard.press('ArrowDown');
    await win.keyboard.press('ArrowUp');
    await expect(tool).toBeFocused();
    await letTimePass(win, 300, 'longer than any of its movements');
    await expect(said).toHaveCount(0);
    expect(await names()).toEqual(all);
  }

  const [timer] = await timers();
  if (!timer) throw new Error('no timer');
  await dispatch(win, { type: 'startTimer', timerId: timer.id });
  for (const { width, height, both } of sizes) {
    await sizeOperatorWindow(app, win, { width, height });
    await win.mouse.move(400, 500);
    await win.getByTestId('tool-rail-audio').focus();
    await expect(now).toHaveCount(0);
    await tool.hover();
    await expect(now).toHaveText(/^\d+:\d\d left$/u);
    await letTimePass(win, 300, 'longer than any of its movements');
    await expect(name).toHaveCSS('opacity', '1');
    await expect(name).toHaveText('Timers');
    await expect(win.getByRole('tooltip')).toHaveCount(0);
    if (!both) {
      await expect(now).toBeHidden();
      await expect(name).toHaveCSS('translate', 'none');
      await win.mouse.move(400, 500);
      continue;
    }
    await expect(now).toHaveCSS('opacity', '1');
    const [box, words, called] = [
      await tool.boundingBox(),
      await now.boundingBox(),
      await name.boundingBox(),
    ];
    if (!box || !words || !called) throw new Error('not drawn');
    expect(words.x).toBeGreaterThanOrEqual(box.x);
    expect(words.x + words.width).toBeLessThanOrEqual(box.x + box.width);
    expect(words.y + words.height).toBeLessThanOrEqual(box.y + box.height);
    expect(called.y + called.height, 'one under the other').toBeLessThanOrEqual(words.y + 0.5);
    await expect(win.getByRole('tooltip')).toHaveCount(0);
    await win.mouse.move(400, 500);
    await expect(now).toHaveCount(0);
    await expect(name).toHaveCSS('opacity', '1');

    // By key too, and its name for a screen reader never changes.
    await win.keyboard.press('Tab');
    await tool.focus();
    await expect(now).toHaveText(/left$/u);
    await expect(tool).toHaveAccessibleName('Timers');
  }
});

test('in a small laptop’s window every tool is in sight and opens, its name whole', async () => {
  const rail = win.getByRole('toolbar', { name: 'Tools' });
  // 1366 × 768 at Windows' 125 %; Drashti's least there; and the least height that is filled, not scrolled.
  for (const [width, height] of [
    [1093, 527],
    [1008, 601],
    [1024, 480],
  ] as const) {
    const where = `${String(width)} × ${String(height)}`;
    await sizeOperatorWindow(app, win, { width, height });
    const tools = await rail.locator('.placed-tool-trigger').all();
    expect(tools, where).toHaveLength(10);
    // Nothing scrolls, so no scroll bar takes room from the names (Windows' own, or DRASHTI_E2E_CLASSIC_SCROLLBARS=1).
    // Asked until the tools stand where the new size has them: on their way there one is a pixel lower for 0.1 s.
    await expect
      .poll(() => rail.evaluate((bar) => bar.scrollHeight - bar.clientHeight), where)
      .toBeLessThanOrEqual(0);
    for (const tool of tools) {
      const name = `${where}, ${(await tool.getAttribute('aria-label')) ?? ''}`;
      if ((await tool.getAttribute('aria-expanded')) !== 'true') await tool.click();
      await expect(tool, name).toHaveAttribute('aria-expanded', 'true');
      // Open, its name is at its widest.
      for (const part of [tool, tool.locator('.placed-tool-word').first()])
        await expect
          .poll(async () => {
            const cut = await cutOff(part);
            return Math.max(cut.width, cut.height);
          }, name)
          .toBeLessThan(0.5);
    }
  }
});

test('one card goes along the bar’s keys, over the middle alone, and a press does what it always did', async () => {
  await dispatch(win, { type: 'goLive', presentationId: show.kirtanId, slideIndex: 0 });
  const card = win.getByTestId('top-card');
  await win.getByTestId('open-stream').hover();
  await expect(card).toContainText('Off air');
  await card.evaluate((node) => {
    node.dataset['first'] = '';
  });
  await win.getByTestId('switch-audience').hover();
  await expect(card).toContainText('Press to turn the hall’s screens off');
  await expect(card, 'the same card, in another shape').toHaveAttribute('data-first', '');
  expect(await covered("[data-testid='top-card']")).toEqual([]);
  const [box, middle] = [await card.boundingBox(), await win.locator(MIDDLE).boundingBox()];
  if (!box || !middle) throw new Error('not drawn');
  expect(box.x).toBeGreaterThanOrEqual(middle.x);
  expect(box.x + box.width).toBeLessThanOrEqual(middle.x + middle.width);
  await win.keyboard.press('Escape');
  await expect(card).toHaveCount(0);

  // What lies under it takes every press, it goes as the mouse leaves the keys, and none comes in the middle of a drag.
  await win.getByTestId('open-stream').hover();
  await expect(card).toBeVisible();
  expect(await card.evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');
  await win.mouse.move(box.x + 20, box.y + 20);
  await expect(card).toHaveCount(0);
  const [stream, below] = [await win.getByTestId('open-stream').boundingBox(), { x: box.x + 20, y: 500 }];
  if (!stream) throw new Error('not drawn');
  await win.mouse.move(below.x, below.y);
  await win.mouse.down();
  await win.mouse.move(stream.x + 20, stream.y + 10);
  await letTimePass(win, 800, 'longer than any card waits');
  await expect(card).toHaveCount(0);
  await win.mouse.move(below.x, below.y);
  await win.mouse.up();

  await win.getByTestId('open-network').hover();
  await expect(card).toContainText('Phones');
  await win.getByTestId('open-network').click();
  await expect(card).toHaveCount(0);
  await expect(win.getByTestId('open-network')).toHaveAttribute('data-chosen', '');
  await expect(win.getByTestId('network-panel')).toBeVisible();
  await win.keyboard.press('Escape');
  await expect(win.getByTestId('open-network')).not.toHaveAttribute('data-chosen');
});

test('the bar’s keys keep their words beside the round key for the time of day, and beside its pill as it is open', async () => {
  await slidesOf(win, KIRTAN).first().click();
  const bar = win.getByTestId('app-header');
  await sizeOperatorWindow(app, win, { width: 1366, height: 768 });
  await expect(bar.getByTestId('day-key')).toBeVisible();
  for (const width of [1440, 1470, 1920])
    for (const day of ['day-key', 'day-switch']) {
      const when = `${String(width)}, ${day}`;
      await sizeOperatorWindow(app, win, { width, height: 900 });
      if (day === 'day-switch') await bar.getByTestId('day-key').click();
      await expect(bar.getByTestId(day), when).toBeVisible();
      await expect(bar.locator('[data-day-moving]'), when).toHaveCount(0);
      await expect(bar, when).toHaveAttribute('data-header-words-fit', '');
      await expect(win.getByTestId('open-stream').getByText('Stream'), when).toBeInViewport({ ratio: 1 });
      const [keys, switches] = [
        await win.locator('[data-top-keys]').boundingBox(),
        await bar.getByTestId(day).boundingBox(),
      ];
      if (!keys || !switches) throw new Error('not drawn');
      expect(keys.x + keys.width, 'the light’s own tray ends before it').toBeLessThanOrEqual(switches.x);
      await win.keyboard.press('Escape');
      await expect(bar.getByTestId('day-switch'), when).toHaveCount(0);
    }
});

test('the tools’ whole panel never covers the show, at any size, and has every tool in sight', async () => {
  for (const [width, height, joined] of [
    [1024, 645, false],
    [1280, 720, false],
    [1440, 900, false],
    [1920, 1080, true],
  ] as const) {
    await sizeOperatorWindow(app, win, { width, height });
    // The round key is whole, and 32 px to press.
    expect(
      await win.getByTestId('all-tools-key').evaluate((key) => {
        const { left, right, top, bottom, width: wide } = key.getBoundingClientRect();
        const [x, y] = [left + wide / 2, (top + bottom) / 2];
        return [
          [left + 1, y],
          [right - 1, y],
          [right - 31, y],
          [x, top - 4],
          [x, bottom + 3],
        ].map(([atX = 0, atY = 0]) => key.contains(document.elementFromPoint(atX, atY)));
      }),
    ).toEqual([true, true, true, true, true]);
    await win.getByTestId('all-tools-key').click();
    await expect(win.locator(PANEL)).toBeVisible();
    expect(await covered(PANEL), `${String(width)} x ${String(height)}`).toEqual([]);
    const seen = await win.locator(PANEL).evaluate((panel) => {
      const list = panel.querySelector('.tool-panel-list');
      const slot = document.querySelector("[data-arrangement-slot='middle']")?.getBoundingClientRect();
      return {
        whole: list !== null && list.scrollHeight <= list.clientHeight,
        joined: slot !== undefined && panel.getBoundingClientRect().left > slot.right,
      };
    });
    expect(seen).toEqual({ whole: true, joined });
    await win.keyboard.press('Escape');
    await expect(win.locator(PANEL)).toHaveCount(0);
  }
});

test('no round key of a column, nor the panel, ever lies over or under a show control, before the panel was opened or since', async () => {
  // At the middle and in the four corners of each, whatever is there is itself or what it stands in.
  const meets = () =>
    win.evaluate(() => {
      const named = (el: Element | null) =>
        el?.getAttribute('data-testid') ??
        el?.getAttribute('aria-label') ??
        el?.textContent.trim() ??
        'nothing';
      const keys = [
        ...document.querySelectorAll(
          "[data-testid='show-back'], [data-testid='show-next'], [data-testid='show-oops'], [data-testid='layer-bar'] [data-show-control], .edge-key button",
        ),
      ].filter((el) => el.getBoundingClientRect().width > 0);
      const wrong = keys.flatMap((el) => {
        const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
        // In from a round corner, to where the key itself begins.
        const round = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius), width / 2, height / 2);
        const by = 1 + round * (1 - Math.SQRT1_2);
        return [
          [left + width / 2, top + height / 2],
          [left + by, top + by],
          [right - by, top + by],
          [left + by, bottom - by],
          [right - by, bottom - by],
        ].flatMap(([x = 0, y = 0]) => {
          const on = document.elementFromPoint(x, y);
          return on && (el.contains(on) || on.contains(el)) ? [] : [`${named(on)} on ${named(el)}`];
        });
      });
      return { names: keys.map(named), wrong };
    });
  const clear = async (when: string) => {
    const { names, wrong } = await meets();
    expect(wrong, when).toEqual([]);
    expect(names, when).toEqual(
      expect.arrayContaining([
        'show-back',
        'show-next',
        'show-oops',
        'blackout-button',
        'left-fold',
        'all-tools-key',
      ]),
    );
    // Clear all, and the slide's, the background's, the audio's and the messages' own.
    expect(names.filter((name) => name.startsWith('Clear ')).length, when).toBeGreaterThanOrEqual(5);
  };
  const sizes = [
    [1024, 645],
    [1280, 720],
    [1440, 900],
    [1920, 1080],
  ] as const;
  const sheet = win.locator('link[rel="stylesheet"][href*="ToolPanel"]');
  await dispatch(win, { type: 'goLive', presentationId: show.kirtanId, slideIndex: 0 });
  // The panel's own style sheet comes with the panel, read ahead once the window is quiet. Without it the round key once
  // stood at the column's foot, under Black-out.
  await expect(sheet).toHaveCount(1);
  const without = (off: boolean) =>
    sheet.evaluate((link, now) => {
      if (link instanceof HTMLLinkElement) link.disabled = now;
    }, off);
  await without(true);
  for (const [width, height] of sizes) {
    await sizeOperatorWindow(app, win, { width, height });
    await clear(`${String(width)} x ${String(height)}, never opened`);
  }
  await without(false);
  for (const [width, height] of sizes) {
    await sizeOperatorWindow(app, win, { width, height });
    await win.getByTestId('all-tools-key').click();
    await expect(win.locator(PANEL)).toBeVisible();
    await clear(`${String(width)} x ${String(height)}, open`);
    await win.keyboard.press('Escape');
    await expect(win.locator(PANEL)).toHaveCount(0);
    await clear(`${String(width)} x ${String(height)}, shut again`);
  }
});

test('the round key leaves the end of the LIVE word’s line free: the ?, the zoom’s keys and Black-out in words, with Audio open and with no tool', async () => {
  await helpOn(win);
  // Across the middle of each thing after the word, every pixel: what is there is itself.
  const taken = () =>
    win.evaluate(() => {
      const line = document.getElementById('live-preview-title')?.parentElement;
      const parts = [...(line?.children ?? [])].filter((el) => el.localName !== 'h2');
      return {
        parts: parts.length,
        wrong: parts.flatMap((el) => {
          const { left, width, top, height } = el.getBoundingClientRect();
          const lost = Array.from({ length: Math.floor(width) }, (_, n) =>
            document.elementFromPoint(left + n + 0.5, top + height / 2),
          ).filter((on) => !el.contains(on)).length;
          return lost === 0
            ? []
            : [`${String(lost)} px of ${el.getAttribute('data-testid') ?? el.textContent}`];
        }),
      };
    });
  const audio = win.getByTestId('tool-rail-audio');
  for (const [width, height] of [
    [1024, 645],
    [1280, 720],
    [1366, 768],
    [1440, 830],
  ] as const) {
    await sizeOperatorWindow(app, win, { width, height });
    for (const lit of [false, true]) {
      const at = `${String(width)} x ${String(height)}, ${lit ? 'Audio open' : 'no tool open'}`;
      if (lit) await audio.click();
      await expect(audio).toHaveAttribute('aria-expanded', String(lit));
      expect(await taken(), `${at}: the ? alone`).toEqual({ parts: 1, wrong: [] });
      await dispatch(win, {
        type: 'setBackground',
        background: { kind: 'media', mediaId: show.pictureMediaId, media: 'image', fit: 'fit', loop: false },
      });
      await win.getByTestId('live-zoom-in').click();
      await expect(win.getByTestId('live-zoom-keep')).toHaveCount(1);
      await dispatch(win, { type: 'setBlackout', on: true });
      await expect.poll(async () => (await taken()).parts, at).toBe(3);
      expect(await taken(), `${at}: all the line can hold`).toEqual({ parts: 3, wrong: [] });
      await dispatch(win, { type: 'setBlackout', on: false });
      await dispatch(win, { type: 'clearAll' });
      await expect(win.getByTestId('live-zoom')).toHaveCount(0);
      if (lit) await audio.click();
    }
  }
});

test('it opens with every sign it covers in sight all the way, and nothing beside its pane', async () => {
  await sizeOperatorWindow(app, win, { width: 1920, height: 1080 });
  expect(
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('lively')),
  ).toEqual({ ok: true });
  await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'on');
  const under = ['lower-thirds', 'video-inputs', 'qr-code', 'midi', 'osc'];
  // The panel's code comes first, so that what is caught is its movement.
  await win.getByTestId('all-tools-key').click();
  await expect(win.locator(PANEL)).toBeVisible();
  await win.getByTestId('all-tools-key').click();
  await expect(win.locator(PANEL)).toHaveCount(0);
  await letTimePass(win, 1000, 'the show is quiet');
  const places = await win.evaluate(
    (tools) =>
      tools.map((id) => {
        const box = document.querySelector(`.placed-tools [data-tool-icon='${id}']`)?.getBoundingClientRect();
        return box ? [Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)] : null;
      }),
    under,
  );
  const caught = catchAt(win, 0, PANEL);
  await win.getByTestId('all-tools-key').click();
  expect(await caught).toBeGreaterThan(5);
  const frames = await win.evaluate(
    ({ panel, tools }) => {
      const root = document.querySelector<HTMLElement>(panel);
      const pane = root?.querySelector('.tool-panel-pane');
      if (!root || !pane) throw new Error('no panel');
      const moves = root.getAnimations({ subtree: true });
      const seen = (part: HTMLElement) => {
        const row = part.closest<HTMLElement>('.tool-panel-row') ?? part;
        return (
          Number(getComputedStyle(part).opacity) * (row === part ? 1 : Number(getComputedStyle(row).opacity))
        );
      };
      return Array.from({ length: 19 }, (_, frame) => {
        for (const move of moves) move.currentTime = (frame * 1000) / 60;
        const edge = pane.getBoundingClientRect();
        const inside = (part: HTMLElement) => {
          const box = part.getBoundingClientRect();
          return box.left >= edge.left - 0.5 && box.right <= edge.right + 0.5;
        };
        const parts = [
          ...root.querySelectorAll<HTMLElement>(
            '.tool-panel-find, .tool-panel-open > *, .tool-panel-open ~ *',
          ),
        ];
        return {
          frame,
          beside: parts
            .filter((part) => seen(part) >= 0.01 && !inside(part))
            .map((part) => part.textContent || part.className),
          signs: tools.map((id) => {
            const sign = root.querySelector<HTMLElement>(`[data-tool-icon='${id}']`);
            if (!sign) throw new Error(id);
            const box = sign.getBoundingClientRect();
            return {
              seen: seen(sign),
              at: [Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)],
            };
          }),
        };
      });
    },
    { panel: PANEL, tools: under },
  );
  // From their own places in the column, and never gone.
  expect(frames[0]?.signs.map(({ at }) => at)).toEqual(places);
  for (const { frame, beside, signs } of frames) {
    expect(beside, `frame ${String(frame)}`).toEqual([]);
    expect(
      signs.map(({ seen }) => seen),
      `frame ${String(frame)}`,
    ).toEqual(under.map(() => 1));
  }
  await letGo(win);
  await expect(win.getByTestId('all-tools-osc')).toBeVisible();
});

test('at the end of the middle, where its column has no room for it, it comes over nothing of the show on its way', async () => {
  await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
  expect(
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('lively')),
  ).toEqual({ ok: true });
  await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'on');
  const key = win.getByTestId('all-tools-key');
  await key.click();
  await expect(win.locator(PANEL)).toBeVisible();
  await expect(win.locator(`${PANEL}[data-joined]`)).toHaveCount(0);
  await key.click();
  await expect(win.locator(PANEL)).toHaveCount(0);
  await letTimePass(win, 1000, 'the show is quiet');
  const caught = catchAt(win, 0, PANEL);
  await key.click();
  expect(await caught).toBeGreaterThan(5);
  const pane = `${PANEL} .tool-panel-pane`;
  for (let frame = 0; frame < 19; frame += 1) {
    await win.locator(PANEL).evaluate(
      (panel, at) => {
        for (const move of panel.getAnimations({ subtree: true })) move.currentTime = at;
      },
      (frame * 1000) / 60,
    );
    expect(await covered(pane), `frame ${String(frame)}`).toEqual([]);
  }
  await letGo(win);
});

test('with the panel open in a sabha the show keeps its keys, and nothing that is typed there reaches it', async () => {
  const panel = win.locator(PANEL);
  const field = panel.getByRole('searchbox');
  const now = () =>
    win.evaluate(async () => {
      const { state } = await (globalThis as PageGlobals).drashti.engine.snapshot();
      return { slide: state.live.slideIndex, up: state.layers.slide !== null, black: state.blackout };
    });
  const stands = (slide: number) => ({ slide, up: true, black: false });
  /** Long enough for a key to have reached the show, and it did nothing there. */
  const stillOn = async (slide: number, what: string) => {
    await letTimePass(win, 300, 'a key’s way to the screens and back');
    expect(await now(), what).toEqual(stands(slide));
    await expect(win.getByTestId('jump-box'), what).toHaveCount(0);
    await expect(win.locator('[aria-modal="true"]'), what).toHaveCount(0);
  };
  await slidesOf(win, KIRTAN).first().click();
  await expect.poll(now).toEqual(stands(0));

  // Opened and used by mouse: every key is the show's, the arrows and Space too.
  await win.getByTestId('all-tools-key').click();
  await panel.getByTestId('all-tools-timers-key').click();
  for (const [key, slide] of [
    ['PageDown', 1],
    ['ArrowDown', 2],
    ['Space', 3],
    ['PageUp', 2],
    ['ArrowUp', 1],
  ] as const) {
    await win.keyboard.press(key);
    await expect.poll(now, key).toEqual(stands(slide));
    await expect(panel, key).toBeVisible();
  }
  await win.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await stillOn(1, 'Escape');

  // Opened by key, the field has the keyboard: a clicker is the show's all the same, and what is typed is the field's.
  await win.keyboard.press('ControlOrMeta+Shift+T');
  await expect(field).toBeFocused();
  await win.keyboard.press('PageDown');
  await expect.poll(now).toEqual(stands(2));
  await win.keyboard.press('PageUp');
  await expect.poll(now).toEqual(stands(1));
  await win.keyboard.type('b.? 1');
  await expect(field).toHaveValue('b.? 1');
  await stillOn(1, 'typed in the field');
  await field.fill('');

  // On a row the arrows reached, too: a clicker is the show's, and a letter or a figure goes on in the field.
  for (const typed of ['b', '.', '?', '2']) {
    await win.keyboard.press('ArrowDown');
    await expect(panel.getByTestId('all-tools-audio')).toBeFocused();
    await win.keyboard.press(typed);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(typed);
    await stillOn(1, `${typed} on a row`);
    await field.fill('');
  }
  // A Gujarati keyboard's letter stands where B does, and is Black-out anywhere else: on a row it is typed too.
  await win.keyboard.press('ArrowDown');
  await expect(panel.getByTestId('all-tools-audio')).toBeFocused();
  const keyboard = await win.context().newCDPSession(win);
  const letter = { key: 'વ', code: 'KeyB', windowsVirtualKeyCode: 66 };
  await keyboard.send('Input.dispatchKeyEvent', { type: 'keyDown', text: letter.key, ...letter });
  await keyboard.send('Input.dispatchKeyEvent', { type: 'keyUp', ...letter });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(letter.key);
  await stillOn(1, 'a Gujarati letter on a row');
  await field.fill('');
  await win.keyboard.press('ArrowDown');
  await win.keyboard.press('PageDown');
  await expect.poll(now).toEqual(stands(2));
  await win.keyboard.press('PageUp');
  await expect.poll(now).toEqual(stands(1));
  await win.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(win.getByTestId('all-tools-key')).toBeFocused();
  await stillOn(1, 'Escape in the panel');

  // Space on a row opens its tool, and is no Next.
  await win.keyboard.press('ControlOrMeta+Shift+T');
  await expect(field).toBeFocused();
  await win.keyboard.press('ArrowDown');
  await win.keyboard.press('Space');
  await expect(win.getByTestId('tool-rail-audio')).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toHaveCount(0);
  await stillOn(1, 'Space on a row');

  // Practice has the keys and no tools' column: the panel's key opens nothing there, nor later, and the hall hears none.
  await win.getByTestId('open-playlist').getByRole('button', { name: 'Playlist actions' }).click();
  await win.getByRole('menuitem', { name: 'Practise this playlist' }).click();
  await expect(win.getByTestId('practice-banner')).toBeVisible();
  await win.keyboard.press('ControlOrMeta+Shift+T');
  await win.keyboard.type('b.2');
  await win.keyboard.press('PageDown');
  await stillOn(1, 'typed in Practice');
  await expect(panel).toHaveCount(0);
  await win.getByTestId('practice-leave').click();
  await expect(win.getByTestId('all-tools-key')).toBeVisible();
  await expect(panel).toHaveCount(0);
  await stillOn(1, 'Practice left');
});

test('a tool is found, opened and used from the whole panel, by mouse and by key', async () => {
  const panel = win.locator(PANEL);
  await slidesOf(win, KIRTAN).first().click();
  await win.getByTestId('all-tools-key').click();
  await panel.getByTestId('all-tools-timers-key').click();
  await expect.poll(async () => (await timers())[0]?.startedAt ?? null).not.toBeNull();
  await expect(panel.getByTestId('all-tools-timers')).toContainText('left');
  await expect(panel.getByTestId('all-tools-timers-key')).toHaveText('Pause');
  await panel.getByTestId('all-tools-lower-thirds').click();
  await expect(panel).toHaveCount(0);
  await expect(win.getByTestId('tool-rail-lower-thirds')).toHaveAttribute('aria-expanded', 'true');

  // A press anywhere else folds it, and does what it always does.
  await win.getByTestId('all-tools-key').click();
  await win.getByRole('button', { name: /^Next/u }).first().click();
  await expect(panel).toHaveCount(0);
  await expect
    .poll(() =>
      win.evaluate(
        async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.live.slideIndex,
      ),
    )
    .toBe(1);

  await win.keyboard.press('ControlOrMeta+Shift+T');
  await expect(panel.getByRole('searchbox')).toBeFocused();
  await win.keyboard.type('camera');
  await expect(panel.locator('.tool-panel-open')).toHaveCount(1);
  await win.keyboard.press('ArrowDown');
  await expect(panel.getByTestId('all-tools-video-inputs')).toBeFocused();
  await win.keyboard.press('Enter');
  await expect(panel).toHaveCount(0);
  await expect(win.getByTestId('tool-rail-video-inputs')).toBeFocused();
  await expect(win.getByTestId('tool-rail-video-inputs')).toHaveAttribute('aria-expanded', 'true');
});
