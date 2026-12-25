import { expect, test, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_MESSAGE_LOOK } from '../../../../src/shared/messages-and-timers/message-look';
import { lowerThirdsOfEachKind } from '../../flash/flash-picks';
import type { PageGlobals } from '../../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../../helpers/helpers';
import { drawPicture, halves } from '../../helpers/shows/placeholder-slides';
import { decodePng } from '../../helpers/seeing/png-decode';
import { streamPage } from '../../helpers/shows/stream-helpers';

/*
 * Black-out, the Wallpaper and messages over a lower third (sc-orn12, A200; SC-ORN12-REPORT-2 checked them on the
 * hall only, for 3 lower thirds): a lower third of each kind and tier (flash-29-picks: the reviewed motions, the
 * alpha.29 templates and the saved ones), Bold, with a logo, on air, on the hall and on the stream in both its layouts.
 *
 * As src/shared/screens/program.ts designs it: in the Slides layout the stream follows the hall (black-out goes black, the
 * Wallpaper shows); in the Camera layout Black-out and the Wallpaper are for the hall (the stream keeps its camera and
 * its own lower third, the Lower Thirds panel's), and messages show in both.
 *
 * Covered means: at a 5 × 3 grid of points in each of the lower third's words and its logo, the topmost thing drawn
 * (document.elementFromPoint, with pointer events on for the probe so a layer that ignores the mouse is still seen) is
 * the cover; for a message, at each such point inside the message's own band or box. Black-out is also read in pixels:
 * the screen must be black. A lower third the screen does not draw under a cover is covered too, and said.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const LINES = ['Placeholder name', 'ભૂમિકા · Placeholder role', 'Placeholder detail'] as const;

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

interface CoverLook {
  /** The lower third is drawn on this screen. */
  drawn: boolean;
  /** Points probed in its words and logo (on the screen), and for a message, those inside its band or box. */
  points: number;
  /** Points where the cover is not on top: what is, over which word. */
  open: string[];
}

/** At each point in the lower third's words and logo, is `cover` the topmost thing drawn? (In the page.) */
function lookAtCover([cover, onlyInside]: [string, boolean]): CoverLook {
  const style = document.createElement('style');
  style.textContent = '* { pointer-events: auto !important; }';
  document.head.appendChild(style);
  try {
    const layer = document.querySelector('[data-testid="lower-third-layer"]');
    const covers = [...document.querySelectorAll(cover)];
    if (!layer) return { drawn: false, points: 0, open: [] };
    const ownText = (el: Element) =>
      [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
    const targets = [...layer.querySelectorAll('*')].filter(
      (el) => el instanceof HTMLImageElement || ownText(el),
    );
    const inside = (x: number, y: number) =>
      covers.some((c) => {
        const r = c.getBoundingClientRect();
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      });
    let points = 0;
    const open: string[] = [];
    for (const el of targets) {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9])
        for (const fy of [0.25, 0.5, 0.75]) {
          const x = r.left + fx * r.width;
          const y = r.top + fy * r.height;
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
          if (onlyInside && !inside(x, y)) continue;
          points++;
          const top = document.elementFromPoint(x, y);
          if (top && covers.some((c) => c.contains(top))) continue;
          const name = el instanceof HTMLImageElement ? 'the logo' : `“${el.textContent.trim()}”`;
          const what = top
            ? `${top.tagName.toLowerCase()}${top.getAttribute('data-testid') ? `[data-testid=${top.getAttribute('data-testid') ?? ''}]` : ''}`
            : 'nothing';
          if (open.length < 12)
            open.push(`${name} at (${String(Math.round(x))}, ${String(Math.round(y))}): ${what}`);
          else if (open.length === 12) open.push('…');
        }
    }
    return { drawn: true, points, open };
  } finally {
    style.remove();
  }
}

/** The page's picture, every pixel near black? (Its lightest channel, 0-255.) */
async function lightest(page: Page): Promise<number> {
  const { rgba } = decodePng(await page.screenshot());
  let max = 0;
  for (let i = 0; i < rgba.length; i += 4)
    max = Math.max(max, rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0);
  return max;
}

