import { type ElectronApplication, expect, type Locator, type Page, test } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import { expectNoSeriousA11yIssues } from './a11y';
import { closeLibrary, letTimePass, openLibrary, type PageGlobals } from './helpers';
import { launchMotionApp } from './ui29-operator-motion-native';
import { sizeOperatorWindow } from './window-size';

/*
 * The owner's nine rules (23 Dec 2026, his picture 25: pulse to confirm, expand the same element, crossfade with blur,
 * rubber band, reveal with masks, stage the focus, Fitts, Hick, Doherty), measured in the real window. The page keeps
 * its own note of every movement as it is asked for, so nothing here waits for one to be seen. Placeholder names only.
 */
interface Move {
  what: string;
  frames: Record<string, string>[];
  ms: number;
  box: { left: number; top: number; width: number; height: number };
}
interface Press {
  at: number;
  moving: string[];
}
type Seen = typeof globalThis & {
  moves31: Move[];
  presses31: Press[];
  dims31: number[];
  dragged31?: string;
};

const dispatch = (win: Page, action: Parameters<PageGlobals['drashti']['engine']['dispatch']>[0]) =>
  win.evaluate((a) => (globalThis as PageGlobals).drashti.engine.dispatch(a), action);
/** The window keeps still for 0.8 s after anything changes on the screens (QUIET_MS, ui/motion.ts). */
const quiet = (win: Page) => letTimePass(win, 900, 'the window’s own quiet after the show changed');
const middle = async (part: Locator) => {
  const box = await part.boundingBox();
  if (!box) throw new Error('it is not drawn');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
};

/**
 * One turn of a trackpad, `by` px down. Not Playwright's own wheel: whatever its px, each turn of that says it is a whole
 * notch of a mouse's wheel (wheelDelta -120), and at a notch a list gives nothing (motion/rubber31.ts, notch31). A Mac's
 * trackpad says three times its px.
 */
const trackpad = async (app: ElectronApplication, win: Page, at: { x: number; y: number }, by: number) => {
  const native = await app.browserWindow(win);
  await native.evaluate(
    (w: BrowserWindow, { x, y, down }) => {
      w.webContents.sendInputEvent({
        type: 'mouseWheel',
        x: Math.round(x),
        y: Math.round(y),
        deltaX: 0,
        deltaY: -down,
        wheelTicksX: 0,
        wheelTicksY: (-down * 3) / 120,
        hasPreciseScrollingDeltas: true,
        canScroll: true,
      });
    },
    { x: at.x, y: at.y, down: by },
  );
};

/** From here on the page notes each movement asked for, and each press with what was moving as it came. */
async function watch(win: Page): Promise<void> {
  await win.evaluate(() => {
    const page = globalThis as Seen;
    Object.assign(page, { moves31: [], presses31: [], dims31: [] });
    const real = Reflect.get(Element.prototype, 'animate');
    Element.prototype.animate = function (this: HTMLElement, frames, options) {
      const { left, top, width, height } = this.getBoundingClientRect();
      const { answerLayer31, leaving, testid, copyTestid } = this.dataset;
      page.moves31.push({
        what: answerLayer31 ?? leaving ?? testid ?? copyTestid ?? this.tagName,
        frames: (Array.isArray(frames) ? frames : [frames ?? {}]).map(
          (frame) => ({ ...frame }) as unknown as Record<string, string>,
        ),
        ms: typeof options === 'number' ? options : Number(options?.duration ?? 0),
        box: { left, top, width, height },
      });
      return real.call(this, frames, options);
    };
    addEventListener(
      'pointerdown',
      () => {
        const moving = [
          ...document.querySelectorAll<HTMLElement>('[data-answer-layer31], [data-leaving-host]'),
        ].map((node) => node.dataset['answerLayer31'] ?? node.dataset['leavingHost'] ?? '');
        page.presses31.push({ at: performance.now(), moving });
      },
      true,
    );
  });
}
const forget = (win: Page) =>
  win.evaluate(() => {
    Object.assign(globalThis as Seen, { moves31: [], presses31: [], dims31: [] });
  });
const moves = (win: Page, what?: string) =>
  win.evaluate(
    (name) => (globalThis as Seen).moves31.filter((m) => name === undefined || m.what === name),
    what,
  );
