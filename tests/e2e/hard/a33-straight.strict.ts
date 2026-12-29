import { expect, type Locator, type Page, test } from '@playwright/test';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  chooseMenuItem,
  closeLibrary,
  importAndGetIds,
  launchApp,
  letTimePass,
  LIVE_SECTIONS,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { settled } from '../helpers/a11y';
import { fitFaults } from '../helpers/seeing/fit';
import { problemsIn } from '../helpers/seeing/fit-sweep';
import { choosePreviewSize, chooseView } from '../helpers/seeing/playlist-view';
import { dispatch } from '../helpers/seeing/time-bar-helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { goLive, makeSlides } from '../helpers/shows/placeholder-slides';
import { makeTestImage, makeTestTone, makeTestVideo } from '../helpers/shows/test-media';

/*
 * Nothing in the operator window stands crooked (alpha.33; the owner on alpha.32: "why is there misalignment in video
 * places in playlist"). The four places they found, each in the states they saw it in, then a hunt: every view at five
 * sizes and in four colours, its names as long as German's words and in Gujarati, for what lies over another, is cut
 * off, or stands off its neighbours' line. A31_OUT=<folder> keeps pictures; A31_PICTURES=<word> names them.
 */

const OWNER = { width: 1166, height: 690 };
const SIZES = [
  { width: 1024, height: 645 },
  OWNER,
  { width: 1280, height: 780 },
  { width: 1440, height: 900 },
  { width: 2048, height: 1152 },
];
const COLOURS = ['s75', 's82', 's76', 's58'];
const LONG = [
  'Placeholder Begrüßungsveranstaltungsvorbereitungsunterlagenübersicht',
  'પ્લેસહોલ્ડર સાંજની સભાનું લાંબું નામ ઉદાહરણ તરીકે',
  'Placeholder short',
];

/** What the tests named, as Drashti may cut it short. */
const NAMES = [...LONG, 'Language test slides', 'Sample kirtan (placeholder)'];

const OUT = process.env['A31_OUT'];
const WHEN = process.env['A31_PICTURES'] ?? 'now';
const picture = async (win: Page, name: string) => {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  await letTimePass(win, 500, 'the window has settled for its picture');
  await win.screenshot({ path: join(OUT, `${name}-${WHEN}.png`) });
};
const choose = async (win: Page, id: string) => {
  const chosen = await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), id);
  if (!chosen.ok) throw new Error(`Colour ${id} was refused: ${chosen.message}`);
};
const soft = expect.configure({ soft: true });

async function start(size = OWNER, env: Record<string, string> = {}) {
  const { app } = await launchApp(env);
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, size);
  await choose(win, 's75');
  return { app, win, dir: mkdtempSync(join(tmpdir(), 'drashti-straight-')) };
}

/** A playlist of `count` rows, videos and pictures in turn, open in the middle; its rows' ids. */
async function openRows(win: Page, name: string, media: readonly string[], count: number) {
  const ids = await win.evaluate(
    async ({ name, items }) => {
      const { playlists } = (globalThis as PageGlobals).drashti;
      const made = await playlists.create(name, null, false);
      if (!made.ok) throw new Error(made.message);
      const added = await playlists.addItems(made.ids[0] ?? '', null, items);
      if (!added.ok) throw new Error(added.message);
      return added.ids;
    },
    {
      name,
      items: Array.from({ length: count }, (_, i) => ({
        kind: 'media' as const,
        mediaId: media[i % media.length] ?? '',
      })),
    },
  );
  await win.getByTestId('playlist-node').filter({ hasText: name }).click();
  await expect(win.locator('[data-item-row]')).toHaveCount(count);
  return ids;
}

