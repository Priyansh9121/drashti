import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { settled } from './a11y';
import {
  chooseMenuItem,
  closeLibrary,
  launchApp,
  openAllSections,
  openLibrary,
  operatorPage,
  operatorReady,
  OWN_APPEARANCE,
  type PageGlobals,
} from './helpers';
import { sizeOperatorWindow } from './window-size';

// Item 34: real overflowing lists and customized scrollbar tracks, rather than an empty window's spacing proof.
const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
  { width: 1410, height: 900 },
] as const;
const LABELS = ['Resize the playlists', 'Resize the live column'] as const;
const LISTS = ['playlist-tree', 'slide-list'] as const;
const PRESENTATION = 'Placeholder splitter slides';
const CONTROLS =
  'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="slider"], [role="switch"], [role="checkbox"], [role="radio"], [role="tab"], [role="combobox"], [role="spinbutton"], [data-show-control], [data-testid="next-up"]';

async function laidOut(win: Page) {
  await win.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  await settled(win);
}

async function overflowing(win: Page) {
  if (process.platform !== 'win32') {
    // Mac normally overlays its scrollbar. Give these two fixture lists an explicit author-customized 11 px
    // scrollbar so local red/green runs exercise tracks and thumbs too; Windows retains the actual product style.
    await win.addStyleTag({
      content: `
      :is([data-testid="playlist-tree"], [data-testid="slide-list"]) { scrollbar-width: auto; scrollbar-color: auto; }
      :is([data-testid="playlist-tree"], [data-testid="slide-list"])::-webkit-scrollbar { width: 11px; }
      :is([data-testid="playlist-tree"], [data-testid="slide-list"])::-webkit-scrollbar-track { background: var(--color-panel); }
      :is([data-testid="playlist-tree"], [data-testid="slide-list"])::-webkit-scrollbar-thumb { background: var(--color-field); }
    `,
    });
  }
  await win.evaluate(async (name) => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.library.newFromWords(
      name,
      Array.from({ length: 48 }, (_, i) => `Placeholder slide ${String(i + 1)}`).join('\n\n'),
    );
    if (!made.ok) throw new Error(made.message);
    for (let i = 0; i < 40; i++) {
      const list = await d.playlists.create(
        `Placeholder target ${String(i + 1).padStart(2, '0')}`,
        null,
        false,
      );
      if (!list.ok) throw new Error(list.message);
    }
  }, PRESENTATION);
  await openLibrary(win);
  await win.getByTestId('presentation-row').filter({ hasText: PRESENTATION }).click();
  await closeLibrary(win);
  await expect(win.getByTestId('slide-grid')).toBeVisible();
  await expect(win.getByTestId('slide-list').getByTestId('slide-thumb')).toHaveCount(48);
  await openAllSections(win);
}

async function look(app: ElectronApplication, win: Page, id: string, source: 'light' | 'dark' | null) {
  const simple = win.getByTestId('simple-mode');
  if (await simple.isVisible()) {
    await chooseMenuItem(app, 'switch-mode');
    await expect(simple).toBeHidden();
  }
  if (source) await app.evaluate(({ nativeTheme }, value) => (nativeTheme.themeSource = value), source);
  await chooseMenuItem(app, `appearance-${id}`);
  await expect(win.locator('html')).toHaveAttribute(
    'data-appearance',
    source === 'light' ? 'white' : source === 'dark' ? 'black' : id,
  );
}

async function scrollEnds(win: Page, end: boolean) {
  await win.evaluate((end) => {
    for (const el of document.querySelectorAll('*')) {
      if (!(el instanceof HTMLElement) || el.scrollHeight <= el.clientHeight + 1) continue;
      if (['auto', 'scroll'].includes(getComputedStyle(el).overflowY))
        el.scrollTop = end ? el.scrollHeight : 0;
    }
  }, end);
  await laidOut(win);
}