test('Black-out, the Wallpaper and messages cover a lower third of each kind and tier on the hall and on the stream in both layouts, as the stream is designed to draw them', async () => {
  const items = lowerThirdsOfEachKind();
  test.setTimeout(180_000 + items.length * 40_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  const open: string[] = [];
  const seen: string[] = [];
  /** Points of the lower thirds' words under a message, on each screen, over the run: not an empty check. */
  const overlaps: Record<string, number> = {};
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    await win.getByTestId('open-stream').click();
    const stream = await streamPage(app);
    await expect(stream.getByTestId('program-root')).toHaveAttribute('data-fonts', 'ready', {
      timeout: 30_000,
    });
    for (const p of [hall, stream]) await p.emulateMedia({ reducedMotion: 'no-preference' });
    const dir = mkdtempSync(join(tmpdir(), 'drashti-lt-covers-'));
    const [logo] = await importAndGetIds(win, [
      await drawPicture(win, join(dir, 'Placeholder logo.png'), halves('255, 153, 0', '16, 24, 40'), {
        width: 256,
        height: 256,
      }),
    ]);
    if (!logo) throw new Error('the placeholder logo was not added to the library');
    let n = 0;
    for (const layout of ['slides', 'camera'] as const) {
      await win.evaluate((l) => (globalThis as PageGlobals).drashti.stream.setLayout(l), layout);
      await expect(stream.getByTestId('program-root')).toHaveAttribute('data-layout', layout);
      // What the stream is designed to draw under each cover in this layout (program.ts).
      const streamCovered = layout === 'slides';
      const screens = [
        { name: 'hall', page: hall, covered: true },
        { name: `stream (${layout})`, page: stream, covered: streamCovered },
      ];
      for (const item of items) {
        const where = (s: string) => `${item.id}, ${s}`;
        await dispatch(win, {
          type: 'showLowerThird',
          lowerThird: { ...item.input(LINES, logo), id: `covers-${String(n++)}` },
        });
        for (const s of screens)
          await expect(s.page.getByTestId('lower-third-layer').first()).toHaveAttribute(
            'data-lt-phase',
            'still',
            {
              timeout: 15_000,
            },
          );
        await letTimePass(win, 300, 'on air, its loop under way');
        for (const [command, selector] of [
          ['setBlackout', '[data-layer="blackout"]'],
          ['setWallpaper', '[data-layer="wallpaper"]'],
        ] as const) {
          await dispatch(win, { type: command, on: true });
          for (const s of screens)
            if (s.covered) await expect(s.page.locator(selector).first()).toBeVisible({ timeout: 10_000 });
          await letTimePass(win, 900, 'the cover has come in');
          for (const s of screens) {
            const look = await s.page.evaluate(lookAtCover, [selector, false] as [string, boolean]);
            if (s.covered) {
              seen.push(
                `${where(s.name)} ${command}: ${look.drawn ? `${String(look.points)} points` : 'not drawn'}`,
              );
              if (look.drawn && look.points === 0) open.push(`${where(s.name)} ${command}: no point probed`);
              for (const o of look.open) open.push(`${where(s.name)} ${command}: not covered: ${o}`);
              if (command === 'setBlackout') {
                const max = await lightest(s.page);
                if (max > 8) open.push(`${where(s.name)} Black-out: a pixel of ${String(max)}, not black`);
              }
            } else {
              // The Camera layout keeps its camera and the stream's own lower third under the hall's covers.
              await expect(s.page.locator(selector), where(`${s.name} ${command}`)).toHaveCount(0);
              if (!look.drawn) open.push(`${where(s.name)} ${command}: the stream's lower third went away`);
            }
          }
          await dispatch(win, { type: command, on: false });
          for (const s of screens) await expect(s.page.locator(selector)).toHaveCount(0, { timeout: 10_000 });
        }
        // A message boxed and dragged onto the lower third's place: a message with the standard look keeps to its band
        // along the bottom, and the hall lifts the lower third clear of it (Scene.tsx), so only a placed one overlaps.
        const id = `covers-message-${String(n++)}`;
        await dispatch(win, {
          type: 'showMessage',
          message: {
            id,
            text: 'Placeholder message placed over the lower third, a long line of words across its band',
            look: { ...DEFAULT_MESSAGE_LOOK, behind: 'box', place: { x: 0.45, y: 0.86 } },
          },
        });
        const box = '[data-message-band], [data-message-box], [data-layer="messages"]';
        for (const s of screens) await expect(s.page.locator(box).first()).toBeVisible({ timeout: 10_000 });
        await letTimePass(win, 900, 'the message has come in');
        for (const s of screens) {
          const look = await s.page.evaluate(lookAtCover, [box, true] as [string, boolean]);
          seen.push(
            `${where(s.name)} message: ${look.drawn ? `${String(look.points)} points under it` : 'not drawn'}`,
          );
          overlaps[s.name] = (overlaps[s.name] ?? 0) + look.points;
          for (const o of look.open) open.push(`${where(s.name)} message: not covered: ${o}`);
        }
        await dispatch(win, { type: 'hideMessage', messageId: id });
        await dispatch(win, { type: 'hideLowerThird' });
        for (const s of screens)
          await expect(s.page.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: 10_000 });
      }
    }
  } finally {
    console.log(`ui29-lt-covers: ${seen.join('\n')}`);
    await app.close();
  }
  expect(open, 'a lower third not covered where it should be').toEqual([]);
  // The hall and the Slides layout's stream draw a placed message where it is put: over some of the lower thirds.
  for (const name of ['hall', 'stream (slides)'])
    expect(overlaps[name] ?? 0, `${name}: words probed under a message`).toBeGreaterThan(0);
});
