import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IPC } from '../../../src/shared/bridge/ipc';
import type { PageGlobals } from '../helpers/helpers';
import {
  chooseMenuItem,
  closeLibrary,
  importAndGetIds,
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  outputPages,
  setUpScreen,
  slideEditorWindow,
  windowShowing,
} from '../helpers/helpers';
import { withOpenings } from '../pictures/opening-folder';
import { pointAtNotices } from '../helpers/seeing/notices';
import { goLive, makeSlides } from '../helpers/shows/placeholder-slides';
import { makeTestImage } from '../helpers/shows/test-media';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * alpha.31's access check, in the window itself: a name too long for its line ends in "…" at the smallest window and with
 * the text at 200% (words that change in place had been a box of their own, which the line cut mid-letter); a contrast
 * theme shows a playlist on its way, which a screen reader is told of too, and leaves the show as it was made; and the small buttons of the cards and the
 * studio take a press all over their grown targets, none of which lies over another's. The rules themselves are read from
 * the sources in tests/rules/look/top-bar-and-tools/access.test.ts. Placeholder names only.
 */

/** Ninety letters, as a downloads folder writes them: 810 px in a line of 715 at 1024 px (with spaces they fitted, 711). */
const LONG = 'PLACEHOLDER_MEMBERS_AND_WOMENS_COMMITTEE_WARMING_UP_IN_THE_GROUNDS_ROOM_BEHIND_MAIN_DOORWA';

test('a name of 90 letters ends in "…" in the smallest window and with the text at 200%', async () => {
  const { app } = await launchApp({}, withOpenings());
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = join(mkdtempSync(join(tmpdir(), 'drashti-words-')), `${LONG}.png`);
    const [photo = ''] = await importAndGetIds(win, [await makeTestImage(win, file)]);
    const chosen = await win.evaluate(
      (id) => (globalThis as PageGlobals).drashti.opening.setChoice({ photo: id }),
      photo,
    );
    expect(chosen.ok).toBe(true);
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await chooseMenuItem(app, 'opening');
    const line = win.getByTestId('opening-dialog').getByTestId('opening-photo').locator('p');
    const words = line.locator('[data-words31]');
    await expect(words).toContainText(LONG.slice(0, 80));
    // The whole name is its tip.
    await expect(line).toHaveAttribute('title', new RegExp(`^${LONG.slice(0, 80)}`, 'u'));
    /** The words' own box: what they need, what they have, and whether it stands out of the line that cuts them. */
    const read = () =>
      words.evaluate((el) => {
        const row = el.parentElement?.getBoundingClientRect();
        const own = el.getBoundingClientRect();
        return {
          short: el.scrollWidth - el.clientWidth > 40,
          ends: getComputedStyle(el).textOverflow,
          past: own.right > (row?.right ?? 0) + 0.5,
        };
      });
    const shortened = { short: true, ends: 'ellipsis', past: false };
    await expect.poll(read, 'at 1024 px').toEqual(shortened);
    // And it is drawn: with the rule taken off the words, the line's own end is another picture.
    const drawn = () => line.screenshot({ animations: 'disabled' });
    await expect.poll(async () => (await drawn()).equals(await drawn())).toBe(true);
    const dots = await drawn();
    await words.evaluate((el) => {
      el.style.textOverflow = 'clip';
    });
    expect((await drawn()).equals(dots), 'the "…" is drawn').toBe(false);
    await words.evaluate((el) => {
      el.style.textOverflow = '';
    });
    await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows())
        if (w.webContents.getURL().includes('index.html')) w.webContents.setZoomFactor(2);
    });
    await expect.poll(() => win.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(520);
    await expect.poll(read, 'with the text at 200%').toEqual(shortened);
  } finally {
    await app.close();
  }
});

interface HeldGlobals {
  a31ItemsGo?: () => void;
  a31ItemsAsked?: boolean;
}
/** The main process answers no reading of a playlist's rows (or whatever else asks on this channel) until letItems. */
const holdItems = (app: ElectronApplication, channel: string): Promise<void> =>
  app.evaluate(({ ipcMain }, channel) => {
    type Answer = (...args: unknown[]) => unknown;
    const answers = (ipcMain as unknown as { _invokeHandlers?: Map<string, Answer> })._invokeHandlers;
    const answer = answers?.get(channel);
    if (!answers || !answer) throw new Error(`Nothing answers ${channel}`);
    const held = globalThis as HeldGlobals;
    held.a31ItemsAsked = false;
    const go = new Promise<void>((resolve) => {
      held.a31ItemsGo = resolve;
    });
    answers.set(channel, async (...args) => {
      held.a31ItemsAsked = true;
      await go;
      return answer(...args);
    });
  }, channel);