/** How far what is pulled past its end was drawn off its place. */
const given = async (win: Page) =>
  (await moves(win)).flatMap((m) =>
    m.frames.flatMap((frame) => {
      const by = /^translate[XY]\((-?[\d.]+)px\)$/u.exec(frame['transform'] ?? '');
      return by ? [Math.abs(Number(by[1]))] : [];
    }),
  );

/**
 * Presses `opener`, and about 60 ms later presses at `at`, while what the first press opened is still on its way in.
 * A Mac too busy for that proves nothing: false, and it is done again. Whether the press counted is the caller's.
 */
async function pressedMeanwhile(win: Page, opener: Locator, at: { x: number; y: number }): Promise<boolean> {
  const from = await middle(opener);
  await win.mouse.move(from.x, from.y);
  await forget(win);
  await win.mouse.down();
  await win.mouse.up();
  await win.waitForFunction(() => {
    const first = (globalThis as Seen).presses31[0];
    return first !== undefined && performance.now() - first.at >= 55;
  });
  await win.mouse.move(at.x, at.y);
  await win.mouse.down();
  await win.mouse.up();
  const [first, second] = await win.evaluate(() => (globalThis as Seen).presses31);
  if (!first || !second) throw new Error('a press never came');
  const moving = second.moving.filter((kind) => ['pour', 'catch', 'sheet'].includes(kind));
  test.info().annotations.push({
    type: 'pressed meanwhile',
    description: `${String(Math.round(second.at - first.at))} ms, moving: ${moving.join(', ') || 'nothing'}`,
  });
  return moving.length > 0;
}
/**
 * The same with what is dragged: the hand goes to `at` about 60 ms after the opener's press, takes what stands there and
 * pulls. The browser starts the drag itself, so nothing laid over the row can hand it on. It is let go over the top bar.
 */
async function draggedMeanwhile(
  win: Page,
  opener: Locator,
  at: { x: number; y: number },
  what: string,
): Promise<boolean> {
  const from = await middle(opener);
  await win.mouse.move(from.x, from.y);
  await forget(win);
  await win.evaluate(() => {
    const page = globalThis as Seen;
    delete page.dragged31;
    const started = (event: DragEvent) => {
      const on = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-testid]') : null;
      page.dragged31 = on?.dataset['testid'] ?? 'nothing named';
    };
    addEventListener('dragstart', started, { capture: true, once: true });
  });
  await win.mouse.down();
  await win.mouse.up();
  const seen = await win.waitForFunction(() => {
    const first = (globalThis as Seen).presses31[0];
    if (first === undefined || performance.now() - first.at < 55) return null;
    return { opening: document.querySelector("[data-answer-layer31='catch']") !== null };
  });
  const opening = (await seen.jsonValue())?.opening === true;
  await win.mouse.move(at.x, at.y);
  await win.mouse.down();
  await win.mouse.move(at.x + 24, at.y + 6, { steps: 4 });
  await expect.poll(() => win.evaluate(() => (globalThis as Seen).dragged31)).toBe(what);
  await win.mouse.move(700, 8, { steps: 4 });
  await win.mouse.up();
  test.info().annotations.push({
    type: 'dragged meanwhile',
    description: opening ? 'as it opened' : 'too late',
  });
  return opening;
}
/** Does `once` until its press came while something moved: four goes, and every one of them must count. */
async function whileItOpens(once: () => Promise<boolean>): Promise<void> {
  for (let go = 0; go < 4; go++) if (await once()) return;
  throw new Error('no press came while it was opening: this run proves nothing');
}