function geometry(win: Page) {
  return win.evaluate(
    ({ controls, lists }) => {
      interface Box {
        left: number;
        top: number;
        right: number;
        bottom: number;
      }
      const meet = (a: Box, b: Box): Box | null => {
        const box = {
          left: Math.max(a.left, b.left),
          top: Math.max(a.top, b.top),
          right: Math.min(a.right, b.right),
          bottom: Math.min(a.bottom, b.bottom),
        };
        return box.right - box.left > 0.5 && box.bottom - box.top > 0.5 ? box : null;
      };
      const seen = (el: Element): Box | null => {
        if (el.getClientRects().length === 0) return null;
        let box: Box | null = meet(el.getBoundingClientRect(), {
          left: 0,
          top: 0,
          right: innerWidth,
          bottom: innerHeight,
        });
        for (let at = el.parentElement; at && box; at = at.parentElement) {
          const s = getComputedStyle(at);
          if (s.visibility === 'hidden' || Number(s.opacity) === 0) return null;
          const r = at.getBoundingClientRect();
          if (s.overflowX !== 'visible')
            box = meet(box, {
              ...box,
              left: r.left + at.clientLeft,
              right: r.left + at.clientLeft + at.clientWidth,
            });
          if (box && s.overflowY !== 'visible')
            box = meet(box, {
              ...box,
              top: r.top + at.clientTop,
              bottom: r.top + at.clientTop + at.clientHeight,
            });
        }
        return box;
      };
      const named = (el: Element) =>
        el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.tagName;
      const faults = new Set<string>();
      const columns = ['column-left', 'column-middle', 'column-right'].map((id) =>
        document.querySelector<HTMLElement>(`[data-testid="${id}"]`),
      );
      const widths = columns.map((el) => el?.getBoundingClientRect().width ?? 0);
      for (const [i, min] of [220, 400, 300].entries())
        if ((widths[i] ?? 0) < min - 0.5)
          faults.add(`column ${String(i)} is below its ${String(min)} px minimum`);
      const separators = [
        ...document.querySelectorAll<HTMLElement>('[role="separator"][aria-orientation="vertical"]'),
      ];
      const allTargets = [...document.querySelectorAll(controls)].flatMap((el) => {
        const box = seen(el);
        return box ? [{ el, box }] : [];
      });
      const bars: { id: string; box: Box; width: number; overflow: number; custom: string }[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('*')) {
        const s = getComputedStyle(el);
        if (!['auto', 'scroll'].includes(s.overflowY) || el.scrollHeight <= el.clientHeight + 1 || !seen(el))
          continue;
        const width =
          el.offsetWidth - el.clientWidth - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth);
        if (width <= 0) continue;
        const b = el.getBoundingClientRect();
        const right = b.right - parseFloat(s.borderRightWidth);
        // The full track bounds every position of its thumb, including the thumb at both scrolled ends.
        const box = meet(
          {
            left: right - width,
            right,
            top: b.top + el.clientTop,
            bottom: b.top + el.clientTop + el.clientHeight,
          },
          { left: 0, top: 0, right: innerWidth, bottom: innerHeight },
        );
        if (box)
          bars.push({
            id: named(el),
            box,
            width,
            overflow: el.scrollHeight - el.clientHeight,
            custom: s.scrollbarWidth,
          });
      }
      const fixture = lists.map((id) => {
        const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
        return {
          id,
          overflow: el ? el.scrollHeight - el.clientHeight : 0,
          bar: bars.find((b) => b.id === id)?.width ?? 0,
        };
      });
      for (const s of separators) {
        const name = named(s);
        const r = s.getBoundingClientRect();
        if (r.width < 24 || r.height < 24)
          faults.add(`${name}: target ${r.width.toFixed(1)} x ${r.height.toFixed(1)} is below 24 x 24`);
        const before = s.previousElementSibling?.getBoundingClientRect();
        const after = s.nextElementSibling?.getBoundingClientRect();
        if (
          !before ||
          !after ||
          Math.abs(r.left - (before.right - 4)) > 0.5 ||
          Math.abs(r.right - after.left) > 0.5 ||
          Math.abs(after.left - before.right - 20) > 0.5
        )
          faults.add(`${name}: target must occupy its 20 px gap plus the preceding protected 4 px`);
        for (let y = r.top + 4; y <= r.bottom - 4; y += 8)
          for (const x of [r.left + 0.5, (r.left + r.right) / 2, r.right - 0.5]) {
            const hit = document.elementFromPoint(x, y);
            if (!hit || !(hit === s || s.contains(hit)))
              faults.add(
                `${name}: pointer edge at ${x.toFixed(1)},${y.toFixed(1)} lands on ${hit ? named(hit) : 'nothing'}`,
              );
          }
        for (const { el, box } of allTargets)
          if (el !== s && !s.contains(el) && meet(r, box))
            faults.add(`${name}: target overlaps ${named(el)}`);
        for (const bar of bars)
          if (meet(r, bar.box))
            faults.add(
              `${name}: target overlaps customized ${bar.id} track/thumb (${bar.width.toFixed(1)} px)`,
            );
      }
      const netGaps = separators.reduce(
        (sum, el) =>
          sum +
          el.getBoundingClientRect().width +
          parseFloat(getComputedStyle(el).marginLeft) +
          parseFloat(getComputedStyle(el).marginRight),
        0,
      );
      if (Math.abs(widths.reduce((sum, width) => sum + width, 0) + netGaps - innerWidth) > 1)
        faults.add('columns and splitter gaps do not fill the window');
      for (const el of columns)
        if (el && el.scrollWidth > el.clientWidth + 1) faults.add(`${named(el)} scrolls sideways`);
      return { faults: [...faults], fixture, bars, measured: separators.length, widths, netGaps };
    },
    { controls: CONTROLS, lists: LISTS },
  );
}

