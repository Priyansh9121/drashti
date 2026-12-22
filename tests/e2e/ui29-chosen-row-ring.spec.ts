import { ACTIVE_APPEARANCES, DEFAULT_DARK, DEFAULT_LIGHT, ACTIVE_LAYOUTS } from './approved-appearance-axis';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, openLibrary, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * A chosen row's keyboard ring in the playlists' column (sc-run1's inset ring, c82b1fe304): the window's 2 px ring drawn
 * 2 px inside the row (outline-offset -2px), on the open playlist's queue rows and the playlists' tree. A chosen row
 * draws its own edge at its start, the queue's 3 px border and the tree's rail, in the look's second colour, and the
 * ring's start side lies on it; the tree's chosen row has a 1 px frame in it all round too. Focus appearance (WCAG
 * 2.4.13): the pixels the ring changes, at 3:1 or more against the same pixels unfocused, cover at least a 2 px
 * perimeter of the row. Read here side by side, stricter: each of the row's four sides gets a 2 px line of them (0.9 of
 * one or more, counting a pixel a line covers in part by how much), its start side among them.
 *
 * The Library's chosen row, whose edge is on its own button, is read the same way (alpha.31).
 *
 * Read from the window's own pixels, focused by the keyboard and not, the pointer away: in the Console, the one
 * arrangement left (the owner's approved look, 19 Dec 2026: Mirror, Inner spine and Paired bays went with the other
 * arrangements), in Follow, the light and the dark colour it follows, and a plain one, whose edge is no metal (alpha.31),
 * in each Layout.
 */
const PLAIN = ACTIVE_APPEARANCES.find((a) => a.base === 'dark' && !a.moving?.kinds.length)?.id ?? '';
const COLOURS = ['follow', DEFAULT_LIGHT.id, DEFAULT_DARK.id, PLAIN] as const;
const PLAYLIST = 'Placeholder 01';

interface Change {
  /** The row's box in CSS px. */
  width: number;
  height: number;
  /** CSS px² changed at 3:1 or more, and a 2 px perimeter's area. */
  changed: number;
  perimeter: number;
  /** Of the start side's 2 px band, the share changed at 3:1 or more, and its colour there focused and not. */
  startShare: number;
  /** The same for its other sides: 1 is a whole 2 px line along that side changed at 3:1. */
  endShare: number;
  topShare: number;
  bottomShare: number;
  startFocused: string;
  startUnfocused: string;
}