/** What is crooked among the open playlist's cards: a line of them with two tops, and anything over anything. */
const cardFaults = (win: Page) =>
  win.evaluate(() => {
    const list = document.querySelector('[data-testid="playlist-items"]');
    if (!list) return ['no list'];
    const faults: string[] = [];
    const box = (el: Element) => el.getBoundingClientRect();
    const rows = [...list.children].filter((el) => !el.hasAttribute('aria-hidden'));
    const cards = [...list.querySelectorAll('[data-item-row]')].map((row, i) => ({
      name: `card ${String(i + 1)}`,
      row: box(row),
      card: box(row.querySelector('[data-testid="playlist-item"]') ?? row),
      picture: box(row.querySelector('[data-item-preview]') ?? row),
    }));
    cards.forEach((one, i) => {
      const next = cards[i + 1];
      if (!next || next.row.left <= one.row.left) return;
      for (const part of ['card', 'picture'] as const)
        if (Math.abs(one[part].top - next[part].top) > 0.5)
          faults.push(
            `${one.name}’s ${part} at ${one[part].top.toFixed(1)}, ${next.name}’s at ${next[part].top.toFixed(1)}`,
          );
    });
    for (const row of list.querySelectorAll('[data-item-row]')) {
      const [bin, shown] = ['[data-testid="row-delete"]', '[data-item-preview]'].map((s) =>
        row.querySelector(s),
      );
      if (bin && shown && box(bin).left < box(shown).right && box(bin).bottom > box(shown).top + 0.5)
        if (box(shown).width > box(row).width / 2) faults.push('a bin lies over its card’s picture');
    }
    // Everything a row holds stands in the row, and no row lies over another.
    rows.forEach((row, i) => {
      const own = box(row);
      for (const key of row.querySelectorAll('button')) {
        const k = box(key);
        if (k.width && (k.bottom > own.bottom + 0.5 || k.top < own.top - 0.5 || k.right > own.right + 0.5))
          faults.push(
            `row ${String(i + 1)}’s “${key.textContent.trim().slice(0, 20)}” runs ${String(Math.round(k.bottom - own.bottom))} px out of it`,
          );
      }
      for (const other of rows.slice(i + 1)) {
        const o = box(other);
        if (
          Math.min(own.bottom, o.bottom) - Math.max(own.top, o.top) > 0.5 &&
          Math.min(own.right, o.right) - Math.max(own.left, o.left) > 0.5
        )
          faults.push(`row ${String(i + 1)} and another lie over each other`);
      }
    });
    return faults;
  });

/** Pressed at its middle, the control itself is what the mouse meets. */
const pressable = (control: Locator) =>
  control.evaluate((el) => {
    el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    return [0.1, 0.5, 0.9].every((y) => {
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height * y);
      return hit !== null && el.contains(hit);
    });
  });