async function scrollbarClicks(win: Page) {
  for (const id of LISTS) {
    const list = win.getByTestId(id);
    const before = await Promise.all(
      LABELS.map((name) => win.getByRole('separator', { name, exact: true }).getAttribute('aria-valuenow')),
    );
    const track = await list.evaluate((el) => {
      if (!(el instanceof HTMLElement)) throw new Error('No HTML scrollbar host');
      el.scrollTop = 0;
      const s = getComputedStyle(el);
      const width =
        el.offsetWidth - el.clientWidth - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth);
      const b = el.getBoundingClientRect();
      return width > 0
        ? {
            x: b.right - parseFloat(s.borderRightWidth) - width / 2,
            y: b.top + el.clientTop + el.clientHeight * 0.8,
          }
        : null;
    });
    if (track) {
      await win.mouse.click(track.x, track.y);
      await expect
        .poll(() => list.evaluate((el) => el.scrollTop), `${id}: track click scrolls its own list`)
        .toBeGreaterThan(0);
      await list.evaluate((el) => (el.scrollTop = 0));
      const thumb = await list.evaluate((el) => {
        if (!(el instanceof HTMLElement)) throw new Error('No HTML scrollbar host');
        const s = getComputedStyle(el);
        const width =
          el.offsetWidth - el.clientWidth - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth);
        const b = el.getBoundingClientRect();
        return {
          x: b.right - parseFloat(s.borderRightWidth) - width / 2,
          y: b.top + el.clientTop + 20,
          to: b.top + el.clientTop + el.clientHeight * 0.7,
        };
      });
      await win.mouse.move(thumb.x, thumb.y);
      await win.mouse.down();
      await win.mouse.move(thumb.x, thumb.to, { steps: 6 });
      await win.mouse.up();
      await expect
        .poll(() => list.evaluate((el) => el.scrollTop), `${id}: thumb drag scrolls its own list`)
        .toBeGreaterThan(0);
      expect(
        await Promise.all(
          LABELS.map((name) =>
            win.getByRole('separator', { name, exact: true }).getAttribute('aria-valuenow'),
          ),
        ),
        `${id}: track/thumb must not resize a column`,
      ).toEqual(before);
    }
  }
}

