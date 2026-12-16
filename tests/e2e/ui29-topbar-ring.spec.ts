import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { arrangementGrid } from '../../src/renderer/src/operator/arrangement-grid';
import { familyOf } from '../../src/shared/appearance/appearances';
import { ARRANGEMENT_IDS } from '../../src/shared/appearance/arrangements';
import { combinationAppearance } from '../../src/shared/appearance/combination-appearance';
import { parseDraftCatalogue } from '../../src/shared/appearance/draft-combination-schema';
import { contrastRatio, over } from '../../src/shared/contrast';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';

/*
 * The top bar's tool chips' keyboard ring (the lead's follow-up to D209). In the nine 'topbar' arrangements the tools
 * stand in the top bar, 50 px chips centred in its 54 px, and its 2 px line (the top slot's boundary, --zone-top-line)
 * lies over the bar's last 2 px. The chips' ring was 2 px inside the chip (24164d7618), so its bottom side lay right on
 * that line: in 813 of the 900 top-bar sets the ring (header-ring) is under 3:1 against the line, 1.00:1 at worst.
 * Here, in every family of every top-bar arrangement, the ring on a top-bar chip is whole and stands at least 3:1
 * against both its neighbours: the surface just inside it and just outside it, at three points along each of its four
 * sides, as the window paints them (each box's own background there, topmost first). The line takes no pointer, so the
 * window's hit test would pass it by; while the ring is read, every box takes one, so the line is found where it is
 * drawn. Inside, the chip's own surface: what it holds (its icon, its caption, its status badge) is its content, not a
 * neighbour. The samples are each family's sets where the top zone's ring reads worst against its line and on its
 * ground; every chip in the bar, More too, is walked in each arrangement's first sample.
 */

const TOOLBAR =
  '[data-arrangement-slot="top"] [data-tool-placement="topbar"] [role="toolbar"][aria-label="Tools"]';
const TOPBAR_ARRANGEMENTS = ARRANGEMENT_IDS.filter(
  (id) => arrangementGrid(id, CI_WINDOW.width).tools === 'topbar',
);

interface Sample {
  id: string;
  name: string;
  family: string;
  tokens: Record<string, string>;
}

function samplesOf(arrangement: string): Sample[] {
  const file = join(
    __dirname,
    '..',
    '..',
    'src',
    'shared',
    'appearance',
    'catalogues',
    `${arrangement}.json`,
  );
  const catalogue = parseDraftCatalogue(JSON.parse(readFileSync(file, 'utf8')) as unknown);
  const sets = catalogue.combinations.map((entry) => {
    const ring = combinationAppearance(entry).decoration['header-ring'];
    return {
      sample: {
        id: entry.id,
        name: entry.name,
        family: familyOf(combinationAppearance(entry)),
        tokens: entry.tokens,
      },
      line: contrastRatio(ring, entry.tokens['--zone-top-line'] ?? '#000000'),
      ground: contrastRatio(ring, entry.tokens['--zone-top-surface'] ?? '#000000'),
    };
  });
  const chosen = new Map<string, Sample>();
  for (const family of new Set(sets.map((s) => s.sample.family))) {
    const of = sets.filter((s) => s.sample.family === family);
    for (const by of ['line', 'ground'] as const) {
      const worst = of.reduce((a, b) => (b[by] < a[by] ? b : a));
      chosen.set(worst.sample.id, worst.sample);
    }
  }
  return [...chosen.values()];
}

interface RingRead {
  name: string;
  visible: boolean;
  width: number;
  ring: { hex: string; alpha: number };
  cuts: string[];
  neighbours: { at: string; hex: string; by: string }[];
  unresolved: string[];
}