test('the playlist’s cards: those of a row on one top line, their pictures too, and nothing over anything, from 1 card to 50, chosen, live and Preparing', async () => {
  test.setTimeout(600_000);
  const { app, win, dir } = await start();
  try {
    const video = (name: string, hue: number, seconds: number) =>
      makeTestVideo(win, join(dir, `${name}.mp4`), { seconds, hue, h264: true });
    const media = await importAndGetIds(win, [
      await video(LONG[0] ?? '', 20, 4),
      await makeTestImage(win, join(dir, `${LONG[1] ?? ''}.png`), {
        width: 320,
        height: 180,
        color: '#8a4b08',
      }),
      await video('Placeholder short', 200, 4),
      await video('Placeholder playing', 90, 60),
      makeTestTone(join(dir, 'Placeholder tone.wav'), { seconds: 4 }),
    ]);
    const tone = media.pop() ?? '';
    const playing = media.pop() ?? '';
    const open = win.getByTestId('open-playlist');
    const [first = '', second = ''] = await openRows(win, 'Placeholder cards', [tone, ...media], 4);
    await chooseView(open, 'grid');
    // Small: two and more beside each other in the owner's window, as they had them.
    await choosePreviewSize(open, 160);
    // A video playing holds the trimmed file of a sound's row, which says Preparing meanwhile (a video's needs none).
    expect(
      (
        await dispatch(win, {
          type: 'setBackground',
          background: { kind: 'media', mediaId: playing, media: 'video', fit: 'fit', loop: true },
        })
      ).ok,
    ).toBe(true);
    const card = (id: string) => win.locator(`[data-testid="playlist-item"][data-item-id="${id}"]`);
    await card(first).click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Trim (start, end and markers)…' }).click();
    const trim = win.getByTestId('markers-dialog');
    await trim.getByTestId('markers-start').fill('0:01');
    await trim.getByTestId('markers-end').fill('0:03');
    await trim.getByTestId('markers-save').click();
    await expect(trim).toHaveCount(0);
    await expect(card(first).getByTestId('trim-preparing')).toBeVisible();
    await card(second).click({ modifiers: ['ControlOrMeta'] });
    // As it was until alpha.33: what this looks for is there to be found.
    const was = await win.addStyleTag({
      content: `[data-playlist-layout='grid'] [data-item-row]:not([data-item-group]):not([data-item-kind='header']) {
        display: block !important;
        & > [data-testid='playlist-item'] { display: inline-block !important; height: 100% !important; }
      }`,
    });
    soft(await cardFaults(win), 'the faults as they were').not.toEqual([]);
    await picture(win, '1-cards-preparing-as-it-was');
    await was.evaluate((tag) => (tag as HTMLStyleElement).remove());
    await picture(win, '1-cards-preparing');
    soft(await cardFaults(win), 'one card Preparing').toEqual([]);

    const last = win.locator('[data-item-row]').last();
    await last.getByTestId('playlist-item').click({ modifiers: ['ControlOrMeta'] });
    await last.getByTestId('playlist-item').click({ modifiers: ['ControlOrMeta'] });
    await last.getByTestId('playlist-item').click({ modifiers: ['ControlOrMeta'] });
    await win.getByTestId('playlist-add-video').scrollIntoViewIfNeeded();
    await picture(win, '2-add-a-video-and-up');

    for (const count of [1, 2, 3, 7, 50]) {
      if (count !== 3) await openRows(win, `Placeholder of ${String(count)}`, media, count);
      else await openRows(win, `Placeholder of three`, media, 3);
      for (const size of SIZES) {
        await sizeOperatorWindow(app, win, size);
        for (const at of new Set([0, count >> 1, count - 1])) {
          const row = win.locator('[data-item-row]').nth(at);
          await row.scrollIntoViewIfNeeded();
          // Marked alone: a press on it would put it up.
          const box = row.getByTestId('playlist-item');
          if ((await box.getAttribute('aria-pressed')) !== 'true')
            await box.click({ modifiers: ['ControlOrMeta'] });
          const up = row.locator('[data-move="up"]');
          const what = `${String(count)} cards, the ${String(at + 1)}. chosen, at ${String(size.width)} × ${String(size.height)}`;
          soft(await cardFaults(win), what).toEqual([]);
          if (await up.count())
            for (const key of [up, row.locator('[data-move="down"]')])
              soft(await pressable(key), `${what}: Up and Down can be pressed`).toBe(true);
          await box.click({ modifiers: ['ControlOrMeta'] });
        }
        soft(await pressable(win.getByTestId('playlist-add-video')), 'Add a video… can be pressed').toBe(
          true,
        );
      }
    }
    await sizeOperatorWindow(app, win, OWNER);
    for (const colour of COLOURS) {
      await choose(win, colour);
      soft(await cardFaults(win), `50 cards in ${colour}`).toEqual([]);
    }
  } finally {
    await app.close();
  }
});

/** Edit Video… of the first of Media that has these words. */
async function openEdit(win: Page, name: string) {
  await openLibrary(win);
  await win.getByTestId('library-tab-media').click();
  await win.getByTestId('media-item').filter({ hasText: name }).click({ button: 'right' });
  await win.getByRole('menuitem', { name: 'Edit video…', exact: true }).click();
  const dialog = win.getByTestId('edit-video');
  await expect(dialog).toBeVisible();
  return dialog;
}

test('Edit Video’s parts: a time that is not one says so once, and no field or key of the row moves for it', async () => {
  test.setTimeout(180_000);
  const { app, win, dir } = await start();
  try {
    await importAndGetIds(win, [
      await makeTestVideo(win, join(dir, 'Placeholder part.mp4'), { seconds: 6, h264: true }),
    ]);
    const dialog = await openEdit(win, 'Placeholder part');
    await dialog.getByRole('button', { name: 'Export', exact: true }).click();
    await dialog.getByRole('button', { name: 'Add a part', exact: true }).click();
    const part = dialog.getByTestId('clip-part');
    const tops = () =>
      part.locator('input, button').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().top));
    const line = async (what: string) => {
      const now = await tops();
      soft(Math.max(...now) - Math.min(...now), `${what}: ${now.join(' ')}`).toBeLessThanOrEqual(1);
    };
    await line('a part as it comes');
    await part.locator('input').first().fill('soon');
    await part.scrollIntoViewIfNeeded();
    await picture(win, '3-a-part');
    await line('its start not a time');
    await part.locator('input').last().fill('later');
    await line('neither a time');
    const words = 'Type seconds, such as 600, or a time, such as 10:00 or 1:20:00.';
    soft(await part.getByText(words).count(), 'the help said once').toBe(1);
  } finally {
    await app.close();
  }
});

