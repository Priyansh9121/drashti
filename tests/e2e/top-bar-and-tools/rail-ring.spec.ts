import {
  ACTIVE_ARRANGEMENTS,
  ACTIVE_APPEARANCES,
  activePaint,
} from '../helpers/seeing/approved-appearance-axis';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { familyOf } from '../../../src/shared/appearance/colours/appearances';
import { contrastRatio, over } from '../../../src/shared/words/contrast';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The owner retained Console's side rail and removed top-bar tool placement. Keep the historical ring regression's
 * actual pixel/neighbour checks on the active tool host: every approved colour, all families, every chip in the first
 * colour. The 3:1 floor, clipping checks, keyboard-only focus and twelve-neighbour coverage remain unchanged.
 * Legacy top-bar geometry and folding remain exercised by pure production-component tests.
 */

const RAIL = '[data-arrangement-slot="rail"] [role="toolbar"][aria-label="Tools"]';
const RAIL_ARRANGEMENTS = ACTIVE_ARRANGEMENTS;

interface Sample {
  id: string;
  name: string;
  family: string;
  tokens: Record<string, string>;
}

function samplesOf(_arrangement: string): Sample[] {
  return ACTIVE_APPEARANCES.map((appearance) => {
    const p = activePaint(appearance.id);
    return {
      id: appearance.id,
      name: appearance.name,
      family: familyOf(appearance),
      tokens: {
        '--color-header': p.hd,
        '--color-header-field': p.fr,
      },
    };
  });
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
    // alpha.31's key has a face of its own (buttons.css): one gradient, straight down, under two lights (70095cddd) that
    // are clear while it has the keyboard; an open tool's is one colour all over. Its colour at a height is what the ring
    // lies on there; so is that of the tools' one pane (operator/tools/tool-pill.css), and of the round key half on its edge.
    // A light that can be seen, and any other picture, is still one this test cannot read.
    const isClear = (image: string): boolean => {
      const colours = image.match(/[a-z]+\([^()]*\)/gu) ?? [];
      return (
        colours.length > 0 &&
        colours.every((colour) => read(colour).alpha === 0) &&
        /^radial-gradient\([-\d.%px at,]*\)$/u.test(image.replace(/[a-z]+\([^()]*\)/gu, ''))
      );
    };
    const faceAt = (of: Element, y: number): { hex: string; alpha: number } | null => {
      const { backgroundImage: images, backgroundOrigin: origin } = getComputedStyle(of);
      const all = images.split(/, (?=[a-z-]+-gradient\()/u);
      const stops = /^linear-gradient\((?:180deg, )?((?:[a-z]+\([^()]*\)(?: [\d.]+%)?(?:, )?)+)\)$/u.exec(
        all.at(-1) ?? '',
      )?.[1];
      if (!stops || !all.slice(0, -1).every(isClear)) return null;
      const parts = [...stops.matchAll(/([a-z]+\([^()]*\))(?: ([\d.]+)%)?/gu)].map(
        ([, colour = '', share], i, { length }) => ({
          ...read(colour),
          // Without places of their own they are spread evenly.
          share: share === undefined ? i / (length - 1) : Number(share) / 100,
        }),
      );
      const box = of.getBoundingClientRect();
      const [top, height] = origin.startsWith('border-box')
        ? [box.top, box.height]
        : [box.top + of.clientTop, of.clientHeight];
      const at = Math.min(1, Math.max(0, (y - top) / height));
      const next = Math.max(
        1,
        parts.findIndex((part) => part.share >= at),
      );
      const [from, to] = [parts[next - 1], parts[next]];
      if (!to || from?.alpha !== to.alpha) return null;
      const way = (at - from.share) / (to.share - from.share);
      return { hex: mix({ hex: to.hex, alpha: way }, from.hex), alpha: from.alpha };
    };
    const unresolved: string[] = [];
    const named = (box: Element) =>
      box instanceof HTMLElement
        ? (box.dataset['testid'] ??
          box.dataset['arrangementSlot'] ??
          box.dataset['arrangementBoundary'] ??
          (box.className && typeof box.className === 'string'
            ? `${box.tagName.toLowerCase()}.${box.className.split(' ')[0] ?? ''}`
            : box.tagName.toLowerCase()))
        : box.tagName.toLowerCase();
    // What the window paints at a point: each box's own background there, from the topmost opaque one down. What the
    // chip holds (its icon, its caption) is its content, not a neighbour of its ring. At the window's last pixel the hit
    // test can return no box at all; a point inside the chip then has the chip and the boxes it stands in under it.
    const box = el.getBoundingClientRect();
    const paintAt = (x: number, y: number, at: string): { hex: string; by: string; lit?: string } | null => {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
      const layers: { hex: string; alpha: number }[] = [];
      let by = '';
      let lit: string | undefined;
      const stack: Element[] = document.elementsFromPoint(x, y).filter((b) => b === el || !el.contains(b));
      if (x >= box.left && x < box.right && y >= box.top && y < box.bottom)
        for (let up: Element | null = el; up; up = up.parentElement) if (!stack.includes(up)) stack.push(up);
      let opaque = false;
      for (const b of stack) {
        const s = getComputedStyle(b);
        const face = faceAt(b, y);
        // The still silk of a colour of glass, and the panes over it: read twice, on its ground and on its brightest light.
        const silk =
          document.documentElement.dataset['material'] === 'glass' && b.matches('[data-light-ground31]');
        if (silk) lit = getComputedStyle(document.documentElement).getPropertyValue('--console-w1').trim();
        else if (!face && s.backgroundImage !== 'none') unresolved.push(`${at}: ${named(b)} has an image`);
        // The face, and the box's own colour under one that lets it through.
        for (const paint of face && face.alpha < 1
          ? [face, read(s.backgroundColor)]
          : [face ?? read(s.backgroundColor)]) {
          if (paint.alpha === 0) continue;
          layers.push(paint);
          by ||= named(b);
          opaque = paint.alpha === 1;
        }
        if (opaque) break;
      }
      if (!opaque) {
        unresolved.push(`${at}: nothing opaque painted at ${x.toFixed(1)}, ${y.toFixed(1)}`);
        return null;
      }
      let colour = '#000000';
      for (const layer of layers.reverse()) colour = layer.alpha === 1 ? layer.hex : mix(layer, colour);
      return { hex: colour, by, ...(lit === undefined ? {} : { lit }) };
    };
    const style = getComputedStyle(el);
    const width = style.outlineStyle === 'none' ? 0 : Number.parseFloat(style.outlineWidth);
    const offset = Number.parseFloat(style.outlineOffset) || 0;
    const r = el.getBoundingClientRect();
    const ring = {
      top: r.top - offset - width,
      bottom: r.bottom + offset + width,
      left: r.left - offset - width,
    };
    const right = r.right + offset + width;
    const cuts: string[] = [];
    const cutBy = (box: { top: number; bottom: number; left: number; right: number }) =>
      Math.max(box.top - ring.top, ring.bottom - box.bottom, box.left - ring.left, right - box.right);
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
    // The pixel just inside the ring (centred half a pixel in from its inner edge, `offset` out of the box) and the one
    // just outside it (half a pixel past `offset + width`), at a quarter, half and three quarters along each side.
    const along = (from: number, to: number) => [0.25, 0.5, 0.75].map((share) => from + (to - from) * share);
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
        if (paint) neighbours.push({ at, hex: paint.hex, by: paint.by });
        if (paint?.lit) neighbours.push({ at, hex: read(paint.lit).hex, by: 'the silk’s brightest light' });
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
  });