const SABHA = 'Placeholder nine sabha';
/** A playlist with a presentation, a slide of it put up once so that Today has somewhere to go on from, then nothing up. */
async function seed(win: Page): Promise<void> {
  await win.evaluate(async (name) => {
    const d = (globalThis as PageGlobals).drashti;
    const deck = (await d.library.listPresentations())[0];
    if (!deck) throw new Error('no placeholder presentation');
    const made = await d.playlists.create(name, null, false);
    if (!made.ok) throw new Error(made.message);
    const playlistId = made.ids[0] ?? '';
    await d.playlists.addItems(playlistId, null, [{ kind: 'presentation', presentationId: deck.id }]);
    const row = (await d.playlists.items(playlistId))[0];
    if (!row) throw new Error('no row');
    await d.engine.dispatch({
      type: 'goLive',
      presentationId: deck.id,
      slideIndex: 1,
      playlist: { playlistId, itemId: row.id },
    });
    await d.engine.dispatch({ type: 'clearAll' });
  }, SABHA);
}
/** The slide that is up. (`state.live` keeps the place Clear all took off, for Next and Put it back.) */
const live = (win: Page) =>
  win.evaluate(async () => {
    const { state } = await (globalThis as PageGlobals).drashti.engine.snapshot();
    return state.layers.slide === null ? null : state.live.slideIndex;
  });
const lively = () => launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });

test('no press is lost while something opens: a row under Today’s card, a tool’s panel, a dialog, a row dragged from the Library', async () => {
  test.setTimeout(150_000);
  const { app, win } = await lively();
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await seed(win);
    await watch(win);
    const today = win.getByTestId('today');
    const home = win.getByTestId('drashti-home');
    // Where a slide's row stands once the playlist is open.
    await home.click();
    await today.getByTestId('today-open').click();
    const row = win.locator('[data-testid="slide-thumb"][data-index="0"]').first();
    await expect(row).toBeVisible();
    const place = await middle(row);
    await whileItOpens(async () => {
      await dispatch(win, { type: 'clearAll' });
      await expect.poll(() => live(win)).toBeNull();
      await quiet(win);
      await home.click();
      await expect(today).toBeVisible();
      const moving = await pressedMeanwhile(win, today.getByTestId('today-open'), place);
      // It put its slide up: a press on a row is a press, whatever was drawn over it.
      await expect.poll(() => live(win)).toBe(0);
      return moving;
    });

    await dispatch(win, { type: 'clearAll' });
    await quiet(win);
    const tool = win.getByTestId('tool-rail-timers');
    const calendar = win.getByTestId('open-calendar');
    const modal = win.locator('[aria-modal="true"]');
    if ((await tool.getAttribute('aria-expanded')) !== 'true') await tool.click();
    await expect(calendar).toBeVisible();
    // Where it stands once the panel is there, not where the panel is drawn on its way.
    const body = win.getByTestId('tool-drawer').locator('[data-tool-body]');
    await expect.poll(() => body.evaluate((node) => node.getAnimations().length)).toBe(0);
    const inTool = await middle(calendar);
    await whileItOpens(async () => {
      if ((await tool.getAttribute('aria-expanded')) === 'true') await tool.click();
      await expect(calendar).toHaveCount(0);
      const moving = await pressedMeanwhile(win, tool, inTool);
      await expect(modal).toBeVisible();
      await win.keyboard.press('Escape');
      await expect(modal).toHaveCount(0);
      return moving;
    });

    await openLibrary(win);
    const open = win.getByTestId('library-tools').getByRole('button', { name: 'New…' });
    const editor = win.getByTestId('words-editor');
    const cancel = editor.getByRole('button', { name: 'Cancel', exact: true });
    await open.click();
    await expect(editor).toBeVisible();
    await expect.poll(() => editor.evaluate((node) => node.getAnimations().length)).toBe(0);
    const inDialog = await middle(cancel);
    await cancel.click();
    await expect(editor).toHaveCount(0);
    await whileItOpens(async () => {
      const moving = await pressedMeanwhile(win, open, inDialog);
      await expect(editor).toHaveCount(0);
      return moving;
    });

    // A row of the Library, taken and pulled while that opens.
    const sheet = win.getByTestId('library-sheet');
    const inLibrary = await middle(sheet.getByTestId('presentation-row').first());
    await whileItOpens(async () => {
      await closeLibrary(win);
      const opening = await draggedMeanwhile(
        win,
        win.getByTestId('library-button'),
        inLibrary,
        'presentation-row',
      );
      await expect(sheet).toBeVisible();
      return opening;
    });
  } finally {
    await app.close();
  }
});