/** The focused chip's ring: its colour, what clips it, and the colours the window paints just inside and outside it. */
const readRing = (win: Page): Promise<RingRead | null> =>
  win.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || el === document.body) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('No colour resolver');
    const read = (colour: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, 1, 1);
      const rgba = ctx.getImageData(0, 0, 1, 1).data;
      return {
        hex: `#${[...rgba]
          .slice(0, 3)
          .map((v) => v.toString(16).padStart(2, '0'))
          .join('')}`,
        alpha: (rgba[3] ?? 0) / 255,
      };
    };
    const mix = (top: { hex: string; alpha: number }, under: string): string => {
      const channel = (hex: string, i: number) => Number.parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
      return `#${[0, 1, 2]
        .map((i) =>
          Math.round(channel(top.hex, i) * top.alpha + channel(under, i) * (1 - top.alpha))
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')}`;
    };
    const unresolved: string[] = [];
    const named = (box: Element) =>
      box instanceof HTMLElement
        ? (box.dataset['testid'] ??
          box.dataset['arrangementSlot'] ??
          (box.dataset['arrangementBoundary']
            ? `boundary ${box.dataset['arrangementBoundary']}`
            : undefined) ??
          (box.className && typeof box.className === 'string'
            ? `${box.tagName.toLowerCase()}.${box.className.split(' ')[0] ?? ''}`
            : box.tagName.toLowerCase()))
        : box.tagName.toLowerCase();
    // Every box takes the pointer while the ring is read, so a line drawn with none (the top slot's boundary) is
    // found where it is drawn.
    const probe = document.createElement('style');
    probe.textContent = '*, *::before, *::after { pointer-events: auto !important; }';
    document.head.append(probe);
    try {
      // What the window paints at a point: each box's own background there, from the topmost opaque one down. What
      // the chip holds is its content, not a neighbour of its ring; a point inside the chip has the chip and the boxes
      // it stands in under it.
      const box = el.getBoundingClientRect();
      const paintAt = (x: number, y: number, at: string): { hex: string; by: string } | null => {
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
        const layers: { hex: string; alpha: number }[] = [];
        let by = '';
        const stack: Element[] = document.elementsFromPoint(x, y).filter((b) => b === el || !el.contains(b));
        if (x >= box.left && x < box.right && y >= box.top && y < box.bottom)
          for (let up: Element | null = el; up; up = up.parentElement)
            if (!stack.includes(up)) stack.push(up);
        let opaque = false;
        for (const b of stack) {
          const s = getComputedStyle(b);
          if (s.backgroundImage !== 'none') unresolved.push(`${at}: ${named(b)} has an image`);
          const paint = read(s.backgroundColor);
          if (paint.alpha === 0) continue;
          layers.push(paint);
          by ||= named(b);
          if (paint.alpha === 1) {
            opaque = true;
            break;
          }
        }
        if (!opaque) {
          unresolved.push(`${at}: nothing opaque painted at ${x.toFixed(1)}, ${y.toFixed(1)}`);
          return null;
        }
        let colour = '#000000';
        for (const layer of layers.reverse()) colour = layer.alpha === 1 ? layer.hex : mix(layer, colour);
        return { hex: colour, by };
      };
      const style = getComputedStyle(el);
      const width = style.outlineStyle === 'none' ? 0 : Number.parseFloat(style.outlineWidth);
      const offset = Number.parseFloat(style.outlineOffset) || 0;
      const r = el.getBoundingClientRect();
      const ring = {
        top: r.top - offset - width,
        bottom: r.bottom + offset + width,
        left: r.left - offset - width,
        right: r.right + offset + width,
      };
      const cuts: string[] = [];
      const cutBy = (b: { top: number; bottom: number; left: number; right: number }) =>
        Math.max(b.top - ring.top, ring.bottom - b.bottom, b.left - ring.left, ring.right - b.right);
      for (let at = el.parentElement; at && at !== document.body; at = at.parentElement) {
        const s = getComputedStyle(at);
        if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        const b = at.getBoundingClientRect();
        const top = b.top + at.clientTop;
        const left = b.left + at.clientLeft;
        const by = cutBy({ top, left, bottom: top + at.clientHeight, right: left + at.clientWidth });
        if (by > 0.5) cuts.push(`${at.dataset['testid'] ?? at.tagName.toLowerCase()} ${by.toFixed(1)} px`);
      }
      const byWindow = cutBy({ top: 0, left: 0, bottom: innerHeight, right: innerWidth });
      if (byWindow > 0.5) cuts.push(`the window ${byWindow.toFixed(1)} px`);
      // The pixel just inside the ring (centred half a pixel in from its inner edge, `offset` out of the box) and the
      // one just outside it (half a pixel past `offset + width`), at a quarter, half and three quarters along each side.
      const along = (from: number, to: number) =>
        [0.25, 0.5, 0.75].map((share) => from + (to - from) * share);
      const neighbours: { at: string; hex: string; by: string }[] = [];
      for (const [side, d] of [
        ['inside', offset - 0.5],
        ['outside', offset + width + 0.5],
      ] as const) {
        const points: (readonly [string, number, number])[] = [
          ...along(r.top, r.bottom).flatMap((y) => [
            ['left', r.left - d, y] as const,
            ['right', r.right + d, y] as const,
          ]),
          ...along(r.left, r.right).flatMap((x) => [
            ['top', x, r.top - d] as const,
            ['bottom', x, r.bottom + d] as const,
          ]),
        ];
        for (const [edge, x, y] of points) {
          const at = `${side} ${edge}`;
          const paint = paintAt(x, y, at);
          if (paint) neighbours.push({ at, ...paint });
        }
      }
      return {
        name: el.getAttribute('aria-label') ?? el.textContent.trim(),
        visible: el.matches(':focus-visible'),
        width,
        ring: read(style.outlineColor),
        cuts,
        neighbours,
        unresolved,
      };
    } finally {
      probe.remove();
    }
  });

