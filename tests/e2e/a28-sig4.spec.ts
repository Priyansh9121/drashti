import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { Appearance } from '../../src/shared/appearance/appearances';
import { BLACK, WHITE } from '../../src/shared/appearance/appearances';
import { brandGold } from '../../src/shared/appearance/brand';
import { nextFlame } from '../../src/shared/appearance/flame';
import {
  chooseMenuItem,
  launchApp,
  operatorPage,
  operatorReady,
  OWN_APPEARANCE,
  type PageGlobals,
} from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * Signature 3's drawn details in the window (alpha.28, P12; the owner's "viewfinder corners on LIVE", "a NEXT colour
 * for next", the brand's gold; ui/signature.ts, brand.ts, flame.ts), in White and Black, at the owner's MacBook size,
 * 1280 × 720, and both sizes under 700 px tall, where the LIVE block is the compact one:
 *
 * - LIVE's four corners lie just outside its frame, never over the picture, seen (nothing over them, nothing clipping
 *   them), hidden from screen readers, in the frame's quiet edge while nothing is up and its red once something is;
 * - LIVE's frame line drawn above the picture by the corners' box, on the frame's box in its radius, the frame's own
 *   border under the picture painting nothing (GA28b, warm-up.spec :491), the corners in its colour;
 * - Next's flame along its foot, in its colour inside Next or under it, only while there is a next slide;
 * - Up next's dot, 6 px, in next's colour;
 * - the brand's gold on the status bar's top edge.
 *
 * LIVE's height and Next's width against Back's stay a28-ui-live-nextback.spec.ts's and a28-ui-live-size.spec.ts's:
 * none of these takes room. Placeholder content only.
 */

const SIZES = [
  { width: 1512, height: 982 },
  { width: 1280, height: 720 },
  { width: 1024, height: 645 },
  { width: 1008, height: 681 },
] as const;

const CLEAR = 'rgba(0, 0, 0, 0)';

/** A colour as Chromium's computed style says it: rgb(), or rgba() with its alpha to the hundredth. */
const said = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => String(parseInt(hex.slice(at, at + 2), 16)));
  if (hex.length === 7) return `rgb(${r ?? ''}, ${g ?? ''}, ${b ?? ''})`;
  const alpha = Math.round((parseInt(hex.slice(7, 9), 16) / 255) * 100) / 100;
  return `rgba(${r ?? ''}, ${g ?? ''}, ${b ?? ''}, ${String(alpha)})`;
};

/** Chromium's rgba() alpha to the hundredth, as said() writes it. */
const hundredths = (colour: string) =>
  colour.replace(
    /rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/u,
    (_m, r: string, g: string, b: string, a: string) => {
      return `rgba(${r}, ${g}, ${b}, ${String(Math.round(Number(a) * 100) / 100)})`;
    },
  );

const goLive = (win: Page, slideIndex: number | 'last') =>
  win.evaluate(async (at) => {
    const d = (globalThis as PageGlobals).drashti;
    const [p] = await d.library.listPresentations();
    const slideIndex = at === 'last' ? (p?.slideCount ?? 1) - 1 : at;
    await d.engine.dispatch({ type: 'goLive', presentationId: p?.id ?? '', slideIndex });
  }, slideIndex);