test('a dialog grows out of its button and goes back into it, its dim comes once and leaves LIVE in the light; a tab’s page is uncovered; round a menu it dims; none of it by key or while something is live', async () => {
  test.setTimeout(150_000);
  const { app, win } = await lively();
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await seed(win);
    await quiet(win);
    // The Library itself opens out of its button first: New… is where it stands once that is over.
    const library = await openLibrary(win);
    await expect.poll(() => library.evaluate((node) => node.getAnimations().length)).toBe(0);
    await watch(win);
    const open = win.getByTestId('library-tools').getByRole('button', { name: 'New…' });
    const editor = win.getByTestId('words-editor');
    const from = (await middle(open)).box;

    // How dark it is behind the dialog, frame by frame: the dim and whatever is painted over it, together.
    await win.evaluate(() => {
      const page = globalThis as Seen;
      const look = () => {
        const over = document.querySelector('[data-testid="words-editor"]')?.closest('.fixed');
        let light = 1;
        for (const node of over?.children ?? []) {
          if (!node.matches('[data-dim31], [data-operator-motion-paint]')) continue;
          const style = getComputedStyle(node);
          const ink = document.createElement('canvas').getContext('2d');
          if (!ink || style.visibility !== 'visible') continue;
          ink.fillStyle = style.backgroundColor;
          ink.fillRect(0, 0, 1, 1);
          const [r = 0, g = 0, b = 0, alpha = 0] = ink.getImageData(0, 0, 1, 1).data;
          if (r + g + b < 12) light *= 1 - (alpha / 255) * Number(style.opacity);
        }
        if (over) page.dims31.push(1 - light);
        if (page.dims31.length < 60) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await open.click();
    await expect(editor).toBeVisible();
    const grew = (await moves(win, 'words-editor')).find((m) => m.frames[0]?.['clipPath'] !== undefined);
    if (!grew) throw new Error('the dialog’s own box does not move');
    expect(grew.ms).toBeLessThanOrEqual(360);
    // Drawn over its button at first: its middle there.
    const first = String(grew.frames[0]?.['transform']);
    const [x = 0, y = 0] = [...first.matchAll(/(-?[\d.]+)px/gu)].map((m) => Number(m[1]));
    const said = `the button ${JSON.stringify(from)}, the dialog ${JSON.stringify(grew.box)}, its first frame ${first}`;
    expect(Math.abs(grew.box.left + grew.box.width / 2 + x - from.x - from.width / 2), said).toBeLessThan(
      1.5,
    );
    expect(Math.abs(grew.box.top + grew.box.height / 2 + y - from.y - from.height / 2), said).toBeLessThan(
      1.5,
    );
    await expect.poll(() => win.evaluate(() => (globalThis as Seen).dims31.length)).toBeGreaterThan(40);
    const dims = await win.evaluate(() => (globalThis as Seen).dims31);
    expect(Math.max(...dims), 'the dim behind a dialog comes once').toBeLessThanOrEqual(0.61);
    expect(Math.max(...dims), 'and comes').toBeGreaterThan(0.5);
    // LIVE is not under it.
    const overLive = () => {
      const box = document.querySelector('[data-arrangement-slot="live"]')?.getBoundingClientRect();
      if (!box) return 'no LIVE';
      const dim = document.querySelector<HTMLElement>('[data-dim31]');
      if (!dim) return 'no dim';
      dim.style.pointerEvents = 'auto';
      const at = document.elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      dim.style.pointerEvents = '';
      return at.includes(dim) ? 'dimmed' : 'in the light';
    };
    expect(await win.evaluate(overLive)).toBe('in the light');

    await forget(win);
    await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(editor).toHaveCount(0);
    const back = (await moves(win)).find((m) => m.frames[1]?.['transform'] === first);
    if (!back) throw new Error('it does not go back to where it came from');
    expect(back.ms).toBeLessThan(grew.ms);

    // Reveal with masks: the page of a tab is uncovered by an edge.
    await forget(win);
    await library.getByRole('tab', { name: 'Media' }).click();
    await expect
      .poll(async () => (await moves(win, 'pour')).some((m) => m.frames[1]?.['clipPath']?.includes('100%')))
      .toBe(true);
    await library.getByRole('tab', { name: 'Presentations' }).click();
    await closeLibrary(win);

    // Stage the focus: round a menu, and gone with it.
    const node = win.getByTestId('playlist-node').filter({ hasText: SABHA });
    const menu = win.getByRole('menu');
    const stage = win.locator('[data-answer-layer31="stage"]');
    await node.click({ button: 'right' });
    await expect(menu).toBeVisible();
    await expect(stage).toHaveCount(1);
    expect(await stage.evaluate((dim) => getComputedStyle(dim).pointerEvents)).toBe('none');
    await win.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(stage).toHaveCount(0);

    // By key it is there at once, and nothing round it changes.
    await node.focus();
    await win.keyboard.press('Shift+F10');
    await expect(menu).toBeVisible();
    await expect(stage).toHaveCount(0);
    await win.keyboard.press('Escape');

    // Something on the screens: calm.
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const deck = (await d.library.listPresentations())[0];
      if (deck) await d.engine.dispatch({ type: 'goLive', presentationId: deck.id, slideIndex: 0 });
    });
    await expect.poll(() => live(win)).toBe(0);
    await quiet(win);
    await openLibrary(win);
    await forget(win);
    await open.click();
    await expect(editor).toBeVisible();
    expect((await moves(win, 'words-editor')).filter((m) => m.frames[0]?.['clipPath'])).toEqual([]);
    expect(await moves(win, 'pour')).toEqual([]);
    // The dim lies under the dialog, for who reads it by its colours too.
    await expect.poll(() => editor.evaluate((node) => node.getAnimations().length)).toBe(0);
    await expectNoSeriousA11yIssues(win, 'a dialog over its dim');
  } finally {
    await app.close();
  }
});