const letItems = (app: ElectronApplication): Promise<void> =>
  app.evaluate(() => (globalThis as HeldGlobals).a31ItemsGo?.());

test('in a contrast theme a large playlist on its way is seen and said, and Pro and Simple have no stray knob', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.playlists.create('Placeholder long evening', null, false);
      if (!made.ok) throw new Error(made.message);
      const rows = Array.from({ length: 240 }, (_, i) => ({
        kind: 'header' as const,
        label: `Placeholder part ${String(i + 1)}`,
      }));
      const added = await d.playlists.addItems(made.ids[0] ?? '', null, rows);
      if (!added.ok) throw new Error(added.message);
    });
    await win.emulateMedia({ forcedColors: 'active' });
    const knob = win.locator('.console-mode-group [data-console-choice-pill]');
    await expect(knob).toHaveCount(1);
    await expect(knob).toBeHidden();
    await holdItems(app, IPC.playlists.items);
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder long evening' }).click();
    const opening = win.getByRole('status').filter({ hasText: 'Opening the playlist…' });
    await expect(opening).toHaveCount(1);
    // Every shape has an edge that differs from the ground it stands on (a contrast theme takes its own ground away).
    const shapes = win.locator('[data-operator-skeleton][data-shape31="slides"] [data-skeleton-shape] > i');
    await expect(shapes.first()).toBeVisible();
    const unseen = await shapes.evaluateAll((all) =>
      all.flatMap((el) => {
        const s = getComputedStyle(el);
        const face = el.closest('[data-skeleton-face]');
        const ground = face ? getComputedStyle(face).backgroundColor : '';
        const seen = parseFloat(s.borderTopWidth) >= 1 && s.borderTopColor !== ground;
        return seen || el.getBoundingClientRect().width === 0
          ? []
          : [`${s.borderTopWidth} ${s.borderTopColor}`];
      }),
    );
    expect(unseen).toEqual([]);
    await letItems(app);
    await expect(win.getByTestId('playlist-item').first()).toContainText('Placeholder part 1');
    await expect(opening).toHaveCount(0);
  } finally {
    await app.close();
  }
});

/** Every colour the elements under this one are drawn in: a contrast theme replaces them, or drops what it cannot. */
const coloursUnder = (picture: Locator) =>
  picture.evaluate((root) =>
    [...root.querySelectorAll('*')].map((el) => {
      const s = getComputedStyle(el);
      const drawn = [s.color, s.backgroundColor, s.backgroundImage, s.borderTopColor, s.outlineColor];
      return [el.tagName, ...drawn, s.boxShadow, s.textShadow].join(' | ');
    }),
  );