test('LIVE’s open tool’s place: no ring for the mouse, whatever key comes after it; a calm one for Tab', async () => {
  test.setTimeout(180_000);
  const { app, win } = await start();
  try {
    const slides = await makeSlides(
      win,
      'Placeholder ring',
      ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'].map((words) => ({
        words: `Placeholder ${words}`,
      })),
      { kind: 'cut', durationMs: 0 },
    );
    await goLive(win, slides, 0);
    const place = win.getByTestId('tool-drawer-scroll');
    const ring = (el: Locator) =>
      el.evaluate((node) => {
        const s = getComputedStyle(node);
        return s.outlineStyle === 'none' ? '' : `${s.outlineWidth} ${s.outlineColor}`;
      });
    await win.getByTestId('on-screen-list').click();
    await expect(place).toBeFocused();
    soft(await ring(place), 'clicked').toBe('');
    for (const key of ['PageDown', 'Space', 'Shift', 'ArrowRight']) {
      await win.keyboard.press(key);
      soft(await ring(place), `clicked, then ${key}`).toBe('');
    }
    await picture(win, '4-on-screen-list');
    await win.keyboard.press('Shift+Tab');
    await win.keyboard.press('Tab');
    await expect(place).toBeFocused();
    const kept = await ring(place);
    soft(kept, 'reached with Tab').not.toBe('');
    const accent = await win.evaluate(() => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--color-accent)';
      document.body.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    });
    soft(kept, 'calm: never the accent, red in some colours').not.toContain(accent);
    await picture(win, '4-on-screen-list-by-tab');
  } finally {
    await app.close();
  }
});

test('the Audio and Video levels stand clear of the bar’s line from 645 px of height to 1152, muted and with a notice too', async () => {
  test.setTimeout(180_000);
  const { app, win, dir } = await start();
  try {
    const media = await importAndGetIds(win, [
      await makeTestImage(win, join(dir, 'Placeholder one.png'), {
        width: 320,
        height: 180,
        color: '#8a4b08',
      }),
    ]);
    await openRows(win, 'Placeholder levels', media, 2);
    const gaps = () =>
      win.evaluate(() => {
        const at = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
        const line =
          document.querySelector('[data-arrangement-boundary="bar"]')?.getBoundingClientRect().top ?? 0;
        const [mute, slider, less, desk] = [
          'sound-mute-video',
          'sound-level-video-slider',
          'sound-less-video',
          'sound-mute-audio',
        ].map(at);
        return {
          key: line - (mute?.bottom ?? 0),
          less: line - (less?.bottom ?? 0),
          rail: line - (slider ? slider.top + slider.height / 2 + 10 : 0),
          rows: (mute?.top ?? 0) - (desk?.bottom ?? 0),
        };
      });
    for (const state of ['heard', 'muted', 'muted, with a notice'] as const) {
      if (state === 'muted')
        for (const kind of ['audio', 'video']) await win.getByTestId(`sound-mute-${kind}`).click();
      if (state === 'muted, with a notice') {
        const row = win.locator('[data-item-row]').first();
        await row.hover();
        await row.getByTestId('row-delete').click();
        await expect(win.locator('[data-testid="notice-place"] > *').first()).toBeVisible();
      }
      for (const [width, height] of [
        [1024, 645],
        [1166, 690],
        [1280, 720],
        [1280, 780],
        [1440, 900],
        [2048, 1152],
      ] as const) {
        await sizeOperatorWindow(app, win, { width, height });
        await settled(win);
        const now = await gaps();
        console.log(`LEVELS ${String(height)} ${state} ${JSON.stringify(now)}`);
        await picture(win, `5-levels-${String(height)}-${state.replace(/\W+/gu, '-')}`);
        soft(Math.min(now.key, now.less, now.rail), `${state} at ${String(height)}`).toBeGreaterThanOrEqual(
          8,
        );
      }
    }
  } finally {
    await app.close();
  }
});