/** LIVE's frame and its corners, as drawn: each corner's two strokes outside the frame's box and seen there. */
const corners = (win: Page) =>
  win.evaluate(() => {
    const column = document.querySelector('[data-testid="live-column"]');
    const frame = column?.querySelector('[data-testid="live-preview"]');
    const box = column?.querySelector('[data-testid="live-corners"]');
    if (!frame || !box) return null;
    const f = frame.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const fs = getComputedStyle(frame);
    // The line is the box's ::before, on its whole box (a border on the box would move the corners in).
    const bs = getComputedStyle(box, '::before');
    // The frame's edge colour: its line's, drawn above the picture since GA28b (the frame's own border paints nothing).
    const frameEdge = bs.borderTopColor;
    return {
      hidden: box.getAttribute('aria-hidden'),
      lit: box.getAttribute('data-lit'),
      // The frame's line, drawn above the picture by the corners' box (GA28b, warm-up.spec :491): on the frame's own
      // box, 2 px and its radius, in one colour all round, while the frame's own border under the picture paints
      // nothing. Drawn under the picture, the picture's rounded clip covered its inner curve's antialiased pixels one way
      // in one frame and another in the next.
      line: {
        onFrame:
          [b.left - f.left, b.top - f.top, b.right - f.right, b.bottom - f.bottom].every(
            (d) => Math.abs(d) < 0.01,
          ) &&
          bs.content !== 'none' &&
          bs.position === 'absolute' &&
          [bs.top, bs.right, bs.bottom, bs.left].every((at) => at === '0px'),
        width: [bs.borderTopWidth, bs.borderRightWidth, bs.borderBottomWidth, bs.borderLeftWidth],
        style: bs.borderTopStyle,
        radius: bs.borderTopLeftRadius === fs.borderTopLeftRadius,
        colours: new Set([bs.borderTopColor, bs.borderRightColor, bs.borderBottomColor, bs.borderLeftColor])
          .size,
        colour: bs.borderTopColor,
        under: [fs.borderTopWidth, fs.borderTopColor],
      },
      list: [...box.querySelectorAll<HTMLElement>('[data-corner]')].map((el) => {
        const c = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const corner = el.dataset['corner'] ?? '';
        const [v, h] = corner.split('-');
        const across = parseFloat(v === 'top' ? style.borderTopWidth : style.borderBottomWidth);
        const down = parseFloat(h === 'left' ? style.borderLeftWidth : style.borderRightWidth);
        // Each stroke's middle: seen there if the corner is what the window shows at that point.
        const acrossY = v === 'top' ? c.top + across / 2 : c.bottom - across / 2;
        const downX = h === 'left' ? c.left + down / 2 : c.right - down / 2;
        // A corner takes no pointer (pointer-events: none), so hit testing passes through it: this one takes it for
        // the probe only, then gives it back.
        const seenAt = (x: number, y: number) => {
          el.style.pointerEvents = 'auto';
          const top = document.elementFromPoint(x, y);
          el.style.pointerEvents = '';
          return top === el;
        };
        return {
          corner,
          size: [Math.round(c.width), Math.round(c.height)],
          strokes: [across, down],
          // The horizontal stroke above (or below) the frame's box, the vertical one beside it: never over the picture.
          outside:
            (v === 'top' ? c.top + across <= f.top + 0.01 : c.bottom - across >= f.bottom - 0.01) &&
            (h === 'left' ? c.left + down <= f.left + 0.01 : c.right - down >= f.right - 0.01),
          seen: seenAt(c.left + c.width / 2, acrossY) && seenAt(downX, c.top + c.height / 2),
          colour: v === 'top' ? style.borderTopColor : style.borderBottomColor,
          asFrame: (v === 'top' ? style.borderTopColor : style.borderBottomColor) === frameEdge,
        };
      }),
    };
  });