const contrast = async (page: Page, on: boolean) => {
  await page.emulateMedia({ forcedColors: on ? 'active' : 'none', colorScheme: 'light' });
  await expect.poll(() => page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(on);
};
/** What a contrast theme changes in a picture: its ground, and what is drawn on it (the first three of these). */
async function changedByTheme(picture: Locator): Promise<string[]> {
  const read = async () => [
    await picture.evaluate((el) => `ground | ${getComputedStyle(el).backgroundColor}`),
    ...(await coloursUnder(picture)),
  ];
  await contrast(picture.page(), false);
  const asMade = await read();
  expect(asMade.length, 'something is drawn').toBeGreaterThan(1);
  await contrast(picture.page(), true);
  let now: string[] = [];
  const same = async () => {
    now = await read();
    return now.join('\n') === asMade.join('\n');
  };
  // A colour may take its moment to change: what has not come back by then is the theme's.
  await expect
    .poll(same, { timeout: 2000 })
    .toBe(true)
    .catch(() => undefined);
  return now
    .flatMap((line, at) => (line === asMade[at] ? [] : [`${asMade[at] ?? ''} -> ${line}`]))
    .slice(0, 3);
}

test('a contrast theme leaves the show its own colours: on the hall’s screen, on the Stage and in LIVE', async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 0);
    const stageId = await setUpScreen(win, 'Stage', 1);
    await win.evaluate(async (id) => {
      const d = (globalThis as PageGlobals).drashti;
      const group = (await d.screens.get()).groups.find((g) => g.screens.some((s) => s.id === id));
      const set = await d.screens.setGroupRole(group?.id ?? '', 'stage');
      if (!set.ok) throw new Error(set.message);
    }, stageId);
    const roles = () =>
      Promise.all(outputPages(app).map((p) => p.getByTestId('output-root').getAttribute('data-role')));
    await expect.poll(async () => (await roles()).sort()).toEqual(['audience', 'stage']);
    const words = 'Placeholder words one';
    const slides = await makeSlides(win, 'Placeholder contrast', [{ words, background: '#123456' }], {
      kind: 'cut',
      durationMs: 0,
    });
    await goLive(win, slides, 0);
    // LIVE's warm-up goes on beside the show (alpha.33), in small lots while nobody presses: longer, and unseen.
    await expect(win.locator('[data-testid="live-preview"] [data-warm-up]')).toHaveCount(0, {
      timeout: 90_000,
    });
    const shown = [
      ...outputPages(app).map((page) => ({ page, root: 'output-root' })),
      { page: win, root: 'live-preview' },
    ];
    for (const { page, root } of shown) {
      await expect(page.getByTestId(root)).toContainText(words);
      const ground = () => page.getByTestId(root).evaluate((el) => getComputedStyle(el).backgroundColor);
      const asMade = await coloursUnder(page.getByTestId(root));
      // The slide's own ground: the Stage's layout gives the words alone.
      if ((await page.getByTestId(root).getAttribute('data-role')) !== 'stage')
        expect(asMade.join('\n')).toContain('rgb(18, 52, 86)');
      await contrast(page, true);
      expect(await ground(), 'black round the slide').toBe('rgb(0, 0, 0)');
      expect(await coloursUnder(page.getByTestId(root))).toEqual(asMade);
    }
    // LIVE's frame is the window's: in the theme's colour, as its words are, with no glow.
    const frame = await win.getByTestId('live-preview').evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.borderTopColor, s.boxShadow];
    });
    const word = await win.locator('#live-preview-title').evaluate((title) => getComputedStyle(title).color);
    expect(frame).toEqual([word, 'none']);
  } finally {
    await app.close();
  }
});

test('a slide keeps its own colours in a contrast theme wherever it is drawn: a row, a card, Up next, a PDF copy, the editor and its gallery of changes', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const words = 'Placeholder words one';
    const id = await makeSlides(
      win,
      'Placeholder contrast',
      [{ words, background: '#123456' }, { words: 'Placeholder words two' }],
      { kind: 'cut', durationMs: 0 },
    );
    await win.evaluate(async (presentationId) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.playlists.create('Placeholder pictures', null, false);
      if (!made.ok) throw new Error(made.message);
      const added = await d.playlists.addItems(made.ids[0] ?? '', null, [
        { kind: 'presentation', presentationId },
      ]);
      if (!added.ok) throw new Error(added.message);
    }, id);
    // Chosen in the library too, as an operator's would be: with another presentation chosen and not live, Next starts
    // that one at its first slide instead of going on (operator/actions.ts), and Up next shows what Next puts up.
    const sheet = await openLibrary(win);
    const listed = sheet.getByTestId('presentation-row').filter({ hasText: 'Placeholder contrast' });
    await listed.click();
    await expect(listed).toHaveAttribute('aria-current', 'true');
    await closeLibrary(win);
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder pictures' }).click();
    await goLive(win, id, 0);
    const changed: Record<string, string[]> = {};

    const row = win.locator('[data-slide-preview]').filter({ hasText: words }).first();
    const card = win.locator('[data-item-preview]').filter({ hasText: words }).first();
    const next = win.getByTestId('next-up');
    await expect(row).toBeVisible();
    await expect(card).toBeVisible();
    // The second slide has no ground of its own: white words, on the black of the box they are drawn in.
    await expect(next).toContainText('Placeholder words two');
    changed['a row'] = await changedByTheme(row);
    changed['a card'] = await changedByTheme(card);
    changed['Up next'] = await changedByTheme(next);
    // The frame round a slide, and the words beside it, are the theme's.
    expect(await row.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe('rgb(0, 0, 0)');
    expect(
      await win
        .getByTestId('playlist-item')
        .first()
        .evaluate((el) => getComputedStyle(el).color),
    ).toBe('rgb(0, 0, 0)');

    // A PDF copy is drawn on a page nobody sees, which stands still here until it is let go.
    const file = test.info().outputPath('Placeholder copy.pdf');
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath });
    }, file);
    await holdItems(app, IPC.pdfExport.print);
    await win.evaluate(async (presentationId) => {
      const d = (globalThis as PageGlobals).drashti;
      const opened = await d.library.slidesForEdit(presentationId);
      if (!opened.ok) throw new Error(opened.message);
      void d.library.exportPdf(presentationId, opened.doc, opened.stamp);
    }, id);
    const copy = await windowShowing(app, (p) => p.url().includes('pdf-export.html'), 'the PDF copy');
    await expect(copy.locator('[data-slide]')).toContainText(words);
    // Whole, and still from here on: until it asks to be printed, it takes its words' shadows as pictures (its ground
    // see-through for that moment: pdf-export/text-effects.ts).
    await expect.poll(() => app.evaluate(() => (globalThis as HeldGlobals).a31ItemsAsked)).toBe(true);
    changed['a PDF copy'] = await changedByTheme(copy.locator('html'));
    await letItems(app);
    await expect.poll(() => existsSync(file), { timeout: 30_000 }).toBe(true);

    const opened = await win.evaluate(
      (presentationId) => (globalThis as PageGlobals).drashti.slideEditor.open(presentationId, null),
      id,
    );
    expect(opened.ok).toBe(true);
    const { ed, editor } = await slideEditorWindow(app);
    const slide = editor.getByTestId('editor-slide');
    await expect(slide).toContainText(words);
    changed['the editor’s list'] = await changedByTheme(
      editor.getByTestId('editor-slide-thumb').first().locator('[data-a11y-picture]'),
    );
    await editor.getByTestId('slide-transition').click();
    const gallery = ed.getByTestId('transition-gallery');
    const sample = gallery.locator('.tg-sample:has(p)').first();
    await sample.scrollIntoViewIfNeeded();
    await expect(sample).toBeVisible();
    changed['the gallery of changes'] = await changedByTheme(sample);
    await ed.keyboard.press('Escape');
    await expect(gallery).toHaveCount(0);
    // The slide, its selection and its handles, all in their own colours: those are seen on any slide.
    await slide.locator('[data-element]').first().click();
    await expect(editor.getByTestId('handle-rotate')).toBeVisible();
    changed['the editor'] = await changedByTheme(slide.locator('..'));

    expect(Object.entries(changed).filter(([, colours]) => colours.length > 0)).toEqual([]);
  } finally {
    await app.close();
  }
});