/** The row's pixels as the window draws them, RGBA, at the device's scale. */
async function pixels(win: Page, box: { x: number; y: number; width: number; height: number }) {
  const png = await win.screenshot({ clip: box, animations: 'disabled', caret: 'hide' });
  return win.evaluate(async (b64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${b64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('No canvas');
    ctx.drawImage(image, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    return { width: canvas.width, height: canvas.height, rgba: Array.from(data) };
  }, png.toString('base64'));
}

const luminance = (r: number, g: number, b: number) => {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
/** An rgb() colour as the window gives it. */
const parse = (colour: string): number[] => {
  const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/u.exec(colour);
  if (!m) throw new Error(`Not a colour: ${colour}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};
const ratio = (a: number[], b: number[]) => {
  const [x, y] = [a, b].map((c) => luminance(c[0] ?? 0, c[1] ?? 0, c[2] ?? 0)) as [number, number];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const hex = (rgba: number[], i: number) =>
  `#${[rgba[i], rgba[i + 1], rgba[i + 2]].map((v) => (v ?? 0).toString(16).padStart(2, '0')).join('')}`;

/**
 * How much of a pixel the ring's colour covers (0 to 1), where it reads at 3:1 or more against `under`, the colour it
 * covered: from `was` to `now` the pixel moves `share` of the way from `under` to the ring. `was` defaults to `under`;
 * given apart (a pixel shared with something else), the move must be the ring over `under` alone, channel by channel.
 */
function cover(under: number[], now: number[], ring: number[], was: number[] = under): number | undefined {
  if (ratio(under, ring) < 3) return undefined;
  const span = [0, 1, 2].map((k) => (ring[k] ?? 0) - (under[k] ?? 0));
  const moved = [0, 1, 2].map((k) => (now[k] ?? 0) - (was[k] ?? 0));
  const length = span.reduce((sum, v) => sum + v * v, 0);
  if (length === 0) return undefined;
  const share = Math.min(1, Math.max(0, moved.reduce((sum, v, k) => sum + v * (span[k] ?? 0), 0) / length));
  if (share < 0.1) return undefined;
  // Nothing but the ring: what is left of the move once the ring's share is taken out stays within a few levels.
  if (was !== under && moved.some((v, k) => Math.abs(v - share * (span[k] ?? 0)) > 12)) return undefined;
  return share;
}

/** Until the window's colours have stopped moving (a row's colours glide, transition-colors, and a look's change too):
    every transition and finite animation in it finished, twice over a frame. */
const settled = (row: Locator) =>
  row.evaluate(async () => {
    for (let round = 0; round < 2; round++) {
      const moving = document
        .getAnimations()
        .filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime ?? Infinity)));
      await Promise.all(moving.map((a) => a.finished.catch(() => undefined)));
      await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    }
  });

/** Room around the row for a ring drawn outside it (the window's 2 px ring, 2 px out), and the half pixel past it where a
    row ends between two (Ek's rows, 33 px tall, do). */
const AROUND = 6;
/** How far in the ring's room runs at the row's start and end (its 1 px frame, a 4 px rail and a 2 px line inside it),
    and at its top and foot (clear of Rename and Delete, which a focused chosen row shows). */
const SIDE_IN = 8;
const END_IN = 6;

/** The pixels the ring changes on and around `row`, unfocused against focused by the keyboard. */
async function ringChange(win: Page, row: Locator, shot?: string): Promise<Change> {
  await win.mouse.move(1, 1);
  await row.scrollIntoViewIfNeeded();
  await win.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await settled(row);
  const rect = await row.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      rtl: getComputedStyle(el).direction === 'rtl',
    };
  });
  const box = {
    x: Math.max(0, rect.x - AROUND),
    y: Math.max(0, rect.y - AROUND),
    width: rect.width + 2 * AROUND,
    height: rect.height + 2 * AROUND,
  };
  const before = await pixels(win, box);
  await win.keyboard.press('Shift');
  await row.focus();
  expect(await row.evaluate((el) => el.matches(':focus-visible')), 'the row has the keyboard’s ring').toBe(
    true,
  );
  await settled(row);
  const ringColour = await row.evaluate((el) => getComputedStyle(el).outlineColor);
  const after = await pixels(win, box);
  if (shot) {
    await win.screenshot({ clip: box, path: `${shot}-focused.png`, animations: 'disabled', caret: 'hide' });
    await win.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await settled(row);
    await win.screenshot({ clip: box, path: `${shot}-unfocused.png`, animations: 'disabled', caret: 'hide' });
  }
  await win.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const scale = before.width / box.width;
  // The row's own edges in the picture, in device pixels.
  const left = (rect.x - box.x) * scale;
  const top = (rect.y - box.y) * scale;
  const right = left + rect.width * scale;
  const bottom = top + rect.height * scale;
  const ring = parse(ringColour);
  // The row's own ground, unfocused: the commonest colour just inside its top (no words there).
  const grounds = new Map<string, number[]>();
  const counts = new Map<string, number>();
  for (let x = Math.ceil(left + SIDE_IN * scale); x < right - SIDE_IN * scale; x++) {
    const i = (Math.floor(top + (END_IN - 2) * scale) * before.width + x) * 4;
    const c = [before.rgba[i] ?? 0, before.rgba[i + 1] ?? 0, before.rgba[i + 2] ?? 0];
    const key = c.join(',');
    grounds.set(key, c);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const ground = grounds.get([...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '') ?? [0, 0, 0];
  const sides = { start: 0, end: 0, top: 0, bottom: 0 };
  let covered = 0;
  for (let y = 0; y < before.height; y++)
    for (let x = 0; x < before.width; x++) {
      // The ring's room only: around the row and its outer pixels, not what a focused row shows inside it.
      const midY = y >= top + END_IN * scale && y < bottom - END_IN * scale;
      const midX = x >= left + SIDE_IN * scale && x < right - SIDE_IN * scale;
      const inside = midX && midY;
      if (inside) continue;
      const i = (y * before.width + x) * 4;
      const was = [before.rgba[i] ?? 0, before.rgba[i + 1] ?? 0, before.rgba[i + 2] ?? 0];
      const now = [after.rgba[i] ?? 0, after.rgba[i + 1] ?? 0, after.rgba[i + 2] ?? 0];
      // A pixel counts as far as the ring's colour covers it (a line between two device pixels covers each in part),
      // where the ring there reads at 3:1 or more against what it covered: what was in the pixel, or, where the pixel
      // was shared with something else (a row whose foot falls mid-pixel, its frame's half there), the row's own
      // ground, when the change is the ring's colour over that ground by that much and nothing else.
      const share = cover(was, now, ring) ?? cover(ground, now, ring, was);
      if (share === undefined) continue;
      covered += share;
      const nearLeft = x < left + SIDE_IN * scale;
      const nearRight = x >= right - SIDE_IN * scale;
      if (midY && (rect.rtl ? nearRight : nearLeft)) sides.start += share;
      if (midY && (rect.rtl ? nearLeft : nearRight)) sides.end += share;
      if (midX && y < top + END_IN * scale) sides.top += share;
      if (midX && y >= bottom - END_IN * scale) sides.bottom += share;
    }
  const at = (Math.round(top + rect.height * scale * 0.5) * before.width + Math.round(left + scale)) * 4;
  // A 2 px line along each side, less its corners (where the other sides' strips begin).
  const line = (length: number, corners: number) => 2 * (length - 2 * corners) * scale ** 2;
  return {
    width: rect.width,
    height: rect.height,
    changed: covered / scale ** 2,
    perimeter: 4 * (rect.width + rect.height) - 16,
    startShare: sides.start / line(rect.height, END_IN),
    endShare: sides.end / line(rect.height, END_IN),
    topShare: sides.top / line(rect.width, SIDE_IN),
    bottomShare: sides.bottom / line(rect.width, SIDE_IN),
    startFocused: hex(after.rgba, at),
    startUnfocused: hex(before.rgba, at),
  };
}

async function placeholders(win: Page) {
  await win.evaluate(async (first) => {
    const d = (globalThis as PageGlobals).drashti;
    const words = await d.library.newFromWords(
      'Placeholder words',
      Array.from({ length: 4 }, (_, i) => `Placeholder slide ${String(i + 1)}`).join('\n\n'),
    );
    if (!words.ok) throw new Error(words.message);
    for (let i = 1; i <= 3; i++) {
      const made = await d.playlists.create(i === 1 ? first : `Placeholder 0${String(i)}`, null, false);
      if (!made.ok) throw new Error(made.message);
      if (i === 1) {
        const added = await d.playlists.addItems(
          made.ids[0] ?? '',
          null,
          Array.from({ length: 4 }, () => ({ kind: 'presentation' as const, presentationId: words.id })),
        );
        if (!added.ok) throw new Error(added.message);
      }
    }
  }, PLAYLIST);
}

const choose = async (win: Page, choice: string) =>
  expect(
    await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), choice),
    choice,
  ).toEqual({ ok: true });

