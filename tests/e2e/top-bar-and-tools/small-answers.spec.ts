import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openEditor, sourceWord } from '../decks/deck-edit-fixtures';
import {
  chooseMenuItem,
  closeLibrary,
  editorGroup,
  importAndGetIds,
  openLibrary,
  type PageGlobals,
} from '../helpers/helpers';
import { chooseInPanel, ENGLISH, openPanel, writeFlows } from '../sabha-flow/sabha-flow';
import { makeTestVideo } from '../helpers/shows/test-media';
import { launchMotionApp, owner } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { openMore } from '../helpers/menu-more';

/*
 * alpha.31's small answers (the owner's twenty small movements; src/renderer/src/motion/answers/answers.ts): each plays on the
 * right part right after its press, what is pressed works at once, nothing is left behind, and with reduced motion, or for
 * a press made on the keyboard, none of them plays while everything still works.
 */

interface Play {
  on: string;
  what: string[];
  ms: number;
  first: Record<string, unknown>;
}
type Watch = typeof globalThis & { plays31?: { seen: Play[]; hold: boolean; held: Animation[] } };

/** Every movement a script starts in the page from now on, by the part it is on. */
async function watch(page: Page, hold = false): Promise<void> {
  await page.evaluate((hold) => {
    const w = globalThis as Watch;
    if (w.plays31) {
      Object.assign(w.plays31, { seen: [], hold, held: [] });
      return;
    }
    const plays = { seen: [] as Play[], hold, held: [] as Animation[] };
    w.plays31 = plays;
    const own = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')?.value as Element['animate'];
    const parts = [
      '[data-answer-old]',
      '[data-answer-face]',
      '[data-answer-layer="words"] *',
      '[data-answer-layer="notice"]',
      '[data-answer-layer="edge"]',
      '[data-console-choice-surface]',
      '[data-console-choice-exit]',
      '[data-console-label]',
      '[role="menuitem"]',
      'circle, path, polyline',
      '[role="dialog"]',
      'input',
    ];
    Element.prototype.animate = function (this: Element, frames, options) {
      const animation = own.call(this, frames, options);
      const effect = animation.effect;
      if (!(effect instanceof KeyframeEffect)) return animation;
      const keys = effect.getKeyframes();
      const { delay, duration } = effect.getComputedTiming();
      // A folding menu's words, and what is laid over a tick box the browser draws, are in a closed root of their own.
      const host = this.getRootNode() instanceof ShadowRoot ? 'in a closed root' : null;
      plays.seen.push({
        on:
          (host ?? parts.find((part) => this.matches(part)) ?? this.localName) + (effect.pseudoElement ?? ''),
        what: Object.keys(keys[0] ?? {})
          .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key))
          .sort(),
        ms: Math.round(Number(delay) + Number(duration)),
        first: { ...keys[0] },
      });
      if (plays.hold) {
        animation.pause();
        plays.held.push(animation);
      }
      return animation;
    };
  }, hold);
}
const seen = (page: Page): Promise<Play[]> => page.evaluate(() => (globalThis as Watch).plays31?.seen ?? []);
const on = async (page: Page, part: string): Promise<Play[]> =>
  (await seen(page)).filter((play) => play.on === part);
/** What was held goes on to its end. */
const letGo = (page: Page) =>
  page.evaluate(() => {
    const plays = (globalThis as Watch).plays31;
    if (!plays) return;
    plays.hold = false;
    for (const animation of plays.held) if (animation.playState === 'paused') animation.play();
  });

/**
 * Nothing plays any more but a light on words and the colour's own over the bar, and nothing that was painted for an
 * answer is in the page. What is round an open menu stays set back for as long as that is open (motion/answers/focus.ts), and
 * no longer.
 */
async function nothingLeft(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => ({
        playing: document
          .getAnimations()
          .filter(
            (a) =>
              a.effect?.getComputedTiming().iterations !== Infinity &&
              a.playState !== 'finished' &&
              !(a.effect as KeyframeEffect | null)?.target?.closest('[data-touch-layer]'),
          ).length,
        paint: [
          ...document.querySelectorAll<HTMLElement>(
            '[data-answer-old], [data-answer-face], [data-answer-layer], [data-console-choice-exit], [data-dissolving]',
          ),
        ]
          .map((node) => node.dataset['answerLayer'] ?? Object.keys(node.dataset).join(' '))
          .filter((name) => name !== 'stage' || !document.querySelector('[data-console-choice-menu]')),
        // The window's own warm-up, unseen for a while after the start (alpha.33), is no answer's.
        held: [...document.querySelectorAll<HTMLElement>('[style*="will-change"]')]
          .filter((part) => !part.closest('[data-warm-up], [data-chip-warm-up], [data-warm-ui-cover]'))
          // What stands back behind an open sheet is held for as long as it does (motion/showpieces/step-back.ts), and no longer.
          .filter((part) => part.style.scale === '')
          .map((part) => {
            const round = part.parentElement?.closest('[data-testid], [data-motion], [role]');
            return `${part.outerHTML.slice(0, 200)} in ${round?.outerHTML.slice(0, 120) ?? 'the page'}`;
          }),
      })),
    )
    .toEqual({ playing: 0, paint: [], held: [] });
}
const boxOf = async (part: Locator) => {
  const box = await part.boundingBox();
  if (!box) throw new Error('not on screen');
  return box;
};
/** Where the part of a menu's face that is drawn stands now, by its cut. */
const drawnOf = (face: Locator) =>
  face.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const [cut = ''] = getComputedStyle(node).clipPath.split('round');
    // In shares of the face (motion/showpieces/cut.ts); the browser may leave out a side that is as another.
    const sides = [...cut.matchAll(/(-?[\d.]+)%/gu)].map(([, share]) => Number(share) / 100);
    if (sides.length === 0) throw new Error(`no shares in ${cut}`);
    const [down = 0, across = down, up = down, back = across] = sides;
    const [top, right, bottom, left] = [
      down * box.height,
      across * box.width,
      up * box.height,
      back * box.width,
    ];
    return {
      x: box.left + left,
      y: box.top + top,
      width: box.width - left - right,
      height: box.height - top - bottom,
    };
  });