/**
 * The grown target of each of these buttons: its size, those that lie over one another, and those that do not take a
 * press all over. A target stands in what holds it (`contain: layout`, ui/buttons/hit-areas.css): its card, its group or, for a
 * key of the header, what stands round that key. So its place is counted from there.
 */
const targets = (page: Page, buttons: string) =>
  page.evaluate((buttons) => {
    const all = [...document.querySelectorAll<HTMLButtonElement>(buttons)].filter((b) => b.checkVisibility());
    const boxOf = (b: HTMLButtonElement) => {
      const s = getComputedStyle(b, '::before');
      if (s.position !== 'fixed' || s.content === 'none') throw new Error(`No target: ${b.outerHTML}`);
      let holder = b.parentElement;
      while (holder && !/layout|content|strict|paint/u.test(getComputedStyle(holder).contain))
        holder = holder.parentElement;
      const from = holder?.getBoundingClientRect();
      const x = (from?.left ?? 0) + (holder?.clientLeft ?? 0) + parseFloat(s.left);
      const y = (from?.top ?? 0) + (holder?.clientTop ?? 0) + parseFloat(s.top);
      const box = { x, y, right: x + parseFloat(s.width), bottom: y + parseFloat(s.height) };
      // As much of it as shows: the notices' place, which scrolls, ends where its first card does.
      for (let p = holder; p; p = p.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(p);
        if (overflowX === 'visible' && overflowY === 'visible') continue;
        const r = p.getBoundingClientRect();
        box.x = Math.max(box.x, r.left + p.clientLeft);
        box.y = Math.max(box.y, r.top + p.clientTop);
        box.right = Math.min(box.right, r.left + p.clientLeft + p.clientWidth);
        box.bottom = Math.min(box.bottom, r.top + p.clientTop + p.clientHeight);
      }
      return box;
    };
    // All where they stand now, before any is scrolled to.
    const read = all.map((b) => {
      const box = boxOf(b);
      return {
        name: (b.getAttribute('aria-label') ?? b.textContent).trim(),
        box,
        size: [Math.round(box.right - box.x), Math.round(box.bottom - box.y)] as const,
      };
    });
    type Box = (typeof read)[number]['box'];
    const crossed = (a: Box, b: Box) =>
      Math.min(a.right, b.right) - Math.max(a.x, b.x) > 0.1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 0.1;
    // Neither another's target, nor a key beside it in its card, its group or the header, as it is drawn.
    const over = read.flatMap((a, i) => [
      ...read
        .slice(i + 1)
        .filter((b) => crossed(a.box, b.box))
        .map((b) => `${a.name} over ${b.name}`),
      ...[
        ...(all[i]
          ?.closest('[data-notice-card], [data-targets], [data-header]')
          ?.querySelectorAll('button') ?? []),
      ]
        .filter((b) => b !== all[i] && b.checkVisibility() && crossed(a.box, b.getBoundingClientRect()))
        .map((b) => `${a.name} over the key ${b.getAttribute('aria-label') ?? b.textContent}`),
    ]);
    const missed = all.flatMap((b, i) => {
      b.scrollIntoView({ block: 'nearest' });
      const { x, y, right, bottom } = boxOf(b);
      // Its ends in its last pixel, which is a whole px on a plain screen: half a px in is what is beside it there.
      const last = 1 / devicePixelRatio;
      const at = [
        [x + 0.5, (y + bottom) / 2],
        [right - last, (y + bottom) / 2],
        [(x + right) / 2, y + 0.5],
        [(x + right) / 2, bottom - last],
      ];
      const lost = at.filter(
        ([px = 0, py = 0]) => document.elementFromPoint(px, py)?.closest('button') !== b,
      );
      return lost.length === 0 ? [] : [`${read[i]?.name ?? ''} ${JSON.stringify(lost)}`];
    });
    const small = read
      .filter(({ size }) => size[0] < 24 || size[1] < 30)
      .map((b) => `${b.name} ${b.size.join(' × ')}`);
    return { found: read.length, over, missed, small, read };
  }, buttons);