test('a chosen row’s inset keyboard ring in the playlists’ column: a 2 px perimeter at 3:1 against the row unfocused, its start side included, over the row’s own chosen edge', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    await placeholders(win);
    const failures: string[] = [];
    const seen: string[] = [];
    await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', 'console');
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).first().click();
    const queueRow = win.locator('.arrangement-playlist-queue li > button').nth(1);
    await expect(queueRow).toBeVisible();
    await queueRow.click();
    /** One row, read focused and not: what it falls short by goes to `failures`. */
    const read = async (colour: string, layout: string, what: string, row: Locator) => {
      const shown = (await win.locator('html').getAttribute('data-appearance')) ?? '?';
      await expect(row, `${colour} ${layout}: ${what}`).toBeVisible();
      const shot = process.env['RING_SHOTS']
        ? `${process.env['RING_SHOTS']}/${colour}-${layout}-${what.split(' ')[1]?.slice(0, 4) ?? ''}`
        : undefined;
      const got = await ringChange(win, row, shot);
      const where = `${colour} (${shown}), ${layout}: ${what} ${got.width.toFixed(0)}×${got.height.toFixed(0)}`;
      seen.push(
        `${where}: ${got.changed.toFixed(0)} of ${got.perimeter.toFixed(0)} px², sides start ${got.startShare.toFixed(2)} end ${got.endShare.toFixed(2)} top ${got.topShare.toFixed(2)} bottom ${got.bottomShare.toFixed(2)} (start ${got.startUnfocused} → ${got.startFocused})`,
      );
      const short = (
        [
          ['start', got.startShare],
          ['end', got.endShare],
          ['top', got.topShare],
          ['bottom', got.bottomShare],
        ] as const
      ).filter(([, share]) => share < 0.9);
      if (short.length > 0)
        failures.push(
          `${where}: ${short.map(([side, share]) => `${side} ${share.toFixed(2)}`).join(', ')} of a 2 px line at 3:1 (start ${got.startUnfocused} unfocused, ${got.startFocused} focused)`,
        );
    };
    const dress = async (colour: string, layout: (typeof ACTIVE_LAYOUTS)[number]) => {
      await choose(win, colour);
      expect(
        await win.evaluate((l) => (globalThis as PageGlobals).drashti.appearance.setLayout(l), layout),
      ).toMatchObject({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-layout', layout);
    };
    for (const colour of COLOURS)
      for (const layout of ACTIVE_LAYOUTS) {
        await dress(colour, layout);
        const tree = win
          .locator(
            "[data-testid='playlist-tree'] :is([aria-current='true'], [aria-selected='true'], .list-row-selected, [data-chosen])",
          )
          .filter({ hasText: PLAYLIST })
          .first();
        const queue = win
          .locator(".arrangement-playlist-queue li > button:is([aria-current='true'], [aria-pressed='true'])")
          .first();
        await read(colour, layout, 'the tree’s chosen row', tree);
        await read(colour, layout, 'the queue’s chosen row', queue);
      }
    // The Library's, whose edge is on the row's own button (alpha.31); its sheet lies over the lists.
    const inLibrary = (await openLibrary(win)).getByTestId('presentation-row').first();
    await inLibrary.click();
    await expect(inLibrary).toHaveAttribute('aria-current', 'true');
    for (const colour of COLOURS)
      for (const layout of ACTIVE_LAYOUTS) {
        await dress(colour, layout);
        await read(colour, layout, 'the Library’s chosen row', inLibrary);
      }
    console.log(seen.join('\n'));
    expect(failures, 'chosen rows whose ring falls short of focus appearance').toEqual([]);
  } finally {
    await app.close();
  }
});
