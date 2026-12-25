import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { settled } from '../helpers/a11y';
import { flowScanPage, flowTablePage } from '../../../src/main/documents/testing/sabha-flow-pdfs';
import { sizeWindow, smallestContent } from '../helpers/seeing/fit-sweep';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { chooseInPanel, openPanel } from './sabha-flow';
import { ENGLISH, type FlowFixture, writeFlows } from './sabha-flow-fixtures';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/** A cell of `count` short lines, each the PDF's own line in its column: "words 1", "words 2"… */
const lines = (count: number, words: string) =>
  Array.from({ length: count }, (_, i) => `${words} ${String(i + 1)}`).join('\n');

// QA25-FLOWSCROLL-1: a short first item and a later, longer one expose unused reserved room above the tabs.
// Both pages are generated placeholders. The second page also exercises scrolling after the PDF has loaded.
// The later item is long enough that, as Next up, it is more than the space holds at every size (about 50 lines in the
// 300 px column, where 19 fill the space at 1410 × 900): its own space has the whole column since alpha.27
// flowspace27, so the scrolling below comes from its words, not from less room (the lead's 09:13).
const FLOW: FlowFixture = {
  ...ENGLISH,
  fileName: 'Flowcheck scrolling order.pdf',
  pages: [
    flowTablePage({
      headers: ['No.', 'Program', 'Details', 'Duration', 'Presenter'],
      widths: [44, 140, 190, 70, 106],
      rows: [
        ['1', 'Opening', 'Placeholder words', '5 min', 'Presenter A'],
        [
          '2',
          `Video: placeholder\n${lines(24, 'clip words line')}`,
          lines(24, 'Placeholder details line'),
          '25 minutes',
          lines(24, 'Presenter line'),
        ],
        ['3', 'Closing', 'Placeholder words', '5 min', 'Presenter B'],
      ],
      borders: 'lines',
    }),
    flowScanPage(),
  ],
};

const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
  { width: 1410, height: 900 },
] as const;

/** All surrounding layout stays put while the flow's contents scroll, change view, zoom or mark Now. */
const outside = (win: Page) =>
  win.evaluate(() =>
    [
      ...document.querySelectorAll(
        '[data-testid="column-left"], [data-testid="column-middle"], [data-testid="column-right"], [data-testid="sabha-flow"], [data-testid="wallpapers"], [role="separator"]',
      ),
    ].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        name: el.getAttribute('data-testid') ?? el.getAttribute('aria-label'),
        box: [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10),
      };
    }),
  );

const geometry = (panel: Locator) =>
  panel.evaluate((root) => {
    const find = (selector: string) => {
      const el = root.querySelector<HTMLElement>(selector);
      if (!el) throw new Error(`Missing flow element: ${selector}`);
      return el;
    };
    const tabs = find('[role="tablist"]');
    const toolbar = find('[data-testid="flow-zoom"]').parentElement;
    if (!toolbar) throw new Error('Missing zoom row');
    const next = find('[data-testid="flow-next"]').getBoundingClientRect();
    const tabBox = tabs.getBoundingClientRect();
    const zoomBox = toolbar.getBoundingClientRect();
    const pages = find('[data-testid="flow-pages"]').getBoundingClientRect();
    const body = find('[data-testid="sabha-flow-body"]');
    return {
      gap: tabBox.top - next.bottom,
      tabsTop: tabBox.top,
      tabsBottom: tabBox.bottom,
      zoomTop: zoomBox.top,
      zoomBottom: zoomBox.bottom,
      pagesTop: pages.top,
      pagesHeight: pages.height,
      scroll: body.scrollTop,
      overflow: body.scrollHeight - body.clientHeight,
    };
  });

