import { expect, test } from '@playwright/test';
import type { PageGlobals } from './helpers';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { inLayout, inLayoutTitle, withEachLayout } from './layouts';
import { columnsLaidOutFor, sizeOperatorWindow } from './window-size';

/*
 * The operator window's frame (alpha.28 UI, Direction A; ui29 R3): full-bleed columns with ONE line between them, as
 * in alpha.25. No gap, no rounded panel, no ground ring and no edge line of a column's own: the divider's line is the
 * one line (it keeps its 3:1 at rest, A11Y-01). The divider's grab area stays wide, laid over the columns' edges.
 */

for (const appearance of ['white', 'black'] as const) {
  test(`one line between the columns, nothing else (${appearance}, 1280x720)`, async () => {
    const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: appearance });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await win.setViewportSize({ width: 1280, height: 720 });
      const frame = await win.evaluate(() => {
        const box = (sel: string) => {
          const el = document.querySelector<HTMLElement>(sel);
          if (!el) throw new Error(`No ${sel}`);
          return el.getBoundingClientRect();
        };
        const cols = ['column-left', 'column-middle', 'column-right'].map((id) => {
          const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
          if (!el) throw new Error(`No ${id}`);
          const own = getComputedStyle(el);
          const ring = getComputedStyle(el, '::before');
          const inner = el.querySelector<HTMLElement>(':scope > [data-depth-column-content], :scope > main');
          return {
            id,
            edge: own.boxShadow,
            ring: ring.content === 'none' || ring.content === '' ? 'none' : ring.boxShadow,
            inset: inner ? getComputedStyle(inner).margin : '0px',
          };
        });
        const left = box('[data-testid="column-left"]');
        const middle = box('[data-testid="column-middle"]');
        const right = box('[data-testid="column-right"]');
        return {
          cols,
          leftToMiddle: Math.round(middle.left - left.right),
          middleToRight: Math.round(right.left - middle.right),
        };
      });
      for (const c of frame.cols)
        expect(c, c.id).toEqual({ id: c.id, edge: 'none', ring: 'none', inset: '0px' });
      // The divider's 1 px between neighbours; its grab area overlaps them.
      expect(frame.leftToMiddle).toBeLessThanOrEqual(1);
      expect(frame.middleToRight).toBeLessThanOrEqual(1);
      const sep = await win.getByRole('separator', { name: /live column/i }).boundingBox();
      expect(sep?.width ?? 0).toBeGreaterThanOrEqual(8);
    } finally {
      await app.close();
    }
  });
}

/*
 * Ek, the open Layout (alpha.28 UI P2; ART-DIRECTION.md §3, R3): the columns are cards on the ground inside today's
 * frame to the pixel. Every column and what it holds keep the boxes they have in the other Layouts; each zone paints
 * no fill of its own, the ground shows under the columns' row, and each column's card (its ::before, with no shadow, so
 * the test above still finds no ring) is round at the Layout's large radius: the playlists' and the middle's end 8 px
 * before their end, inside the 24 px they keep for the divider, the playlists' meeting the window's edge square; the
 * live column's fills its zone, round only on its start side. The dividers rest in the ground's colour.
 */