/** The ✕ the browser draws at the end of a search box. */
async function pressItsCross(page: Page, search: Locator): Promise<void> {
  const box = await boxOf(search);
  const inside = await search.evaluate((node) => parseFloat(getComputedStyle(node).paddingRight));
  await page.mouse.click(box.x + box.width - inside - 6, box.y + box.height / 2);
}
const sendNotice = (app: ElectronApplication, text: string) =>
  app.evaluate(({ BrowserWindow }, said) => {
    for (const w of BrowserWindow.getAllWindows())
      if (w.webContents.getURL().includes('index.html')) w.webContents.send('app:notice', { text: said });
  }, text);

async function start(more: Record<string, string> = {}) {
  const { app, win } = await launchMotionApp({
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_SEED_PLACEHOLDERS: '',
    ...more,
  });
  const errors: string[] = [];
  win.on('pageerror', (e) => errors.push(e.message));
  await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    for (const name of ['Placeholder aarti', 'Placeholder kirtan'])
      await d.library.newFromWords(name, 'Placeholder words one\n\nPlaceholder words two');
  });
  await quietOver(win);
  return { app, win, errors };
}
/**
 * For 0.8 s after the show changes nothing starts to move (engine/show-quiet.ts). By the window's own clock, which says
 * Infinity until the first change: the window's first copy of a show with nothing up in it is none.
 */
const quietOver = (win: Page) =>
  expect
    .poll(async () => (await owner(win)).sinceShow ?? 0, 'the show has not changed for 0.8 s')
    .toBeGreaterThan(800);
const motion = (win: Page) => expect(win.locator('html')).toHaveAttribute('data-console-motion', 'on');