/** Whether they have all come to rest, each large enough, pressed all over, and none over another. */
const sound = (page: Page, buttons: string) =>
  expect
    .poll(async () => {
      const { over, missed, small } = await targets(page, buttons);
      return { over, missed, small };
    })
    .toEqual({ over: [], missed: [], small: [] });

/** Real presses at the foot and the head of each target, just inside it: the names of the buttons that heard them. */
async function pressEdges(page: Page, buttons: string): Promise<{ meant: string[]; heard: string[] }> {
  await page.evaluate(() => {
    const heard: string[] = [];
    (globalThis as { a31Heard?: string[] }).a31Heard = heard;
    // Heard here and kept from what it would do, so every card stands to the end.
    addEventListener(
      'click',
      (e) => {
        const b = e.target instanceof Element ? e.target.closest('button') : null;
        heard.push((b?.getAttribute('aria-label') ?? b?.textContent ?? 'none').trim());
        e.stopImmediatePropagation();
        e.preventDefault();
      },
      { capture: true },
    );
  });
  const { read } = await targets(page, buttons);
  const meant: string[] = [];
  for (const { name, box } of read)
    for (const y of [box.bottom - 1, box.y + 1]) {
      await page.mouse.move(box.x - 12, y);
      await page.mouse.click((box.x + box.right) / 2, y);
      meant.push(name);
    }
  return {
    meant,
    heard: await page.evaluate(() => (globalThis as { a31Heard?: string[] }).a31Heard ?? []),
  };
}

/** The cards of the window's foot, drawn as Main's own word of each thing would draw them. */
async function showCards(app: ElectronApplication, win: Page): Promise<void> {
  const views = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    return { links: await d.links.view(), backups: await d.backups.view(), updates: await d.updates.view() };
  });
  const said: [string, unknown][] = [
    [
      IPC.links.changed,
      { ...views.links, phase: 'downloading', kind: 'youtube', progress: { done: 42, total: 100 } },
    ],
    [IPC.backups.changed, { ...views.backups, warning: 'The backup at 9:00 was skipped' }],
    [
      IPC.updates.changed,
      {
        ...views.updates,
        phase: 'available',
        offer: { version: '99.0.0', notes: '', size: 1, releasedAt: '2026-12-23' },
      },
    ],
    [IPC.app.notice, { text: 'A placeholder notice' }],
  ];
  await app.evaluate(({ BrowserWindow }, said) => {
    for (const w of BrowserWindow.getAllWindows())
      if (w.webContents.getURL().includes('index.html'))
        for (const [channel, view] of said) w.webContents.send(channel, view);
  }, said);
}