test('a ring once the work is done and never before; a list, a slider and a column’s edge give 24 px at most and their values stop where they did', async () => {
  test.setTimeout(150_000);
  const { app, win } = await lively();
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      for (let n = 1; n <= 40; n++) await d.playlists.create(`Placeholder list ${String(n)}`, null, false);
      await d.engine.dispatch({ type: 'clearAll' });
    });
    const nodes = win.getByTestId('playlist-node');
    // By its name alone: a row's words end in how many are in it, and "list 4" with its 0 reads "list 40".
    await expect(
      win.getByTestId('playlist-node-name').filter({ hasText: /^Placeholder list 40$/u }),
    ).toHaveCount(1);
    await quiet(win);
    await watch(win);

    // Pulse to confirm: words made into slides. A press that was refused has none.
    await openLibrary(win);
    const editor = win.getByTestId('words-editor');
    const make = editor.getByRole('button', { name: 'Make slides' });
    await win.getByTestId('library-tools').getByRole('button', { name: 'New…' }).click();
    await forget(win);
    await make.click();
    await expect(editor.locator('[data-notice]')).toBeVisible();
    expect(await moves(win, 'ring')).toEqual([]);
    await editor.getByRole('textbox').first().fill('Placeholder nine words');
    await editor.locator('textarea').first().fill('Placeholder line one\nPlaceholder line two');
    await forget(win);
    await make.click();
    await expect(editor).toHaveCount(0);
    await expect.poll(async () => (await moves(win, 'ring')).length).toBeGreaterThan(0);
    for (const ring of await moves(win, 'ring')) expect(ring.ms).toBeLessThan(500);
    await closeLibrary(win);

    // Rubber band, a list: it stands at its end, gives, and is back in its place.
    const list = nodes.first().locator('xpath=ancestor::*[contains(@class,"overflow-y-auto")][1]');
    const over = await middle(list);
    await list.evaluate((node) => node.scrollTo(0, node.scrollHeight));
    const end = await list.evaluate((node) => node.scrollTop);
    expect(end).toBeGreaterThan(0);
    await win.mouse.move(over.x, over.y);
    await forget(win);
    for (let turn = 0; turn < 4; turn++) await trackpad(app, win, over, 47);
    await expect.poll(async () => (await given(win)).length).toBeGreaterThan(0);
    expect(Math.max(...(await given(win)))).toBeLessThanOrEqual(24);
    expect(await list.evaluate((node) => node.scrollTop)).toBe(end);
    await expect.poll(() => list.evaluate((node) => getComputedStyle(node).transform)).toBe('none');

    // The LIVE column's edge, dragged far past its limit.
    const edge = win.getByRole('separator', { name: /live/iu }).first();
    const grip = await middle(edge);
    await forget(win);
    await win.mouse.move(grip.x, grip.y);
    await win.mouse.down();
    await win.mouse.move(grip.x - 700, grip.y, { steps: 6 });
    await expect.poll(async () => (await given(win)).length).toBeGreaterThan(0);
    expect(Math.max(...(await given(win)))).toBeLessThanOrEqual(24);
    const width = await edge.evaluate((node) => ({
      now: Number(node.getAttribute('aria-valuenow')),
      least: Number(node.getAttribute('aria-valuemin')),
      most: Number(node.getAttribute('aria-valuemax')),
    }));
    expect(width.now).toBeGreaterThanOrEqual(width.least);
    expect(width.now).toBeLessThanOrEqual(width.most);
    await win.mouse.up();
    await expect.poll(() => edge.evaluate((node) => getComputedStyle(node).transform)).toBe('none');

    // A level, dragged past its most: a round knob's mark goes on a few degrees and comes back (alpha.31, the owner's
    // knobs of 25 Dec); a line, as a contrast theme has it, gives as every line does.
    await win.getByTestId('tool-rail-audio').click();
    const mark = win.getByTestId('sound-level-audio').locator('.level-knob b');
    const turned = () => mark.evaluate((node) => Number.parseFloat(getComputedStyle(node).rotate));
    await expect.poll(turned).toBe(135);
    const round = await middle(mark);
    await win.mouse.move(round.x, round.y);
    await win.mouse.down();
    await win.mouse.move(round.x, round.y - 200, { steps: 5 });
    await expect.poll(turned).toBeGreaterThan(138);
    expect(await turned()).toBeLessThanOrEqual(141);
    await win.mouse.up();
    await expect.poll(turned).toBe(135);
    await win.emulateMedia({ contrast: 'more' });
    await expect(mark).toBeHidden();
    const level = win.locator('[data-testid^="sound-level-"][data-testid$="-slider"]').first();
    await expect(level).toBeVisible();
    await expect.poll(() => level.evaluate((node) => node.getAnimations().length)).toBe(0);
    const knob = await middle(level);
    await forget(win);
    await win.mouse.move(knob.x, knob.y);
    await win.mouse.down();
    await win.mouse.move(knob.box.x + knob.box.width + 200, knob.y, { steps: 5 });
    await expect.poll(async () => (await given(win)).length).toBeGreaterThan(0);
    expect(Math.max(...(await given(win)))).toBeLessThanOrEqual(24);
    await expect(level).toHaveValue('100');
    await win.mouse.up();
    await expect.poll(() => level.evaluate((node) => getComputedStyle(node).transform)).toBe('none');
    await win.emulateMedia({ contrast: 'no-preference' });

    // Fitts: what is smaller than 32 px to a press, noted for the report.
    const small = await win.evaluate(() => {
      const CONTROL = 'button, [role="tab"], [role="switch"], a[href]';
      return [...document.querySelectorAll<HTMLElement>(CONTROL)].flatMap((node) => {
        const { x, y, width, height } = node.getBoundingClientRect();
        if (width === 0 || height === 0 || node.closest('[inert]')) return [];
        // How far up and down from its middle a press still lands on it.
        const lands = (at: number) => document.elementFromPoint(x + width / 2, at)?.closest(CONTROL) === node;
        let tall = 0;
        for (let at = y + height / 2; at > y - 8 && lands(at); at--) tall++;
        for (let at = y + height / 2 + 1; at < y + height + 8 && lands(at); at++) tall++;
        const name = node.dataset['testid'] ?? node.getAttribute('aria-label') ?? node.textContent.trim();
        return tall > 0 && tall < 32
          ? [
              `${name.slice(0, 40)}: drawn ${String(Math.round(width))} × ${String(Math.round(height))}, ${String(tall)} to a press`,
            ]
          : [];
      });
    });
    await test.info().attach('small-targets.txt', {
      body: [...new Set(small)].join('\n'),
      contentType: 'text/plain',
    });
  } finally {
    await app.close();
  }
});