for (const simple of [false, true]) {
  test(`${simple ? 'Simple' : 'Pro'}: overflowing columns retain 24 px splitters and separate row, scrollbar track and thumb targets at all three sizes`, async () => {
    const info = test.info();
    test.setTimeout(240_000);
    const { app } = await launchApp(OWN_APPEARANCE);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await overflowing(win);
      const measurements: unknown[] = [];
      for (const [id, source] of [
        ['follow', 'light'],
        ['follow', 'dark'],
        ['black', null],
        ['white', null],
        ['dhaja', null],
        ['tiranga', null],
      ] as const) {
        await look(app, win, id, source);
        if (simple) {
          await chooseMenuItem(app, 'switch-mode');
          await expect(win.getByTestId('simple-mode')).toBeVisible();
        }
        for (const size of SIZES) {
          await sizeOperatorWindow(app, win, size);
          for (const preference of ['normal', 'reduced-off', 'forced'] as const) {
            await win.emulateMedia({
              forcedColors: preference === 'forced' ? 'active' : 'none',
              reducedMotion: preference === 'reduced-off' ? 'reduce' : 'no-preference',
            });
            await win.evaluate(
              (off) => (globalThis as PageGlobals).drashti.appearance.setMotion(off ? 'off' : 'calm'),
              preference === 'reduced-off',
            );
            for (const end of [false, true]) {
              await scrollEnds(win, end);
              const got = await geometry(win);
              const where = `${id}/${source ?? 'named'} ${String(size.width)}x${String(size.height)} ${preference} ${end ? 'end' : 'top'}`;
              measurements.push({ where, ...got });
              expect(
                got.fixture.every((f) => f.overflow > 0),
                `${where}: both lists genuinely overflow`,
              ).toBe(true);
              expect(
                got.fixture.every((f) => f.bar > 0),
                `${where}: customized scrollbar tracks/thumbs are visible (native product style on Windows): ${JSON.stringify(got.fixture)}`,
              ).toBe(true);
              expect(got.measured, `${where}: both separators`).toBe(2);
              expect(got.faults, `${where}: ${JSON.stringify(got)}`).toEqual([]);
            }
            await scrollbarClicks(win);
          }
        }
      }
      await info.attach('splitter-scrollbar-geometry', {
        body: JSON.stringify(measurements, null, 2),
        contentType: 'application/json',
      });
      await win.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
      await win.getByTestId('slide-list').evaluate((el) => (el.scrollTop = 0));
      const row = win.getByTestId('slide-list').getByTestId('slide-thumb').first();
      const box = await row.boundingBox();
      if (!box) throw new Error('No slide row');
      await row.click({ position: { x: box.width - 1, y: box.height / 2 } });
      await expect(row).toHaveAttribute('aria-current', 'true');
    } finally {
      await app.close();
    }
  });
}

test('both column splitters retain edge drag, arrows, Shift, Home/End and Enter/double-click reset with their original minima and maximum LIVE width', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    for (const size of SIZES) {
      await sizeOperatorWindow(app, win, size);
      for (const [index, name] of LABELS.entries()) {
        const splitter = win.getByRole('separator', { name, exact: true });
        for (const label of LABELS)
          await win.getByRole('separator', { name: label, exact: true }).press('Home');
        const min = Number(await splitter.getAttribute('aria-valuemin'));
        const max = Number(await splitter.getAttribute('aria-valuemax'));
        const more = index === 0 ? 'ArrowRight' : 'ArrowLeft';
        await splitter.press(more);
        await expect(splitter).toHaveAttribute('aria-valuenow', String(Math.min(max, min + 16)));
        await splitter.press(`Shift+${more}`);
        await expect(splitter).toHaveAttribute('aria-valuenow', String(Math.min(max, min + 80)));
        await splitter.press('End');
        await expect(splitter).toHaveAttribute('aria-valuenow', String(max));
        await splitter.press('Enter');
        await expect(splitter).toHaveAttribute(
          'aria-valuenow',
          String(Math.min(max, index === 0 ? 300 : 380)),
        );
        for (const edge of [0.5, 23.5]) {
          for (const label of LABELS)
            await win.getByRole('separator', { name: label, exact: true }).press('Home');
          const box = await splitter.boundingBox();
          if (!box) throw new Error(`No ${name}`);
          await win.mouse.move(box.x + edge, box.y + box.height / 2);
          await win.mouse.down();
          await win.mouse.move(box.x + edge + (index === 0 ? 16 : -16), box.y + box.height / 2, { steps: 4 });
          await win.mouse.up();
          await expect(splitter, `${name}: drag from its ${String(edge)} px edge`).toHaveAttribute(
            'aria-valuenow',
            String(Math.min(max, min + 16)),
          );
        }
        await splitter.press('Home');
        await splitter.dblclick();
        await expect(splitter).toHaveAttribute(
          'aria-valuenow',
          String(Math.min(max, index === 0 ? 300 : 380)),
        );
      }
      if (size.width >= 1280)
        await expect(win.getByRole('separator', { name: LABELS[1], exact: true })).toHaveAttribute(
          'aria-valuemax',
          '620',
        );
    }
  } finally {
    await app.close();
  }
});