async function chooseRailSet(win: Page, arrangement: string, sample: Sample): Promise<void> {
  for (const choice of [`arrangement:${arrangement}`, sample.id])
    expect(
      await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), choice),
      `${arrangement}: choose ${choice}`,
    ).toEqual({ ok: true });
  await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', arrangement);
  const want = {
    surface: (sample.tokens['--color-header'] ?? '').toLowerCase(),
    edge: (sample.tokens['--color-header-field'] ?? '').toLowerCase(),
  };
  await expect
    .poll(
      () =>
        win.evaluate(() => {
          const css = getComputedStyle(document.documentElement);
          return {
            surface: css.getPropertyValue('--color-header').trim().toLowerCase(),
            edge: css.getPropertyValue('--color-header-field').trim().toLowerCase(),
          };
        }),
      { message: `${arrangement}/${sample.name}: its top zone applied` },
    )
    .toEqual(want);
  await win.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
}

test('there are rail arrangements to measure', () => {
  expect(RAIL_ARRANGEMENTS.length).toBeGreaterThan(0);
});

for (const arrangement of RAIL_ARRANGEMENTS)
  test(`${arrangement}: the tool rail's keyboard ring is whole and stands 3:1 against both its neighbours, in every family`, async () => {
    test.setTimeout(180_000);
    const samples = samplesOf(arrangement);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, CI_WINDOW);
      const failures: string[] = [];
      const families = new Set<string>();
      for (const [index, sample] of samples.entries()) {
        await chooseRailSet(win, arrangement, sample);
        families.add(sample.family);
        const rail = win.locator(RAIL);
        await expect(rail, `${arrangement}: its tools in their own rail`).toBeVisible();
        const stop = rail.locator('[tabindex="0"]');
        await expect(stop).toHaveCount(1);
        // By the keyboard, so the ring is the keyboard's: onto the stop with Tab from the control before it.
        await stop.focus();
        await win.keyboard.press('Shift+Tab');
        await win.keyboard.press('Tab');
        const chips = index === 0 ? await rail.locator('.placed-tool-trigger').count() : 1;
        expect(chips, `${arrangement}: chips in the rail`).toBeGreaterThan(0);
        for (let chip = 0; chip < chips; chip++) {
          if (chip > 0) await win.keyboard.press('ArrowDown');
          const at = await readRing(win);
          const where = `${arrangement}/${sample.name} (${sample.family})${at ? `, ${at.name}` : ''}`;
          expect(at, `${where}: a rail chip has the keyboard`).not.toBeNull();
          if (!at) continue;
          expect(
            await win.evaluate((selector) => document.activeElement?.closest(selector) !== null, RAIL),
            `${where}: in the rail`,
          ).toBe(true);
          expect(at.visible, `${where}: the keyboard's ring shows`).toBe(true);
          expect(at.width, `${where}: an at-least-2px ring`).toBeGreaterThanOrEqual(2);
          expect(at.unresolved, `${where}: every neighbour is a plain colour`).toEqual([]);
          if (at.cuts.length > 0) failures.push(`${where}: ring cut by ${at.cuts.join(', ')}`);
          expect(at.neighbours.length, `${where}: neighbours read`).toBeGreaterThanOrEqual(12);
          for (const n of at.neighbours) {
            const ring = at.ring.alpha === 1 ? at.ring.hex : over(at.ring.hex, at.ring.alpha, n.hex);
            const ratio = contrastRatio(ring, n.hex);
            const failure = `${where}: ring ${at.ring.hex} on ${n.at} ${n.hex} (${n.by}) ${ratio.toFixed(2)}:1`;
            if (ratio < 3 && !failures.includes(failure)) failures.push(failure);
          }
        }
      }
      expect(families.size, `${arrangement}: every family sampled`).toBe(
        new Set(samples.map((s) => s.family)).size,
      );
      expect(failures, `${arrangement}: rail rings under 3:1 or cut`).toEqual([]);
    } finally {
      await app.close();
    }
  });