/** Three files refused by a watched folder, then what the window itself says: notices that stand at once. */
const showStack = (app: ElectronApplication): Promise<void> =>
  app.evaluate(
    ({ BrowserWindow }, { imports, notice }) => {
      const refused = [1, 2, 3].map((i) => ({
        name: `Placeholder file ${String(i)}.odt`,
        reason: 'Drashti doesn’t read .odt files.',
      }));
      for (const w of BrowserWindow.getAllWindows()) {
        if (!w.webContents.getURL().includes('index.html')) continue;
        w.webContents.send(imports, { refused });
        w.webContents.send(notice, { text: 'A placeholder notice' });
      }
    },
    { imports: IPC.library.automaticImportNotice, notice: IPC.app.notice },
  );
/** Where the page would give a press to one of these buttons, though none of them is to be pressed: every 2 px of them all. */
const unseenPresses = (page: Page, buttons: string) =>
  page.evaluate((buttons) => {
    const none = new Set(document.querySelectorAll(buttons));
    const found = new Set<string>();
    for (const b of none) {
      const { left, top, right, bottom } = b.getBoundingClientRect();
      for (let x = left - 8; x <= right + 8; x += 2)
        for (let y = top - 8; y <= bottom + 8; y += 2) {
          const hit = document.elementFromPoint(x, y)?.closest('button');
          if (hit && none.has(hit)) found.add((hit.getAttribute('aria-label') ?? hit.textContent).trim());
        }
    }
    return [...found];
  }, buttons);

test('the small buttons of the cards, the header and the studio take a press all over their targets, none over another', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // Room for every card at once: what scrolls away in a smaller window takes no press there (hidden-hits.strict.ts).
    // 900 was enough until Pro Mode's levels took a row more of LIVE's column (alpha.31): four notices then lacked 8 px.
    await sizeOperatorWindow(app, win, { width: 1280, height: 930 });
    await showCards(app, win);
    for (const id of ['link-stop', 'update-status', 'backup-warning', 'operator-notice'])
      await expect(win.getByTestId(id)).toBeVisible();
    const small = [
      '[data-notice-card] button',
      '[data-testid="drashti-home"]',
      '.arrangement-header-calendar',
      '[data-testid="screens-summary"]',
    ].join(', ');
    await sound(win, small);
    expect((await targets(win, small)).found).toBeGreaterThanOrEqual(7);
    // A button that lifts to the pointer, as Saral's do, keeps its target as it goes.
    const { meant, heard } = await pressEdges(win, small);
    expect(heard).toEqual(meant);

    // Notices at once lie as a stack (motion/notices/notice-stack.css): no button of one behind takes a press by its target.
    await win.reload();
    await operatorReady(win);
    await win.mouse.move(10, 400);
    await showStack(app);
    const behind = win.locator("[data-stand='behind'] button");
    await expect(behind.first()).toBeAttached();
    await expect(win.locator('[data-stack]')).toHaveCSS('--open', '0');
    expect(await unseenPresses(win, "[data-stand='behind'] button")).toEqual([]);
    // Open, each of them is as good as any other.
    await pointAtNotices(win);
    await sound(win, '[data-stand] button');
    expect((await targets(win, '[data-stand] button')).found).toBeGreaterThanOrEqual(3);

    await openSection(win, 'lower-thirds');
    await win.getByTestId('lower-thirds-panel').getByTestId('lower-third-studio').click();
    const studio = await windowShowing(app, (p) => p.url().includes('lower-thirds.html'), 'the studio');
    await expect(studio.getByTestId('lt-studio')).toBeVisible();
    // What stands behind the preview, then the quick words over the movements too.
    await sound(studio, '[data-targets] > button');
    const behindPreview = (await targets(studio, '[data-targets] > button')).found;
    expect(behindPreview).toBe(4);
    await studio.getByRole('tab', { name: 'Animation' }).click();
    await expect(studio.getByRole('toolbar', { name: 'Quick words' })).toBeVisible();
    await sound(studio, '[data-targets] > button');
    expect((await targets(studio, '[data-targets] > button')).found).toBeGreaterThan(behindPreview);
    // Its five words lie in one groove and are as large as a target themselves.
    const words = await studio
      .getByRole('tablist', { name: 'Settings' })
      .getByRole('tab')
      .evaluateAll((all) => all.map((tab) => Math.round(tab.getBoundingClientRect().height)));
    expect(words).toHaveLength(5);
    expect(Math.min(...words)).toBeGreaterThanOrEqual(30);
  } finally {
    await app.close();
  }
});