async function chooseTopSet(win: Page, arrangement: string, sample: Sample): Promise<void> {
  for (const choice of [`arrangement:${arrangement}`, sample.id])
    expect(
      await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), choice),
      `${arrangement}: choose ${choice}`,
    ).toEqual({ ok: true });
  await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', arrangement);
  const want = {
    surface: (sample.tokens['--zone-top-surface'] ?? '').toLowerCase(),
    line: (sample.tokens['--zone-top-line'] ?? '').toLowerCase(),
  };
  await expect
    .poll(
      () =>
        win.evaluate(() => {
          const css = getComputedStyle(document.documentElement);
          return {
            surface: css.getPropertyValue('--zone-top-surface').trim().toLowerCase(),
            line: css.getPropertyValue('--zone-top-line').trim().toLowerCase(),
          };
        }),
      { message: `${arrangement}/${sample.name}: its top zone applied` },
    )
    .toEqual(want);
  await win.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
}

test('there are top-bar arrangements to measure', () => {
  expect(TOPBAR_ARRANGEMENTS.length).toBeGreaterThan(0);
});

for (const arrangement of TOPBAR_ARRANGEMENTS)
  test(`${arrangement}: the top bar's tool chips' keyboard ring is whole and stands 3:1 against both its neighbours, its line too, in every family`, async () => {
    test.setTimeout(180_000);
    const samples = samplesOf(arrangement);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, CI_WINDOW);
      const failures: string[] = [];
      const families = new Set<string>();
      let lineMet = false;
      for (const [index, sample] of samples.entries()) {
        await chooseTopSet(win, arrangement, sample);
        families.add(sample.family);
        const bar = win.locator(TOOLBAR);
        await expect(bar, `${arrangement}: its tools in the top bar`).toBeVisible();
        const stop = bar.locator('[tabindex="0"]');
        await expect(stop).toHaveCount(1);
        // By the keyboard, so the ring is the keyboard's: onto the stop with Tab from the control before it, then
        // from the first chip along the bar.
        await stop.focus();
        await win.keyboard.press('Home');
        await win.keyboard.press('Shift+Tab');
        await win.keyboard.press('Tab');
        const chips =
          index === 0 ? await bar.locator(':is(.placed-tool-trigger, .placed-tool-more)').count() : 1;
        expect(chips, `${arrangement}: chips in the top bar`).toBeGreaterThan(0);
        const names = new Set<string>();
        for (let chip = 0; chip < chips; chip++) {
          if (chip > 0) await win.keyboard.press('ArrowRight');
          const at = await readRing(win);
          const where = `${arrangement}/${sample.name} (${sample.family})${at ? `, ${at.name}` : ''}`;
          expect(at, `${where}: a top-bar chip has the keyboard`).not.toBeNull();
          if (!at) continue;
          expect(
            await win.evaluate((selector) => document.activeElement?.closest(selector) !== null, TOOLBAR),
            `${where}: in the top bar`,
          ).toBe(true);
          names.add(at.name);
          expect(at.visible, `${where}: the keyboard's ring shows`).toBe(true);
          expect(at.width, `${where}: an at-least-2px ring`).toBeGreaterThanOrEqual(2);
          expect(at.unresolved, `${where}: every neighbour is a plain colour`).toEqual([]);
          if (at.cuts.length > 0) failures.push(`${where}: ring cut by ${at.cuts.join(', ')}`);
          expect(at.neighbours.length, `${where}: neighbours read`).toBeGreaterThanOrEqual(12);
          for (const n of at.neighbours) {
            if (n.by === 'boundary top') lineMet = true;
            const ring = at.ring.alpha === 1 ? at.ring.hex : over(at.ring.hex, at.ring.alpha, n.hex);
            const ratio = contrastRatio(ring, n.hex);
            const failure = `${where}: ring ${at.ring.hex} on ${n.at} ${n.hex} (${n.by}) ${ratio.toFixed(2)}:1`;
            if (ratio < 3 && !failures.includes(failure)) failures.push(failure);
          }
        }
        if (names.size !== chips)
          failures.push(
            `${arrangement}/${sample.name}: ${String(names.size)} of ${String(chips)} chips walked`,
          );
      }
      expect(families.size, `${arrangement}: every family sampled`).toBe(
        new Set(samples.map((s) => s.family)).size,
      );
      test.info().annotations.push({
        type: 'top line',
        description: lineMet ? 'a ring side met the top bar line' : 'no ring side met the top bar line',
      });
      expect(failures, `${arrangement}: top-bar rings under 3:1 or cut`).toEqual([]);
    } finally {
      await app.close();
    }
  });