test('a menu grows out of its own button, its first row pressed at once, and folds back; a right-click’s grows from the pointer', async () => {
  const { app, win, errors } = await start();
  try {
    const sheet = await openLibrary(win);
    await motion(win);
    await nothingLeft(win);
    const importer = sheet.getByRole('button', { name: 'Import…', exact: true });
    const button = await boxOf(importer);
    await watch(win, true);
    await importer.click();
    const menu = win.getByRole('menu', { name: 'Import', exact: true });
    await expect(menu).toBeVisible();
    const [grows] = await on(win, '[data-console-choice-surface]');
    expect([grows?.what, grows?.ms]).toEqual([['clipPath'], 220]);
    // Its first frame is the button's own rectangle.
    const first = await drawnOf(menu.locator('[data-console-choice-surface]'));
    for (const side of ['x', 'y', 'width', 'height'] as const)
      expect(first[side], `the face's ${side}`).toBeCloseTo(button[side], 0);
    // What is round it steps back, its button does not; and no place is kept clear for the menu, which stands above that:
    // it was seen as a bright box round the menu until it was as large.
    expect(
      await win.locator('[data-answer-layer="stage"] > span').evaluate(
        (dim, { menu, button }) => {
          const [, cut = ''] = /"(.+)"/u.exec(getComputedStyle(dim).clipPath) ?? [];
          const pen = new OffscreenCanvas(1, 1).getContext('2d');
          const dark = (box: { x: number; y: number; width: number; height: number }) =>
            pen?.isPointInPath(new Path2D(cut), box.x + box.width / 2, box.y + box.height / 2, 'evenodd');
          return { menu: dark(menu), button: dark(button) };
        },
        { menu: await boxOf(menu), button },
      ),
    ).toEqual({ menu: true, button: false });
    // Its rows follow 18 ms apart, and are all there in 240 ms.
    const rows = await on(win, '[role="menuitem"]');
    expect(rows.map((r) => r.ms - (rows[0]?.ms ?? 0))).toEqual(rows.map((_, i) => i * 18));
    for (const play of await seen(win)) expect(play.ms).toBeLessThanOrEqual(240);
    // Held at its first frame, what is pressed is under the pointer already: the row's own top edge.
    const item = menu.getByRole('menuitem').last();
    const row = await boxOf(item);
    expect(
      await item.evaluate((node, at) => node.contains(document.elementFromPoint(at.x, at.y)), {
        x: row.x + 4,
        y: row.y + 2,
      }),
    ).toBe(true);
    await letGo(win);
    await nothingLeft(win);
    expect(await boxOf(item), 'a row never moved').toEqual(row);
    expect(await boxOf(importer), 'nor did the button').toEqual(button);

    await watch(win);
    await win.mouse.click(720, 800);
    await expect(menu).toHaveCount(0);
    // Its line, and its ground (its ::after) cut inside that: without the second its line would be gone as it folds.
    const folds = (await seen(win)).filter((play) => play.on.startsWith('[data-console-choice-exit]'));
    expect(folds.map((f) => [f.on, ...f.what, f.ms])).toEqual([
      ['[data-console-choice-exit]', 'clipPath', 130],
      ['[data-console-choice-exit]::after', 'clipPath', 130],
      ['[data-console-choice-exit]', 'opacity', 130],
    ]);
    // What its rows say goes back with it, and nobody can read or press it there.
    expect((await on(win, 'in a closed root')).map((f) => [f.what, f.ms])).toEqual([[['opacity'], 90]]);
    await nothingLeft(win);

    // A second press on its own button only closes it.
    await importer.click();
    await expect(menu).toBeVisible();
    await nothingLeft(win);
    await importer.click();
    await nothingLeft(win);
    await expect(menu).toHaveCount(0);
    await importer.click();
    await expect(menu).toBeVisible();
    await win.mouse.click(720, 800);
    await nothingLeft(win);

    // A right-click's menu, from the pointer's own place.
    const at = await boxOf(win.getByTestId('presentation-row').first());
    await watch(win, true);
    await win.mouse.click(at.x + 90, at.y + 12, { button: 'right' });
    await expect(win.getByRole('menu')).toBeVisible();
    const from = await drawnOf(win.locator('[data-console-choice-surface]'));
    expect(from.x + from.width / 2).toBeCloseTo(at.x + 90, 0);
    expect(from.y + from.height / 2).toBeCloseTo(at.y + 12, 0);
    await letGo(win);
    // By the keyboard nothing moves.
    await watch(win);
    await win.keyboard.press('Escape');
    await expect(win.getByRole('menu')).toHaveCount(0);
    expect((await seen(win)).filter((play) => play.on.startsWith('[data-console-choice-exit]'))).toEqual([]);
    await nothingLeft(win);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('a search box’s words dissolve as it is cleared, over a box that takes typing at once', async () => {
  const { app, win, errors } = await start();
  try {
    await openLibrary(win);
    await motion(win);
    const search = win.getByTestId('library-search');
    await search.click();
    await search.fill('Placeholder kirtan');
    // Taken out by the person's own hand, letter by letter or all at once, they are simply gone.
    await watch(win, true);
    await search.press('ControlOrMeta+a');
    await search.press('Backspace');
    await expect(search).toHaveValue('');
    expect(await on(win, '[data-answer-layer="words"] *')).toEqual([]);
    // Nor for Escape: nothing moves for a key.
    await search.fill('Placeholder kirtan');
    await watch(win, true);
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await nothingLeft(win);
    expect(await on(win, '[data-answer-layer="words"] *')).toEqual([]);
    await search.fill('Placeholder kirtan');
    await watch(win, true);
    await pressItsCross(win, search);
    await expect(search).toHaveValue('');
    await expect.poll(async () => (await on(win, '[data-answer-layer="words"] *')).length).toBe(18);
    for (const piece of await on(win, '[data-answer-layer="words"] *')) {
      expect(piece.what).toEqual(['filter', 'opacity', 'transform']);
      expect(piece.ms).toBeLessThanOrEqual(300);
    }
    const layer = win.locator('[data-answer-layer="words"]');
    expect(
      await layer.evaluate((node) => ({
        hidden: node.getAttribute('aria-hidden'),
        inert: (node as HTMLElement).inert,
        words: node.textContent,
        takes: getComputedStyle(node).pointerEvents,
      })),
    ).toEqual({ hidden: 'true', inert: true, words: '', takes: 'none' });
    // Typed over the words still going: every letter is in the box.
    await win.keyboard.type('aarti');
    await expect(search).toHaveValue('aarti');
    await letGo(win);
    await nothingLeft(win);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('a dialog refused by a press shakes once in its red edge, again if it is pressed again, and never for typing', async () => {
  const { app, win, errors } = await start();
  try {
    const sheet = await openLibrary(win);
    await motion(win);
    await sheet.getByRole('button', { name: 'New…' }).click();
    const editor = win.getByTestId('words-editor');
    await expect(editor).toBeVisible();
    await nothingLeft(win);
    const place = await boxOf(editor);
    const make = editor.getByRole('button', { name: /^Make slides/ });
    const shakes = async () =>
      (await on(win, '[role="dialog"]')).filter((play) => play.what.includes('translate'));

    await watch(win);
    await make.click();
    await expect(editor.getByText('Give the presentation a name.')).toBeVisible();
    await expect.poll(async () => (await shakes()).map((play) => play.ms)).toEqual([320]);
    expect((await on(win, '[data-answer-layer="edge"]')).length).toBe(2);
    await nothingLeft(win);
    const after = await boxOf(editor);
    expect([after.x, after.width]).toEqual([place.x, place.width]);

    // The same press again, refused in the same words.
    await watch(win);
    await make.click();
    await expect.poll(async () => (await shakes()).length).toBe(1);
    await nothingLeft(win);

    // Nor, refused all the same, for a press made on the keyboard.
    await watch(win);
    await make.press('Enter');
    await expect(editor.getByText('Give the presentation a name.')).toBeVisible();
    await nothingLeft(win);
    expect(await seen(win)).toEqual([]);

    // Words typed, one of them wrong or not, never shake it.
    await watch(win);
    const name = editor.getByRole('textbox').first();
    await name.click();
    await win.keyboard.type('Placeholder');
    await expect(name).toHaveValue('Placeholder');
    await nothingLeft(win);
    expect(await shakes()).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('Copy becomes Copied: its words, its icon and its tick, in a button that is its new size at once', async () => {
  test.setTimeout(120_000);
  const { app, win, errors } = await start();
  try {
    const file = await makeTestVideo(
      win,
      join(mkdtempSync(join(tmpdir(), 'drashti-a31-')), 'Placeholder.webm'),
      {
        seconds: 3,
        hue: 200,
        tone: 440,
      },
    );
    await importAndGetIds(win, [file]);
    // The person's own clipboard is left alone.
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('media:copy-details');
      ipcMain.handle('media:copy-details', () => true);
    });
    const library = await openLibrary(win);
    await motion(win);
    const open = async () => {
      await library.getByRole('tab', { name: 'Media', exact: true }).click();
      await win.getByTestId('media-row').first().click({ button: 'right' });
      await openMore(win);
      await win.getByRole('menuitem', { name: 'Media information…' }).click();
      const info = win.getByTestId('media-info');
      await expect(info.getByRole('button', { name: 'Copy', exact: true })).toBeEnabled();
      await nothingLeft(win);
      return info;
    };
    const info = await open();
    await watch(win, true);
    await info.getByRole('button', { name: 'Copy', exact: true }).click();
    const copied = info.getByRole('button', { name: 'Copied', exact: true });
    await expect(copied).toBeVisible();
    const [words, old, face] = [
      await on(win, '[data-console-label]'),
      await on(win, '[data-answer-old]'),
      await on(win, '[data-answer-face]'),
    ];
    expect(words.map((p) => [p.what, p.ms])).toEqual([[['filter', 'opacity', 'translate'], 200]]);
    expect(old.map((p) => [p.what, p.ms])).toEqual([[['filter', 'opacity', 'translate'], 200]]);
    expect(face.map((p) => [p.what, p.ms])).toEqual([[['clipPath'], 200]]);
    const ticks = (await on(win, 'circle, path, polyline')).filter((p) =>
      p.what.includes('strokeDashoffset'),
    );
    expect(ticks).toHaveLength(1);
    expect(ticks[0]?.ms).toBeLessThanOrEqual(260);
    // Held at the first frame, the button is its final size, reads as it says, and is pressed to its very edge.
    const held = await boxOf(copied);
    expect(
      await copied.evaluate((node, at) => node.contains(document.elementFromPoint(at.x, at.y)), {
        x: held.x + held.width - 3,
        y: held.y + held.height / 2,
      }),
    ).toBe(true);
    expect(await copied.textContent()).toBe('Copied');
    await letGo(win);
    await nothingLeft(win);
    expect(await boxOf(copied)).toEqual(held);
    expect(await copied.evaluate((node) => (node as HTMLElement).style.cssText), 'nothing held on it').toBe(
      '',
    );

    // By the keyboard they are changed at once: nothing moves for a key.
    await win.keyboard.press('Escape');
    await expect(info).toHaveCount(0);
    const again = await open();
    await again.getByRole('button', { name: 'Copy', exact: true }).focus();
    await watch(win);
    await win.keyboard.press('Enter');
    await expect(again.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
    await expect(again.locator('button .lucide-check')).toBeVisible();
    expect(await seen(win)).toEqual([]);
    await nothingLeft(win);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('Save in Edit Video, pressed by the mouse, has its own ground, edge and shadow again after Saving…', async () => {
  test.setTimeout(120_000);
  const { app, win, errors } = await start();
  try {
    const file = await makeTestVideo(
      win,
      join(mkdtempSync(join(tmpdir(), 'drashti-a31-')), 'Placeholder.webm'),
      { seconds: 3, hue: 200, tone: 440 },
    );
    await importAndGetIds(win, [file]);
    const library = await openLibrary(win);
    await motion(win);
    await library.getByRole('tab', { name: 'Media', exact: true }).click();
    await win.getByTestId('media-row').first().click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Edit video…', exact: true }).click();
    const dialog = win.getByTestId('edit-video');
    await dialog.getByRole('button', { name: 'Speed and fades', exact: true }).click();
    const save = dialog.locator('footer [data-variant="primary"]');
    const ground = () => save.evaluate((node) => getComputedStyle(node).backgroundImage);
    await dialog.getByLabel('Speed', { exact: true }).selectOption('2');
    await expect(save).toBeEnabled();
    const own = await ground();
    expect(own).toContain('gradient');

    // The hand on it: it is drawn aside, its ground on a face of its own. Then pressed where it stands.
    const at = await boxOf(save);
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
    await expect
      .poll(async () => {
        await win.mouse.move(x - 4, y);
        await win.mouse.move(x, y);
        return save.getAttribute('data-console-magnetic-active');
      })
      .toBe('');
    await watch(win);
    await win.mouse.down();
    await win.mouse.up();
    await expect(save).toBeDisabled();
    await expect(save).toHaveText('Save');
    await expect(save.locator('[data-answer-old], [data-answer-face]')).toHaveCount(0);
    expect((await on(win, '[data-answer-old]')).length, 'its words changed as an answer').toBeGreaterThan(0);
    expect(
      await save.evaluate((node) => {
        const { background, borderColor, boxShadow } = (node as HTMLElement).style;
        return { background, borderColor, boxShadow };
      }),
      'nothing is left on it',
    ).toEqual({ background: '', borderColor: '', boxShadow: '' });

    // The next change turns it on again, as it was.
    await win.mouse.move(x, y - 200);
    await dialog.getByLabel('Speed', { exact: true }).selectOption('1');
    await expect(save).toBeEnabled();
    await expect.poll(ground).toBe(own);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

/**
 * How clear working words are, and the light over them, on the ground of the box they are in: its colour over what it
 * stands on, as a button turned off in a light colour has none of its own.
 */
const contrastOn = (words: Locator, box: string) =>
  words.evaluate((node, box) => {
    const pen = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    const light = (colours: string[]) => {
      if (!pen) return 0;
      pen.clearRect(0, 0, 1, 1);
      for (const colour of colours) {
        pen.fillStyle = colour;
        pen.fillRect(0, 0, 1, 1);
      }
      const [r = 0, g = 0, b = 0] = [...pen.getImageData(0, 0, 1, 1).data].map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const under: string[] = [];
    for (let el: Element | null = node.closest(box) ?? node; el; el = el.parentElement)
      under.unshift(getComputedStyle(el).backgroundColor);
    const ground = light(under);
    return [node.firstElementChild, node.querySelector('[data-work-light] > [data-words]')].map((part) => {
      const [hi = 0, lo = 0] = [light([getComputedStyle(part ?? node).color]), ground].sort((a, b) => b - a);
      return (hi + 0.05) / (lo + 0.05);
    });
  }, box);

test('words that say work is running have a light until the work ends, 7:1 at every moment', async () => {
  const { app, win, errors } = await start();
  try {
    await motion(win);
    // The check ends when the test says so.
    await app.evaluate(({ ipcMain }) => {
      const w = globalThis as typeof globalThis & { answer31?: (report: unknown) => void };
      ipcMain.removeHandler('ready:check');
      ipcMain.handle('ready:check', () => new Promise((answer) => (w.answer31 = answer)));
    });
    await chooseMenuItem(app, 'tools-ready');
    const ready = win.getByRole('dialog', { name: 'Ready?' });
    const working = ready.locator('header [data-working]');
    await expect(working).toHaveText('Checking…');
    // One light, over the words' own box and no further, by moving alone.
    const light = working.locator('[data-work-light]');
    expect(
      await light.evaluate((node) => {
        const playing = node.getAnimations({ subtree: true });
        const [own, words] = [node, node.previousElementSibling].map((part) => part?.getBoundingClientRect());
        return {
          loops: playing.map((a) => a.effect?.getComputedTiming().iterations),
          moves: [
            ...new Set(
              playing.flatMap((a) =>
                a.effect instanceof KeyframeEffect
                  ? a.effect.getKeyframes().flatMap((k) => Object.keys(k))
                  : [],
              ),
            ),
          ].filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)),
          // Plus nought: a hair narrower rounds to a nought with a minus, which is no 0 to toEqual.
          wider: Math.round((own?.width ?? 0) - (words?.width ?? 0)) + 0,
          higher: Math.round((own?.height ?? 0) - (words?.height ?? 0)) <= 4,
        };
      }),
    ).toEqual({ loops: [3, 3], moves: ['transform'], wider: 0, higher: true });
    // Both its colours against what the words stand on.
    const contrast = await contrastOn(working, '[role="dialog"]');
    expect(Math.min(...contrast)).toBeGreaterThanOrEqual(7);
    expect(contrast[1], 'the light is seen on the words').toBeGreaterThan((contrast[0] ?? 0) * 1.2);

    // Over: no light, in the same moment.
    await app.evaluate(() => {
      (globalThis as typeof globalThis & { answer31?: (report: unknown) => void }).answer31?.({ lines: [] });
    });
    await expect(win.locator('[data-work-light]')).toHaveCount(0);
    await expect(win.locator('[data-working]')).toHaveCount(0);

    // The button that asks again turns itself off for it: its words are as clear in the colours it comes to rest in, and
    // it is not faded with what cannot be pressed.
    const again = ready.getByTestId('ready-again');
    await again.click();
    await expect(again).toBeDisabled();
    const says = again.locator('[data-working]');
    await expect(says).toHaveText('Checking…');
    await expect
      .poll(() => again.evaluate((node) => node.getAnimations().length), 'its colours are there')
      .toBe(0);
    expect(Math.min(...(await contrastOn(says, 'button')))).toBeGreaterThanOrEqual(7);
    expect(await again.evaluate((node) => getComputedStyle(node).opacity)).toBe('1');
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('the light over “Loading the messages…” never makes the narrowest tool column scroll sideways', async () => {
  const { app, win, errors } = await start();
  try {
    await motion(win);
    // The messages never come, so their words stay; the column is as narrow as it goes.
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('messages:list');
      ipcMain.handle('messages:list', () => new Promise(() => undefined));
    });
    const splitter = win.getByRole('separator', { name: 'Resize the live column', exact: true });
    await splitter.press('Home');
    await expect
      .poll(async () => splitter.getAttribute('aria-valuenow'))
      .toBe(await splitter.getAttribute('aria-valuemin'));
    // By its own button: the helper that opens a tool waits until the messages have come.
    await win.getByTestId('tool-rail-messages').click();
    // The tool itself, whose list comes with it: until its code is there, a stand-in says the same words. And open: on its
    // way out of its button (motion/showpieces/pour.ts) it stands past the column itself.
    const tool = win.getByTestId('tool-slot-messages');
    await expect(tool.getByRole('list')).toHaveCount(1);
    await expect(tool.locator('[data-answer-layer="pour"]')).toHaveCount(0);
    const words = win.getByTestId('tool-drawer-scroll').locator('[data-working]');
    await expect(words).toHaveText('Loading the messages…');
    await expect(words).toBeVisible();
    // At each moment of its three passes, and at rest after them.
    const seen = await words.evaluate((node) => {
      const light = node.querySelector('[data-work-light]');
      const plays = light?.getAnimations({ subtree: true }) ?? [];
      const column = node.closest('[data-testid="tool-drawer-scroll"]');
      const wider = new Set<number>();
      for (const play of plays) play.pause();
      for (let part = 0; part <= 60; part++) {
        for (const play of plays)
          play.currentTime = (Number(play.effect?.getComputedTiming().endTime) * part) / 60;
        wider.add(column ? column.scrollWidth - column.clientWidth : NaN);
      }
      return { plays: plays.length, width: column?.clientWidth ?? 0, wider: [...wider] };
    });
    console.log(
      `the tool column, ${String(seen.width)} px wide: ${JSON.stringify(seen.wider)} px to scroll sideways`,
    );
    expect(seen).toMatchObject({ plays: 2, wider: [0] });
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('a notice opens out of the pill round its icon and folds back into it; its frame and its buttons hold still', async () => {
  const { app, win, errors } = await start();
  try {
    await motion(win);
    await win.mouse.move(700, 400);
    await nothingLeft(win);
    await watch(win, true);
    await sendNotice(app, 'Saved the picture as “Placeholder.png”.');
    const card = win.getByTestId('operator-notice');
    await expect(card).toBeVisible();
    const face = (await on(win, '[data-answer-face]')).find((p) => p.what.includes('clipPath'));
    expect(face?.ms).toBe(300);
    // Work that ended well: the tick in its ring draws itself.
    const drawn = (await on(win, 'circle, path, polyline')).filter((p) =>
      p.what.includes('strokeDashoffset'),
    );
    expect(drawn).toHaveLength(2);
    for (const line of drawn) expect(line.ms).toBeLessThanOrEqual(260);
    const [frame, dismiss] = [await boxOf(card), card.getByRole('button', { name: 'Dismiss' })];
    const at = await boxOf(dismiss);
    expect(
      await dismiss.evaluate((node, at) => node.contains(document.elementFromPoint(at.x, at.y)), {
        x: at.x + at.width - 2,
        y: at.y + 2,
      }),
    ).toBe(true);
    await letGo(win);
    await nothingLeft(win);
    expect([await boxOf(card), await boxOf(dismiss)]).toEqual([frame, at]);
    expect(await card.evaluate((node) => node.style.cssText), 'its own ground is back').toBe('');

    await watch(win);
    await dismiss.click();
    await expect(card).toHaveCount(0);
    expect((await on(win, '[data-answer-layer="notice"]')).map((p) => [p.what, p.ms])).toEqual([
      [['opacity'], 170],
    ]);
    await nothingLeft(win);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('the Undo line opens out of a pill as any notice, once for each change; its place and its Undo hold still, and for a key it is simply there', async () => {
  // Its ten seconds stand still: however slow the computer, it is there for the second change.
  const { app, win, errors } = await start({ DRASHTI_TEST_UNDO_LINE: '1' });
  try {
    await motion(win);
    const add = (name: string) =>
      win.evaluate(
        (name) =>
          (globalThis as PageGlobals).drashti.playlists.create(name, null, false).then(() => undefined),
        name,
      );
    for (const name of ['Placeholder one', 'Placeholder two', 'Placeholder three']) await add(name);
    const row = (name: string) => win.getByTestId('playlist-node').filter({ hasText: name });
    const ask = async (name: string) => {
      await row(name).click({ button: 'right' });
      await win.getByRole('menuitem', { name: 'Delete…' }).click();
      const yes = win.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true });
      await expect(yes).toBeVisible();
      await nothingLeft(win);
      return yes;
    };
    const line = win.getByTestId('undo-removal');
    const faces = async () =>
      (await on(win, '[data-answer-face]')).filter((play) => play.what.includes('clipPath'));

    let yes = await ask('Placeholder one');
    await watch(win, true);
    await yes.click();
    await expect(line).toContainText('Placeholder one');
    expect(
      (await faces()).map((play) => play.ms),
      'its face opens, once',
    ).toEqual([300]);
    const undo = line.getByRole('button', { name: /Undo/u });
    const [frame, at] = [await boxOf(line), await boxOf(undo)];
    expect(
      await undo.evaluate((node, at) => node.contains(document.elementFromPoint(at.x, at.y)), {
        x: at.x + at.width - 3,
        y: at.y + at.height / 2,
      }),
      'its Undo takes a press from the first frame',
    ).toBe(true);
    expect(
      await line.evaluate((node) =>
        [...node.children]
          .filter((part) => part.ariaHidden !== 'true')
          .map((part) => getComputedStyle(part).opacity),
      ),
      'its words and its Undo are solid from the first frame',
    ).toEqual(['1', '1']);
    await letGo(win);
    await nothingLeft(win);
    expect([await boxOf(line), await boxOf(undo)]).toEqual([frame, at]);
    expect(await line.evaluate((node) => (node as HTMLElement).style.cssText), 'its own ground is back').toBe(
      '',
    );

    // Another change while it stands: its words alone.
    yes = await ask('Placeholder two');
    await watch(win);
    await yes.click();
    await expect(line).toContainText('Placeholder two');
    await nothingLeft(win);
    expect(await faces()).toEqual([]);

    // Taken back by a press, and the next change made on the keyboard: there at once.
    await undo.click();
    await expect(row('Placeholder two')).toHaveCount(1);
    await expect(line).toContainText('Placeholder one');
    await undo.click();
    await expect(row('Placeholder one')).toHaveCount(1);
    await expect(line).toHaveCount(0);
    yes = await ask('Placeholder three');
    await yes.focus();
    await watch(win);
    await win.keyboard.press('Enter');
    await expect(line).toContainText('Placeholder three');
    await nothingLeft(win);
    expect(await faces()).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

/** The first group's languages in Screens: two radios, and a tick box for each language. */
async function languages(win: Page) {
  await win.getByRole('button', { name: 'Screens', exact: true }).click();
  const picker = win.getByTestId('language-picker').first();
  await picker.scrollIntoViewIfNeeded();
  return picker;
}

/** What plays on a tick box or a round choice. */
const onBoxes = async (page: Page) =>
  (await seen(page)).filter((play) => play.on === 'in a closed root' || play.on.startsWith('input::'));

test('a tick box fills and its tick draws itself, unticking wipes it back, a radio’s dot grows; for a key each is at once', async () => {
  const { app, win, errors } = await start();
  try {
    await motion(win);
    const picker = await languages(win);
    await nothingLeft(win);
    const some = picker.getByTestId('languages-some');
    await watch(win);
    await some.click();
    await expect(some).toBeChecked();
    // The ball that comes and the one that goes, each with its fill.
    await expect
      .poll(async () => (await onBoxes(win)).map((p) => [p.on, ...p.what]))
      .toEqual([
        ['input::before', 'clipPath'],
        ['input::after', 'scale'],
        ['input::before', 'clipPath'],
        ['input::after', 'scale'],
      ]);
    await nothingLeft(win);

    const row = picker.getByTestId('language-row').first();
    const box = row.getByRole('checkbox');
    const words = row.locator('label > span').first();
    await expect(box).toBeChecked();
    for (const [on31, by, drawn] of [
      [false, 'pointer', 'by us'],
      [true, 'pointer', 'by us'],
      [false, 'pointer', 'by the browser'],
      [true, 'pointer', 'by the browser'],
      [false, 'key', 'by us'],
    ] as const) {
      await win.emulateMedia({ contrast: drawn === 'by us' ? null : 'more' });
      const target = picker.getByRole('checkbox', { name: 'Gujarati' });
      const place = await boxOf(target);
      await watch(win);
      if (by === 'pointer') await target.click();
      else {
        await target.focus();
        await win.keyboard.press('Space');
      }
      await expect(target).toBeChecked({ checked: on31 });
      // Its fill from the middle, and its tick along its line: the box's own two parts (styles/ticks.css), or, where
      // the browser draws the box, a copy laid over it.
      const own = [
        ['input::before', 'clipPath'],
        ['input::after', 'maskPosition'],
      ];
      const laid = [
        ['in a closed root', 'clipPath'],
        ['in a closed root', 'strokeDasharray', 'strokeDashoffset'],
      ];
      await expect
        .poll(async () => (await onBoxes(win)).map((p) => [p.on, ...p.what]), `${by}: ${String(on31)}`)
        .toEqual(by === 'key' ? [] : drawn === 'by us' ? own : laid);
      for (const play of await onBoxes(win)) expect(play.ms).toBeLessThanOrEqual(280);
      await nothingLeft(win);
      const now = await boxOf(target);
      expect([now.width, now.height]).toEqual([place.width, place.height]);
    }
    expect(await words.evaluate((node) => node.getAnimations().length)).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

/** Press it three times, as a hand does: its menu opens, shuts, and opens; it stays shut after the second. */
async function opensShutsOpens(page: Page, opener: Locator, name: string): Promise<void> {
  const menu = page.getByRole('menu');
  await opener.click();
  await expect(menu, `${name}: the first press opens it`).toBeVisible();
  await nothingLeft(page);
  await opener.click();
  await nothingLeft(page);
  await expect(menu, `${name}: the second shuts it`).toHaveCount(0, { timeout: 2000 });
  await opener.click();
  await expect(menu, `${name}: the third opens it`).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
}
/** The same button from the keyboard: Enter opens its menu, Esc shuts it, and a press shuts what a key opened. */
async function byKey(page: Page, opener: Locator, name: string): Promise<void> {
  const menu = page.getByRole('menu');
  await opener.focus();
  await page.keyboard.press('Enter');
  await expect(menu, `${name}: Enter opens it`).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu, `${name}: Esc shuts it`).toHaveCount(0);
  await expect(opener, `${name}: the keyboard is back on it`).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu, `${name}: Enter opens it again`).toBeVisible();
  await opener.click();
  await nothingLeft(page);
  await expect(menu, `${name}: a press shuts what Enter opened`).toHaveCount(0, { timeout: 2000 });
}

test('a second press on a menu’s own button shuts it: the slide editor’s, a playlist’s More, a flow row’s Actions', async () => {
  const { english } = await writeFlows({ english: ENGLISH });
  const { app, win, errors } = await start();
  try {
    await motion(win);
    const menu = win.getByRole('menu');
    await win.evaluate(async () => {
      await (globalThis as PageGlobals).drashti.playlists.create('Placeholder playlist', null, false);
    });
    const line = win
      .getByTestId('playlist-tree')
      .locator('li')
      .filter({ has: win.getByTestId('playlist-node').filter({ hasText: 'Placeholder playlist' }) });
    await line.hover();
    await opensShutsOpens(win, line.locator('button[aria-label^="More for "]'), 'a playlist’s More');
    // More is the mouse's only: the keyboard opens the same menu on the playlist itself.
    const node = line.getByTestId('playlist-node');
    await node.focus();
    await win.keyboard.press('Shift+F10');
    await expect(menu, 'a playlist: its key opens it').toBeVisible();
    await win.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(node).toBeFocused();

    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, ENGLISH.fileName);
    await panel.getByTestId('flow-row').nth(1).hover();
    const actions = panel.getByTestId('flow-row-more').nth(1);
    await expect(actions, 'the list is narrow: its rows have their Actions').toBeVisible();
    await opensShutsOpens(win, actions, 'a flow row’s Actions');
    await byKey(win, actions, 'a flow row’s Actions');

    const { ed, editor } = await openEditor(app, win, 'Placeholder aarti');
    ed.on('pageerror', (e) => errors.push(e.message));
    await editorGroup(ed, 'Insert');
    for (const [id, name] of [
      ['add-icon', 'Icon'],
      ['add-shape', 'Shape'],
      ['add-timer', 'Timer'],
    ] as const) {
      await opensShutsOpens(ed, editor.getByTestId(id), name);
      await byKey(ed, editor.getByTestId(id), name);
    }
    // Another menu's button opens its own at the same press.
    await editor.getByTestId('add-shape').click();
    await expect(ed.getByRole('menu', { name: 'Add a shape' })).toBeVisible();
    await editor.getByTestId('add-timer').click();
    await expect(ed.getByRole('menu', { name: 'Add a timer' })).toBeVisible();
    await expect(ed.getByRole('menu')).toHaveCount(1);
    await ed.keyboard.press('Escape');
    await expect(ed.getByRole('menu')).toHaveCount(0);

    await sourceWord(editor, 'Placeholder words one').click();
    await editorGroup(ed, 'Words');
    for (const [id, name] of [
      ['words-bullets-menu', 'Kinds of bullet'],
      ['words-numbers-menu', 'Kinds of numbering'],
    ] as const) {
      await expect(editor.getByTestId(id)).toBeEnabled();
      await opensShutsOpens(ed, editor.getByTestId(id), name);
      await byKey(ed, editor.getByTestId(id), name);
    }
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('a press on a disabled button shuts an open menu, and the wallpapers’ picker; a finger that only moves does not', async () => {
  const { app, win, errors } = await start();
  try {
    await motion(win);
    const sheet = await openLibrary(win);
    const importer = sheet.getByRole('button', { name: 'Import…', exact: true }),
      maker = sheet.getByRole('button', { name: 'New…' }),
      menu = win.getByRole('menu'),
      off = win.getByRole('button', { name: /^Clear all/ });
    await expect(off, 'nothing is up: there is nothing to clear').toBeDisabled();
    const box = await off.boundingBox();
    if (!box) throw new Error('Clear all is not in sight');
    const across = box.y + box.height / 2;
    const places = [
      ['its edge', box.x + 6],
      ['its words', box.x + box.width / 2],
    ] as const;
    for (const [place, x] of places) {
      await importer.click();
      await expect(menu).toBeVisible();
      await nothingLeft(win);
      await win.mouse.click(x, across);
      await expect(menu, `the menu, pressed on ${place}`).toHaveCount(0, { timeout: 2000 });
    }
    // A finger that goes down on a button and moves away presses nothing, and the menu stays.
    await importer.click();
    await expect(menu).toBeVisible();
    await nothingLeft(win);
    const from = await maker.boundingBox();
    if (!from) throw new Error('New… is not in sight');
    const at = { x: Math.round(from.x + from.width / 2), y: Math.round(from.y + from.height / 2) };
    const cdp = await win.context().newCDPSession(win);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    for (const by of [20, 50, 90])
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: at.x, y: at.y + by }],
      });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await nothingLeft(win);
    await expect(menu, 'a finger only moved').toBeVisible();
    await expect(win.getByTestId('words-editor')).toHaveCount(0);
    await win.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await closeLibrary(win);

    const picker = win.getByTestId('wallpaper-picker');
    for (const [place, x] of places) {
      await win.getByTestId('wallpaper-choose').click();
      await expect(picker).toBeVisible();
      await nothingLeft(win);
      await win.mouse.click(x, across);
      await expect(picker, `the picker, pressed on ${place}`).toHaveCount(0, { timeout: 2000 });
    }
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('with reduced motion none of them plays, and everything works', async () => {
  const { app, win, errors } = await start();
  try {
    await motion(win);
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'off');
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('ready:check');
      ipcMain.handle('ready:check', () => new Promise(() => undefined));
    });
    await watch(win);
    const sheet = await openLibrary(win);
    await sheet.getByRole('button', { name: 'Import…', exact: true }).click();
    await expect(win.getByRole('menu')).toBeVisible();
    await win.mouse.click(720, 800);
    await expect(win.getByRole('menu')).toHaveCount(0);
    const search = win.getByTestId('library-search');
    await search.fill('Placeholder');
    await pressItsCross(win, search);
    await expect(search).toHaveValue('');
    await sheet.getByRole('button', { name: 'New…' }).click();
    const editor = win.getByTestId('words-editor');
    await editor.getByRole('button', { name: /^Make slides/ }).click();
    await expect(editor.getByText('Give the presentation a name.')).toBeVisible();
    await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
    await closeLibrary(win);
    await sendNotice(app, 'Saved the picture as “Placeholder.png”.');
    const card = win.getByTestId('operator-notice');
    await card.getByRole('button', { name: 'Dismiss' }).click();
    await expect(card).toHaveCount(0);
    const picker = await languages(win);
    await picker.getByTestId('languages-some').click();
    await picker.getByRole('checkbox', { name: 'Gujarati' }).click();
    await expect(picker.getByRole('checkbox', { name: 'Gujarati' })).not.toBeChecked();
    await win.keyboard.press('Escape');
    await chooseMenuItem(app, 'tools-ready');
    const ready = win.getByRole('dialog', { name: 'Ready?' });
    await expect(ready.locator('header')).toContainText('Checking…');
    await expect(win.locator('[data-work-light]')).toHaveCount(0);
    expect(await seen(win)).toEqual([]);
    await nothingLeft(win);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});