for (const appearance of ['white', 'black'] as const) {
  test(`Ek: cards on the ground in the same frame (${appearance}, 1280x720)`, async () => {
    const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: appearance });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await win.setViewportSize({ width: 1280, height: 720 });
      // The columns take the width from the window's resize event, which can come after the viewport has changed (the
      // live column is 1024's, then 1280's): read only once they are laid out for 1280.
      await columnsLaidOutFor(win, 1280);
      const read = () =>
        win.evaluate(() => {
          const ids = ['column-left', 'column-middle', 'column-right'];
          const el = (sel: string) => {
            const found = document.querySelector<HTMLElement>(sel);
            if (!found) throw new Error(`No ${sel}`);
            return found;
          };
          const rect = (e: Element) => {
            const r = e.getBoundingClientRect();
            return [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 100) / 100);
          };
          return {
            boxes: ids.flatMap((id) => {
              const col = el(`[data-testid="${id}"]`);
              const inner = col.querySelector(':scope > [data-depth-column-content], :scope > main');
              return [rect(col), inner ? rect(inner) : []];
            }),
            ground: getComputedStyle(el('[data-window-width]')).backgroundColor,
            cards: ids.map((id) => {
              const col = el(`[data-testid="${id}"]`);
              const own = getComputedStyle(col);
              const card = getComputedStyle(col, '::before');
              return {
                fill: own.backgroundColor,
                card: card.content === 'none' || card.content === '' ? 'none' : card.backgroundColor,
                end: card.right,
                corners: [
                  card.borderTopLeftRadius,
                  card.borderTopRightRadius,
                  card.borderBottomRightRadius,
                  card.borderBottomLeftRadius,
                ],
                shadow: card.boxShadow,
              };
            }),
            dividers: [...document.querySelectorAll('.splitter-column-target > span')].map(
              (s) => getComputedStyle(s).backgroundColor,
            ),
          };
        });
      const before = await read();
      // Chosen as the Appearance window chooses it (P0's Layout setting, said on <html> and drawn at once); read once it
      // is, and once any colour change has ended.
      expect(
        await win.evaluate(
          async () => (await (globalThis as PageGlobals).drashti.appearance.setLayout('ek')).ok,
        ),
      ).toBe(true);
      await expect(win.locator('html')).toHaveAttribute('data-layout', 'ek');
      await win.evaluate(async () => {
        const changes = document.getAnimations().filter((a) => a instanceof CSSTransition);
        await Promise.all(changes.map((a) => a.finished.catch(() => undefined)));
      });
      const ek = await read();
      // Today's frame to the pixel: no column and nothing in one moves or changes size.
      expect(ek.boxes).toEqual(before.boxes);
      expect(ek.ground).not.toBe('rgba(0, 0, 0, 0)');
      const [left, middle, right] = ek.cards;
      for (const c of ek.cards) {
        expect(c.fill).toBe('rgba(0, 0, 0, 0)');
        expect(c.card).not.toBe('none');
        expect(c.card).not.toBe('rgba(0, 0, 0, 0)');
        expect(c.shadow).toBe('none');
      }
      expect([left?.end, middle?.end, right?.end]).toEqual(['8px', '8px', '0px']);
      const round = (r: string) => r !== '0px';
      expect(left?.corners.map(round)).toEqual([false, true, true, false]);
      expect(middle?.corners.map(round)).toEqual([true, true, true, true]);
      expect(right?.corners.map(round)).toEqual([true, false, false, true]);
      expect(ek.dividers).toHaveLength(2);
      for (const d of ek.dividers) expect(d).toBe(ek.ground);
    } finally {
      await app.close();
    }
  });
}

/*
 * The columns' widths. alpha.29 (the arrangements, 6883eeb92; ui29 design-zones/BUILD-SPEC.md §2: "Columns are given at
 * 1024 px and 1280 px; between those, interpolate linearly", and A `console`, the arrangement Drashti opens in, is
 * 224 · 1fr · 300 at 1024 and 258 · 1fr · 340 at 1280; 6883eeb92's arrangement-grid.test.ts keeps the approved endpoints
 * outside that range, so wider windows keep 1280's): the playlists 224 and LIVE 300 at 1024, and 258 and 340 from 1280
 * px wide, in every Layout. alpha.28's, for the record (the lead's ruling, 10 Dec): the live column 380, and 420 from
 * 1400 px wide (P3b); the playlists 316 where the window allowed it, giving way first at 1024 (242).
 */
for (const [size, layout] of withEachLayout(
  [
    { width: 1024, height: 645, left: 224, right: 300 },
    { width: 1280, height: 720, left: 258, right: 340 },
    { width: 1399, height: 900, left: 258, right: 340 },
    { width: 1400, height: 900, left: 258, right: 340 },
    { width: 1512, height: 982, left: 258, right: 340 },
  ],
  (s) => s,
)) {
  test(`the live column keeps ${String(size.right)} and the playlists ${String(size.left)} at ${String(size.width)} × ${String(size.height)}${inLayoutTitle(layout)}`, async () => {
    inLayout(layout);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      const widths = () =>
        win.evaluate(() =>
          ['column-left', 'column-right'].map((id) =>
            Math.round(document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect().width ?? 0),
          ),
        );
      await expect.poll(widths).toEqual([size.left, size.right]);
    } finally {
      await app.close();
    }
  });
}