/** Bring both rows into view together; centring just the zoom row can leave reachable tabs above the viewport. */
const showControls = (panel: Locator) =>
  panel.evaluate((root) => {
    const body = root.querySelector<HTMLElement>('[data-testid="sabha-flow-body"]');
    const tabs = root.querySelector('[role="tablist"]');
    if (!body || !tabs) throw new Error('Missing flow controls or scroller');
    body.scrollTop += tabs.getBoundingClientRect().top - body.getBoundingClientRect().top - body.clientTop;
  });

/** Full boxes and real hits near each edge’s middle (inside rounded buttons), plus the centre. */
const controlProblems = (panel: Locator) =>
  panel.evaluate((root) => {
    const out: string[] = [];
    const body = root.querySelector('[data-testid="sabha-flow-body"]');
    if (!body) throw new Error('Missing flow scroller');
    const panelBox = root.getBoundingClientRect();
    const bodyBox = body.getBoundingClientRect();
    const controls = root.querySelectorAll('[role="tab"], [data-testid^="flow-zoom"]');
    if (controls.length !== 6) out.push(`Expected six tab/zoom controls, got ${String(controls.length)}`);
    for (const el of controls) {
      const r = el.getBoundingClientRect();
      const name = el.getAttribute('data-testid') ?? el.textContent;
      for (const edge of [panelBox, bodyBox]) {
        if (
          r.top < edge.top - 0.5 ||
          r.bottom > edge.bottom + 0.5 ||
          r.left < edge.left - 0.5 ||
          r.right > edge.right + 0.5
        )
          out.push(`${name} is cut by the panel or scroller`);
      }
      for (const [x, y] of [
        [r.left + 4, r.top + r.height / 2],
        [r.right - 4, r.top + r.height / 2],
        [r.left + r.width / 2, r.top + 4],
        [r.left + r.width / 2, r.bottom - 4],
        [r.left + r.width / 2, r.top + r.height / 2],
      ]) {
        const hit = document.elementFromPoint(x ?? 0, y ?? 0);
        if (!hit || !el.contains(hit)) out.push(`${name} is covered at ${String(x)},${String(y)}`);
      }
    }
    return out;
  });

