import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { closeLibrary, launchApp, openLibrary, operatorPage, operatorReady } from '../helpers/helpers';
import { settledRead } from '../helpers/help';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

const NAMES = [
  { kind: 'ordinary', text: 'Placeholder title' },
  {
    kind: 'long',
    text: 'Placeholder presentation with a complete accessible title that stays available in full',
  },
  { kind: 'unicode', text: 'Placeholder સભા नमस्ते — complete presentation name' },
] as const;
const VIEWS = [
  { width: 1024, height: 645, splitter: 'default' },
  { width: 1280, height: 720, splitter: 'default' },
  { width: 1410, height: 900, splitter: 'default' },
  { width: 1024, height: 640, splitter: 'default' },
  { width: 1008, height: 640, splitter: 'default' },
  { width: 1024, height: 540, splitter: 'default' },
  { width: 1410, height: 900, splitter: 'minimum' },
  { width: 1410, height: 900, splitter: 'maximum' },
] as const;
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
const box = (element: Locator): Promise<Box> =>
  element.evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return { x, y, width, height };
  });
async function setHelp(win: Page, on: boolean): Promise<void> {
  const toggle = win.getByTestId('help-toggle');
  if ((await toggle.getAttribute('aria-pressed')) !== String(on)) await toggle.dispatchEvent('click');
  await expect(toggle).toHaveAttribute('aria-pressed', String(on));
}

// The unchanged measurement runs before/after the source change. Receipts associate actual source heads;
// no generated clone, fabricated baseline or expected pixel gain is used as the observation.
// alpha.29: Pro's LIVE block is the arranged LIVE (ArrangementLive, the aside "Live", `arrangement-live`) in the grid's
// `live` slot, where LiveColumn's `live-still` stood (d10581c36 "Mount native arrangement composition in operator App"
// took LiveColumn out of Pro; 2d2aa5976 "Build live monitor and canonical arranged tool host"; BUILD-SPEC.md §2 A,
// "right: LIVE, open tool, Sound desk"). Its box is read as live-still's was: Help's switch moves it not at all.
for (const view of VIEWS)
  test(`production title and Library Help room at ${String(view.width)} × ${String(view.height)}, ${view.splitter}`, async () => {
    const { app } = await launchApp();
    const titleRecords: { kind: string; help: boolean; geometry: Record<string, Box>; icons: number }[] = [];
    const libraryRecords: { help: boolean; geometry: Record<string, Box> }[] = [];
    let sizes: unknown;
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, view);
      sizes = await app.evaluate(({ BrowserWindow }) => {
        const operator = BrowserWindow.getAllWindows().find((window) =>
          window.webContents.getURL().includes('index.html'),
        );
        return { bounds: operator?.getBounds(), content: operator?.getContentBounds() };
      });
      const splitter = win.getByRole('separator', { name: 'Resize the live column', exact: true });
      if (view.splitter !== 'default') await splitter.press(view.splitter === 'minimum' ? 'Home' : 'End');
      expect(await win.evaluate(() => [innerWidth, innerHeight])).toEqual([view.width, view.height]);
      // LIVE's block, in the arranged grid's live slot.
      expect(
        await win
          .getByTestId('arrangement-live')
          .evaluate((live) => live.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot')),
      ).toBe('live');
      expect(
        await win.evaluate(() => (globalThis as PageGlobals).drashti.library.setExtras(true)),
      ).toMatchObject({ ok: true });
      for (const name of NAMES) {
        const made = await win.evaluate(
          (text) => (globalThis as PageGlobals).drashti.library.newFromWords(text, 'Placeholder slide'),
          name.text,
        );
        if (!made.ok) throw new Error(made.message);
        const sheet = await openLibrary(win);
        await sheet.getByRole('tab', { name: 'Presentations', exact: true }).click();
        await sheet.getByTestId('presentation-row').filter({ hasText: name.text }).click();
        await closeLibrary(win);
        const region = win.getByTestId('slide-grid');
        const heading = region.getByRole('heading', { name: name.text, exact: true });
        await expect(heading).toBeVisible();
        await expect(heading).toHaveAccessibleName(name.text);
        await expect(region).toHaveAccessibleName(`Slides of ${name.text}`);
        await expect(heading.locator('[title]')).toHaveAttribute('title', name.text);
        const header = heading.locator('..');
        const cycles: Record<string, Box>[] = [];
        for (const help of [false, true, false]) {
          await setHelp(win, help);
          const geometry = await settledRead(
            win,
            view,
            async () => ({
              title: await box(heading),
              help: await box(header.locator('[data-what-is-this], [data-what-is-this-room]')),
              edit: await box(header.getByTestId('edit-slides')),
              menu: await box(header.getByTestId('presentation-menu')),
              live: await box(win.getByTestId('arrangement-live')),
              next: await box(win.getByTestId('show-next')),
              back: await box(win.getByTestId('show-back')),
            }),
            `${name.kind} title and fixed actions`,
          );
          cycles.push(geometry);
          titleRecords.push({
            kind: name.kind,
            help,
            geometry,
            icons: await header.locator(':scope > svg[aria-hidden="true"]').count(),
          });
          for (const key of ['help', 'edit', 'menu'] as const) {
            const target = geometry[key];
            expect(target.width).toBeGreaterThanOrEqual(24);
            expect(target.height).toBeGreaterThanOrEqual(24);
          }
        }
        expect(cycles[1]).toEqual(cycles[0]);
        expect(cycles[2]).toEqual(cycles[0]);
      }
      const sheet = await openLibrary(win);
      for (const help of [false, true, false]) {
        await setHelp(win, help);
        await sheet.getByRole('tab', { name: 'Presentations', exact: true }).click();
        const presentations = await box(sheet.getByTestId('library-search'));
        await sheet.getByRole('tab', { name: 'Media', exact: true }).click();
        const media = await box(sheet.getByTestId('library-search'));
        await sheet.getByRole('tab', { name: 'Books', exact: true }).click();
        const books = await settledRead(
          win,
          view,
          async () => ({
            reference: await box(sheet.getByTestId('shastra-reference')),
            words: await box(sheet.getByTestId('shastra-search')),
          }),
          'Books reference and words',
        );
        libraryRecords.push({ help, geometry: { presentations, media, ...books } });
      }
      // Both intended current-source gaps remain ordinary failures in a before-change run.
      expect.soft([...new Set(titleRecords.map((record) => record.icons))]).toEqual([0]);
      expect.soft(libraryRecords[1]?.geometry).toEqual(libraryRecords[0]?.geometry);
      expect.soft(libraryRecords[2]?.geometry).toEqual(libraryRecords[0]?.geometry);
    } finally {
      console.log(
        'RAIL_TITLE_GEOMETRY ' +
          JSON.stringify({ requested: view, native: sizes, titleRecords, libraryRecords }),
      );
      await test.info().attach('production-title-library-geometry', {
        body: JSON.stringify({ requested: view, native: sizes, titleRecords, libraryRecords }, null, 2),
        contentType: 'application/json',
      });
      await app.close();
    }
  });