/** Controls beside each other in one part that share neither their top, their middle nor their foot. */
const offTheLine = (root: Element): string[] => {
  const CONTROL = 'button, input:not([type="hidden"]), select, [role="switch"], [role="slider"]';
  const out: string[] = [];
  const said = (el: Element) =>
    el.getAttribute('data-testid') ??
    el.getAttribute('aria-label') ??
    (el.textContent.trim().slice(0, 24) || el.tagName);
  const seen = [...root.querySelectorAll<HTMLElement>(CONTROL)].filter(
    (el) =>
      !el.closest('[inert], [aria-hidden="true"]') &&
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
  );
  for (const el of seen) {
    // The two round keys on the columns' own lines stand by those lines.
    if (el.matches('[data-testid="all-tools-key"], [data-testid="left-fold"]')) continue;
    const parts = [
      el.parentElement,
      el.parentElement?.parentElement,
      el.parentElement?.parentElement?.parentElement,
    ];
    const a = el.getBoundingClientRect();
    if (a.width < 2) continue;
    const beside = seen
      .filter(
        (o) =>
          o !== el &&
          o.closest('li') === el.closest('li') &&
          parts.some((p) => p?.contains(o)) &&
          !o.contains(el) &&
          !el.contains(o),
      )
      .map((o) => ({ o, b: o.getBoundingClientRect() }))
      .filter(({ b }) => b.width > 2 && b.left >= a.right - 0.5 && b.left - a.right < 48)
      .filter(
        ({ b }) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 2,
      )
      .sort((x, y) => x.b.left - y.b.left)[0];
    if (!beside) continue;
    const { o, b } = beside;
    const off = Math.min(
      Math.abs(a.top - b.top),
      Math.abs(a.bottom - b.bottom),
      Math.abs(a.top + a.height / 2 - b.top - b.height / 2),
    );
    if (off > 1.5) out.push(`“${said(el)}” and “${said(o)}” are ${off.toFixed(1)} px off one line`);
  }
  // Two fields of one line of a grid, each under a name of its own: the boxes are one line whatever the names take.
  for (const grid of root.querySelectorAll('*')) {
    if (getComputedStyle(grid).display !== 'grid') continue;
    const fields = [...grid.children].flatMap((cell) => {
      // A grid within it lays out its own.
      if (getComputedStyle(cell).display === 'grid' || cell.querySelector('section')) return [];
      const inside = cell.querySelectorAll(
        'input:not([type="hidden"], [type="range"], [type="checkbox"], [type="radio"]), select',
      );
      const [field] = inside;
      return inside.length === 1 && field ? [{ field, cell: cell.getBoundingClientRect() }] : [];
    });
    fields.forEach(({ field, cell }, i) => {
      const next = fields[i + 1];
      if (!next || next.cell.left < cell.right || next.cell.top >= cell.bottom) return;
      const off = Math.abs(field.getBoundingClientRect().bottom - next.field.getBoundingClientRect().bottom);
      if (off > 1.5)
        out.push(`“${said(field)}” and “${said(next.field)}” are ${off.toFixed(1)} px off one line`);
    });
  }
  return [...new Set(out)];
};