for (const mode of ['pro', 'simple'] as const) {
  for (const size of SIZES) {
    test(`Sabha flow scrolls as a panel, with no gap or covered tabs/zoom, ${mode} ${String(size.width)}x${String(size.height)}`, async () => {
      const files = await writeFlows({ flow: FLOW });
      const { app } = await launchApp();
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await sizeOperatorWindow(app, win, size);
        let panel = await openPanel(win);
        await chooseInPanel(app, panel, files.flow, FLOW.fileName);
        await expect(panel.getByTestId('flow-row')).toHaveCount(3);
        if (mode === 'simple') {
          expect(
            await win.evaluate(() =>
              (globalThis as PageGlobals).drashti.app.setSimpleFeature('sabha-flow', true),
            ),
          ).toEqual({ ok: true, chosen: ['picture-in-picture', 'sabha-flow'] });
          await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
          await expect(win.getByTestId('simple-mode')).toHaveCount(1);
          panel = await openPanel(win);
        }
        await expect(panel.locator('[data-measured="true"]')).toHaveCount(1);
        // Its place once it has come in from the side (DESIGN.md's Movement), not on the way.
        await settled(win);
        const beforeView = await outside(win);
        const pageTab = panel.getByRole('tab', { name: 'PDF page', exact: true });
        await pageTab.click();
        await expect(panel.getByTestId('flow-page')).toHaveCount(2);
        await expect
          .poll(() =>
            panel
              .getByTestId('flow-page')
              .first()
              .evaluate((el) => el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0),
          )
          .toBe(true);
        const input = panel.getByTestId('flow-zoom');
        await showControls(panel);
        const initial = await geometry(panel);
        expect.soft(initial.gap, 'No unused reserve between Next up and the tabs').toBeLessThanOrEqual(16);
        expect(initial.tabsBottom, 'Tabs end before the zoom row').toBeLessThanOrEqual(initial.zoomTop + 0.5);
        expect(initial.zoomBottom, 'The PDF viewport starts below the entire zoom row').toBeLessThanOrEqual(
          initial.pagesTop + 0.5,
        );
        expect(initial.pagesHeight).toBeGreaterThan(0);
        expect
          .soft(await outside(win), 'Changing flow view leaves the surrounding layout still')
          .toEqual(beforeView);
        await expect.poll(() => controlProblems(panel)).toEqual([]);

        await input.fill('400');
        await input.press('Enter');
        await expect(input).toHaveValue('400%');
        await showControls(panel);
        await expect.poll(() => controlProblems(panel)).toEqual([]);
        expect.soft(await outside(win), 'Zoom leaves the surrounding layout still').toEqual(beforeView);

        // Now marked: the longer item is Next up, in full.
        const body = panel.getByTestId('sabha-flow-body');
        await body.evaluate((el) => {
          el.scrollTop = 0;
        });
        await panel.getByTestId('flow-next-button').click();
        await expect
          .poll(() =>
            win.evaluate(async () => (await (globalThis as PageGlobals).drashti.flow.get()).state?.now),
          )
          .toBe(0);
        expect
          .soft((await geometry(panel)).gap, 'The longer next item leaves no unused gap either')
          .toBeLessThanOrEqual(16);
        expect(await outside(win), 'Marking Now leaves the surrounding layout still').toEqual(beforeView);
        await showControls(panel);
        await expect.poll(() => controlProblems(panel)).toEqual([]);

        // More than the space holds (its longer Next up, at every size and on every system: the space has the whole
        // column since alpha.27 flowspace27, so no splitter gives it less room): its file, tabs and zoom row must
        // scroll together.
        await body.evaluate((el) => {
          el.scrollTop = 0;
        });
        const top = await geometry(panel);
        expect(top.overflow).toBeGreaterThan(0);
        await body.evaluate((el) => {
          el.scrollTop = el.scrollHeight;
        });
        const bottom = await geometry(panel);
        expect(bottom.scroll).toBeGreaterThan(0);
        expect(bottom.tabsTop - top.tabsTop).toBeCloseTo(-bottom.scroll, 0);
        expect(bottom.zoomTop - top.zoomTop).toBeCloseTo(-bottom.scroll, 0);

        // Real keyboard focus brings the tab and then every enabled zoom control back into view.
        await pageTab.focus();
        await expect(pageTab).toBeFocused();
        await win.keyboard.press('Tab');
        await expect(panel.getByTestId('flow-zoom-out')).toBeFocused();
        await win.keyboard.press('Tab');
        await expect(input).toBeFocused();
        await showControls(panel);
        await expect.poll(() => controlProblems(panel)).toEqual([]);
        expect(await outside(win), 'Scrolling and focus leave the surrounding layout still').toEqual(
          beforeView,
        );

        // At the window's least too (fit-sweep's smallestContent; sabha-flow-now-next.spec.ts:440 sweeps Now and Next up
        // there, in the read list): the file, tabs and zoom row still scroll together, and none is cut or covered.
        await sizeWindow(app, win, 'index.html', await smallestContent(app, 'index.html'));
        await body.evaluate((el) => {
          el.scrollTop = 0;
        });
        const leastTop = await geometry(panel);
        expect(leastTop.overflow).toBeGreaterThan(0);
        await body.evaluate((el) => {
          el.scrollTop = el.scrollHeight;
        });
        const leastBottom = await geometry(panel);
        expect(leastBottom.scroll).toBeGreaterThan(0);
        expect(leastBottom.tabsTop - leastTop.tabsTop).toBeCloseTo(-leastBottom.scroll, 0);
        expect(leastBottom.zoomTop - leastTop.zoomTop).toBeCloseTo(-leastBottom.scroll, 0);
        await showControls(panel);
        await expect.poll(() => controlProblems(panel)).toEqual([]);
      } finally {
        await app.close();
      }
    });
  }
}