/** Next's flame and Up next's dot, as drawn, against Next's own box. */
const nextMarks = (win: Page) =>
  win.evaluate(() => {
    const column = document.querySelector('[data-testid="live-column"]');
    const next = column?.querySelector('[data-testid="show-next"]');
    if (!next) return null;
    const n = next.getBoundingClientRect();
    const flame = (where: string) => {
      const el = next.querySelector(`[data-next-flame="${where}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        colour: getComputedStyle(el).backgroundColor,
        height: Math.round(r.height * 10) / 10,
        hidden: el.getAttribute('aria-hidden'),
        // Inside: within Next's box, along its foot. Under: in the 6 px between Next and Up next's words.
        inside: r.left >= n.left && r.right <= n.right && r.top >= n.top && r.bottom <= n.bottom,
        under: r.top >= n.bottom - 0.01 && r.bottom <= n.bottom + 6.01,
      };
    };
    const dot = column?.querySelector('[data-testid="up-next-dot"]');
    const d = dot?.getBoundingClientRect();
    return {
      inside: flame('inside'),
      under: flame('under'),
      dot:
        dot && d
          ? {
              colour: getComputedStyle(dot).backgroundColor,
              size: [Math.round(d.width * 10) / 10, Math.round(d.height * 10) / 10],
              // In the words' line, which screen readers skip (its words are said by Next's own name).
              hidden: dot.closest('[aria-hidden="true"]') !== null,
            }
          : null,
    };
  });

const statusEdge = (win: Page) =>
  win.locator('footer[aria-label="Status"]').evaluate((el) => {
    const style = getComputedStyle(el);
    return { width: style.borderTopWidth, colour: style.borderTopColor };
  });

async function checkLook(app: ElectronApplication, win: Page, a: Appearance) {
  const flame = nextFlame(a);
  const gold = brandGold(a);
  for (const size of SIZES) {
    const where = `${a.name}, ${String(size.width)} × ${String(size.height)}`;
    await sizeOperatorWindow(app, win, size);
    // Nothing up yet: the corners in the frame's quiet edge.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
    await expect
      .poll(async () => (await corners(win))?.lit, { message: `${where}: nothing up` })
      .toBe('false');
    for (const lit of [false, true]) {
      if (lit) {
        await goLive(win, 0);
        await expect
          .poll(async () => (await corners(win))?.lit, { message: `${where}: a slide up` })
          .toBe('true');
      }
      const drawn = await corners(win);
      expect(drawn?.hidden, `${where}: hidden from screen readers`).toBe('true');
      expect(
        drawn?.list.map((c) => c.corner),
        `${where}: four`,
      ).toEqual(['top-left', 'top-right', 'bottom-right', 'bottom-left']);
      const line = drawn?.line;
      const state = `${where}, ${lit ? 'lit' : 'quiet'}`;
      expect(line?.onFrame, `${state}: the frame's line on the frame's box`).toBe(true);
      expect(line?.width, `${state}: the frame's line, 2 px all round`).toEqual(['2px', '2px', '2px', '2px']);
      expect(line?.style, `${state}: the frame's line, solid`).toBe('solid');
      expect(line?.radius, `${state}: the frame's line, in the frame's radius`).toBe(true);
      expect(line?.colours, `${state}: the frame's line, one colour all round`).toBe(1);
      expect(line?.colour, `${state}: the frame's line, drawn`).not.toBe(CLEAR);
      expect(line?.under, `${state}: the frame's own border, under the picture, paints nothing`).toEqual([
        '2px',
        CLEAR,
      ]);
      for (const c of drawn?.list ?? []) {
        const what = `${where}, ${lit ? 'lit' : 'quiet'}: the ${c.corner} corner`;
        expect(c.colour, `${what}: the frame line's colour`).toBe(line?.colour);
        expect(c.size, `${what}: 14 px each way`).toEqual([14, 14]);
        expect(c.strokes, `${what}: 2 px strokes`).toEqual([2, 2]);
        expect(c.outside, `${what}: outside the frame, never over the picture`).toBe(true);
        expect(c.seen, `${what}: seen, nothing over it and nothing clipping it`).toBe(true);
        expect(c.asFrame, `${what}: the frame's edge colour (${c.colour})`).toBe(true);
        expect(c.colour, `${what}: drawn`).not.toBe(CLEAR);
      }
    }
    // A slide up with one after it: Next's flame and Up next's dot.
    const marks = await nextMarks(win);
    expect(marks?.inside?.hidden, `${where}: the flame hidden from screen readers`).toBe('true');
    expect(marks?.inside?.height, `${where}: a 3 px flame`).toBe(3);
    expect(marks?.under?.height, `${where}: a 3 px flame`).toBe(3);
    expect(marks?.inside?.inside, `${where}: the flame inside Next`).toBe(true);
    expect(marks?.under?.under, `${where}: the flame under Next, before Up next`).toBe(true);
    expect(marks?.inside?.colour, `${where}: the flame inside Next`).toBe(
      flame === null ? CLEAR : said(flame),
    );
    expect(marks?.under?.colour, `${where}: the flame under Next`).toBe(
      flame === null ? said(a.colours.next) : CLEAR,
    );
    expect(marks?.dot, `${where}: Up next's dot`).toEqual({
      colour: said(a.colours.next),
      size: [6, 6],
      hidden: true,
    });
    // The last slide up: nothing next, no flame.
    await goLive(win, 'last');
    await expect
      .poll(async () => (await nextMarks(win))?.inside ?? null, {
        message: `${where}: nothing next, no flame`,
      })
      .toBeNull();
    expect((await nextMarks(win))?.under, `${where}: nothing next, no flame`).toBeNull();
    // The status bar's top edge: a gold hairline (or the look's own line where no gold holds).
    const edge = await statusEdge(win);
    expect(edge.width, `${where}: the status bar's top edge`).toBe('1px');
    expect(hundredths(edge.colour), `${where}: the status bar's top edge in gold`).toBe(said(gold.line));
  }
}

for (const a of [WHITE, BLACK]) {
  test(`${a.name}: LIVE's viewfinder corners outside its frame, Next's flame, Up next's dot and the gold hairline at four sizes`, async () => {
    test.setTimeout(120_000);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await chooseMenuItem(app, `appearance-${a.id}`);
      await expect(win.locator('html')).toHaveAttribute('data-appearance', a.id);
      // The brand's gold and Next's flame as brand.ts and flame.ts give them.
      const vars = await win.evaluate(() => {
        const style = getComputedStyle(document.documentElement);
        return ['--brand-gold', '--next-flame'].map((name) => style.getPropertyValue(name).trim());
      });
      expect(vars).toEqual([brandGold(a).tick, nextFlame(a) ?? 'transparent']);
      await checkLook(app, win, a);
    } finally {
      await app.close();
    }
  });
}

test('Depth (Follow the computer): the corners outside the frame and seen, where the frame reaches into the inset', async () => {
  test.setTimeout(60_000);
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
    for (const size of [SIZES[0], SIZES[2]]) {
      const where = `Depth, ${String(size.width)} × ${String(size.height)}`;
      await sizeOperatorWindow(app, win, size);
      await goLive(win, 0);
      await expect
        .poll(async () => (await corners(win))?.lit, { message: `${where}: a slide up` })
        .toBe('true');
      for (const c of (await corners(win))?.list ?? []) {
        expect(c.outside, `${where}: the ${c.corner} corner outside the frame`).toBe(true);
        expect(c.seen, `${where}: the ${c.corner} corner seen`).toBe(true);
        expect(c.asFrame, `${where}: the ${c.corner} corner in the frame's red`).toBe(true);
      }
    }
  } finally {
    await app.close();
  }
});