test('a hunt through every view at five sizes and in four colours, its names long: nothing over anything, cut off or off its line', async () => {
  test.setTimeout(1_500_000);
  const { app, win, dir } = await start();
  try {
    const media = await importAndGetIds(win, [
      await makeTestVideo(win, join(dir, `${LONG[0] ?? ''}.mp4`), { seconds: 4, h264: true }),
      await makeTestImage(win, join(dir, `${LONG[1] ?? ''}.png`), {
        width: 320,
        height: 180,
        color: '#8a4b08',
      }),
    ]);
    await win.evaluate(async (names) => {
      const d = (globalThis as PageGlobals).drashti;
      for (const name of names) {
        await d.timers.create({
          name,
          kind: 'countdown',
          durationMs: 300_000,
          targetTime: null,
          allowsOverrun: false,
        });
        await d.messages.create({ name, template: `${name} {place}`, fields: {} });
      }
    }, LONG);
    const slides = await makeSlides(
      win,
      LONG[0] ?? '',
      LONG.map((words) => ({ words })),
      { kind: 'cut', durationMs: 0 },
    );
    await openRows(win, LONG[1] ?? '', media, 6);
    await goLive(win, slides, 0);
    const root = win.locator('#root');
    const found = new Map<string, Set<string>>();
    const look = async (view: string, at: Locator = root) => {
      for (const size of SIZES) {
        await sizeOperatorWindow(app, win, size);
        for (const colour of COLOURS) {
          // Simple Mode keeps the colour Pro Mode chose.
          if (view !== 'Simple Mode') await choose(win, colour);
          await settled(win);
          // The window itself by its parts, a sheet or a dialog by its own box.
          const fit = at === root ? await fitFaults(win, NAMES) : await at.evaluate(problemsIn, []);
          const faults = [...fit, ...(await at.evaluate(offTheLine))];
          for (const fault of faults) {
            const where = found.get(`${view}: ${fault}`) ?? new Set();
            where.add(`${String(size.width)} ${colour}`);
            found.set(`${view}: ${fault}`, where);
          }
        }
        await picture(win, `hunt-${view}-${String(size.width)}`);
      }
      await sizeOperatorWindow(app, win, OWNER);
    };
    /** A view that cannot be opened is said, and the hunt goes on. */
    const view = async (name: string, open: () => Promise<unknown>, close?: () => Promise<void>) => {
      try {
        const box = await open();
        await look(name, box ? (box as Locator) : root);
        await close?.();
      } catch (error) {
        found.set(`${name}: not looked at: ${String(error).split('\n')[0] ?? ''}`, new Set(['-']));
        for (let i = 0; i < 2; i++) await win.keyboard.press('Escape');
      }
    };
    const open = win.getByTestId('open-playlist');
    for (const layout of ['list', 'grid', 'cards'] as const)
      await view(`playlist ${layout}`, async () => {
        await chooseView(open, layout);
        const row = win.getByTestId('playlist-item').nth(1);
        if ((await row.getAttribute('aria-pressed')) !== 'true')
          await row.click({ modifiers: ['ControlOrMeta'] });
      });
    for (const tool of LIVE_SECTIONS) await view(`tool ${tool}`, () => openSection(win, tool));
    for (const tab of ['media', 'presentations'])
      await view(
        `library ${tab}`,
        async () => {
          await openLibrary(win);
          const key = win.getByTestId(`library-tab-${tab}`);
          if (await key.count()) await key.click();
        },
        () => closeLibrary(win),
      );
    for (const section of ['Trim', 'Picture', 'Sound', 'Speed and fades', 'Export'])
      await view(
        `Edit Video ${section}`,
        async () => {
          const dialog = await openEdit(win, LONG[0] ?? '');
          await dialog.getByRole('button', { name: section, exact: true }).click();
          return dialog;
        },
        async () => {
          await win.keyboard.press('Escape');
          await expect(win.getByTestId('edit-video')).toHaveCount(0);
          await closeLibrary(win);
        },
      );
    for (const id of [
      'keyboard-shortcuts',
      'set-up-screens',
      'appearance-window',
      'manual',
      'guides',
      'about',
    ])
      await view(
        id,
        async () => {
          await chooseMenuItem(app, id);
          const dialog = win.locator('[aria-modal="true"]').last();
          await expect(dialog).toBeVisible();
          return dialog;
        },
        async () => {
          await win.keyboard.press('Escape');
          await expect(win.locator('[aria-modal="true"]')).toHaveCount(0);
        },
      );
    await view('Today', async () => {
      await win.getByTestId('drashti-home').click();
      await win.getByTestId('today').waitFor();
    });
    await view('Simple Mode', async () => {
      await chooseMenuItem(app, 'switch-mode');
      await win.getByTestId('simple-mode').waitFor();
    });
    const said = [...found].map(([fault, where]) => `${fault} [${[...where].join(', ')}]`);
    for (const line of said) console.log(`CROOKED ${line}`);
    expect(said).toEqual([]);
  } finally {
    await app.close();
  }
});
