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

const TOOLBAR =
  '[data-arrangement-slot="rail"] [data-tool-placement="rail"] [role="toolbar"][aria-label="Tools"]';
const TOPBAR_ARRANGEMENTS = ACTIVE_ARRANGEMENTS;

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
    // alpha.31's key has a face of its own (buttons.css, --k3-face): the enamel straight down, a glow at its foot and
    // a curve of light over it. Its colour at a point is what the ring lies on there, every layer worked out as the page
    // draws it; any other picture is still one this test cannot read.
    const faceAt = (s: CSSStyleDeclaration, x: number, y: number): { hex: string; alpha: number } | null => {
      const r = el.getBoundingClientRect();
      const room =
        s.backgroundOrigin === 'border-box'
          ? { x: r.left, y: r.top, w: r.width, h: r.height }
          : { x: r.left + el.clientLeft, y: r.top + el.clientTop, w: el.clientWidth, h: el.clientHeight };
      const [atX, atY] = [(x - room.x) / room.w, (y - room.y) / room.h];
      const layers = s.backgroundImage.split(/, (?=(?:linear|radial)-gradient\()/u).map((layer) => {
        const [, kind, shape = '', list = ''] =
          /^(linear|radial)-gradient\((?:(180deg|[\d.]+% [\d.]+% at [\d.]+% -?[\d.]+%), )?((?:[a-z]+\([^()]*\)(?: [\d.]+(?:%|px))?(?:, )?)+)\)$/u.exec(
            layer,
          ) ?? [];
        if (!kind || (kind === 'radial') !== shape.includes(' at ')) return null;
        const stops = [...list.matchAll(/([a-z]+\([^()]*\))(?: ([\d.]+)(%|px))?/gu)].map(
          ([, colour = '', share, unit], i, all) => {
            if (unit === 'px' && Number(share) !== 0) return null;
            return { ...read(colour), share: share ? Number(share) / 100 : i / (all.length - 1) };
          },
        );
        if (stops.length < 2 || !stops.every((stop) => stop !== null)) return null;
        const [rx = 0, ry = 0, cx = 0, cy = 0] = [...shape.matchAll(/(-?[\d.]+)%/gu)].map(
          (m) => Number(m[1]) / 100,
        );
        const way = kind === 'linear' ? atY : Math.hypot((atX - cx) / rx, (atY - cy) / ry);
        const next = stops.findIndex((stop) => stop.share >= way);
        const to = stops.at(next);
        if (!to) return null;
        const from = next > 0 ? stops[next - 1] : to;
        if (!from || from === to || to.share === from.share) return to;
        // Between two stops the page mixes the colours by how solid each is.
        const share = (Math.max(way, from.share) - from.share) / (to.share - from.share);
        const alpha = from.alpha + (to.alpha - from.alpha) * share;
        const weight = alpha === 0 ? 0 : (to.alpha * share) / alpha;
        return { hex: mix({ hex: to.hex, alpha: weight }, from.hex), alpha };
      });
      const enamel = layers.pop();
      if (enamel?.alpha !== 1 || !layers.every((layer) => layer !== null)) return null;
      return {
        hex: layers.reverse().reduce((under, layer) => mix(layer, under), enamel.hex),
        alpha: 1,
      };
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
      const paintAt = (
        x: number,
        y: number,
        at: string,
      ): { hex: string; by: string; lit?: string } | null => {
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
        const layers: { hex: string; alpha: number }[] = [];
        let by = '';
        let lit: string | undefined;
        const stack: Element[] = document.elementsFromPoint(x, y).filter((b) => b === el || !el.contains(b));
        if (x >= box.left && x < box.right && y >= box.top && y < box.bottom)
          for (let up: Element | null = el; up; up = up.parentElement)
            if (!stack.includes(up)) stack.push(up);
        let opaque = false;
        for (const b of stack) {
          const s = getComputedStyle(b);
          const face = b === el ? faceAt(s, x, y) : null;
          // The still silk of a colour of glass, and the panes over it: read twice, on its ground and on its brightest light.
          const silk =
            document.documentElement.dataset['material'] === 'glass' && b.matches('[data-light-ground31]');
          if (silk) lit = getComputedStyle(document.documentElement).getPropertyValue('--console-w1').trim();
          else if (!face && s.backgroundImage !== 'none') unresolved.push(`${at}: ${named(b)} has an image`);
          const paint = face ?? read(s.backgroundColor);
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
    surface: (sample.tokens['--color-header'] ?? '').toLowerCase(),
    line: (sample.tokens['--color-header-field'] ?? '').toLowerCase(),
  };
  await expect
    .poll(
      () =>
        win.evaluate(() => {
          const css = getComputedStyle(document.documentElement);
          return {
            surface: css.getPropertyValue('--color-header').trim().toLowerCase(),
            line: css.getPropertyValue('--color-header-field').trim().toLowerCase(),
          };
        }),
      { message: `${arrangement}/${sample.name}: its top zone applied` },
    )
    .toEqual(want);
  await win.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
}

test('there are approved Console tool placements to measure', () => {
  expect(TOPBAR_ARRANGEMENTS.length).toBeGreaterThan(0);
});

for (const arrangement of TOPBAR_ARRANGEMENTS)
  test(`${arrangement}: the approved rail tool chips' keyboard ring (retained topbar regression) is whole and stands 3:1 against both its neighbours, its line too, in every family`, async () => {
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
          if (chip > 0) await win.keyboard.press('ArrowDown');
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
