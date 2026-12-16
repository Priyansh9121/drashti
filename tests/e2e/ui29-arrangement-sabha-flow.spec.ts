import assert from 'node:assert/strict';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectNoSeriousA11yIssues } from './a11y';
import type { PageGlobals } from './helpers';
import { ENGLISH, writeFlows } from './sabha-flow-fixtures';
import { cutOff } from './window-size';
import { expectArrangedFlowFloor, readArrangedFlowColumn } from './ui29-left';
import {
  QA_ARRANGEMENTS,
  QA_COLOURS,
  QA_SIZES,
  flowRoomFaults,
  type QaArrangement,
} from './ui29-arrangement-contract';
import {
  boxOf,
  chooseQaSample,
  engineSnapshot,
  expectFlowMemory,
  expectWhole,
  launchQaApp,
  qaGrid,
  qaSlot,
  readQaRun,
  setMode,
  sizeQaWindow,
  type QaRun,
} from './ui29-arrangement-helpers';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
let run: QaRun;
test.beforeAll(() => {
  run = readQaRun();
});
const column = (win: Page, simple = false) => (simple ? win.getByTestId('column-left') : qaSlot(win, 'left'));
const flow = (win: Page, simple = false) => column(win, simple).getByTestId('sabha-flow');
async function overlay(panel: Locator) {
  expect(
    await panel.evaluate((node) => {
      const room = node.parentElement?.getBoundingClientRect(),
        own = node.getBoundingClientRect(),
        under = node.parentElement?.firstElementChild,
        // Its own reach back over the list body's 8 px end, before the playlists' divider (75cd460cf4); else 0.
        reach = Math.max(0, -(Number.parseFloat(getComputedStyle(node).insetInlineEnd) || 0));
      return {
        off: room
          ? [own.x - room.x, own.y - room.y, own.width - (room.width + reach), own.height - room.height].map(
              Math.round,
            )
          : null,
        inert: under !== node && under?.hasAttribute('inert') === true,
      };
    }),
  ).toEqual({ off: [0, 0, 0, 0], inert: true });
}
async function floors(win: Page, id: QaArrangement, simple = false) {
  const panel = flow(win, simple);
  for (const testId of ['flow-file', 'flow-now', 'flow-next', 'flow-back-button', 'flow-next-button'])
    await expectWhole(panel.getByTestId(testId), `pinned ${testId}`);
  for (const name of ['Read list', 'PDF page'])
    await expectWhole(panel.getByRole('tab', { name, exact: true }), `pinned ${name}`);
  await panel.getByRole('tab', { name: 'Read list', exact: true }).click();
  await expect(panel.getByTestId('flow-row')).toHaveCount(ENGLISH.items.length);
  const listRoom = await cutOff(panel.locator('#sabha-flow-panel-list'));
  expect(listRoom.box.height, 'read-list frame height').toBeGreaterThanOrEqual(96);
  const listHeight = listRoom.box.height - listRoom.height;
  expect(listHeight, 'original read-list floor').toBeGreaterThanOrEqual(96);
  await panel.getByRole('tab', { name: 'PDF page', exact: true }).click();
  await expect(panel.getByTestId('flow-page').first()).toBeVisible();
  const pageRoom = await cutOff(panel.getByTestId('flow-page-view'));
  expect(pageRoom.box.height, 'PDF frame height').toBeGreaterThanOrEqual(192);
  const pageHeight = pageRoom.box.height - pageRoom.height;
  if (!simple) await expectArrangedFlowFloor(win, 'page');
  expect(pageHeight, 'original PDF-frame floor').toBeGreaterThanOrEqual(192);
  // Gross/net arrangement budgets apply to Pro. Simple retains its original geometry and both reading floors.
  if (!simple) {
    const measured = await readArrangedFlowColumn(win);
    expect(measured.arrangement).toBe(id);
    const evidence = {
      ...measured,
      state: 'PDF page with whole pinned controls',
      visibleRead: listHeight,
      visiblePdf: pageHeight,
      readShortfall: Math.max(0, 96 - listHeight),
      pdfShortfall: Math.max(0, 192 - pageHeight),
    };
    await test.info().attach('native-flow-room', {
      body: JSON.stringify(evidence, null, 2),
      contentType: 'application/json',
    });
    expect(
      flowRoomFaults(id, {
        ...measured.room,
        list: listHeight,
        page: pageHeight,
        pinnedCut: [],
      }),
      `actual native flow evidence: ${JSON.stringify(evidence)}`,
    ).toEqual([]);
  }
  for (const testId of ['flow-now', 'flow-next', 'flow-back-button', 'flow-next-button'])
    await expectWhole(panel.getByTestId(testId), `pinned with PDF ${testId}`);
  const zoom = panel.getByRole('textbox', { name: 'Zoom', exact: true });
  const before = await zoom.inputValue();
  await zoom.fill('300');
  await zoom.press('Escape');
  await expect(zoom).toHaveValue(before);
  await expect(panel).toBeVisible();
  await panel.getByRole('tab', { name: 'Read list', exact: true }).click();
}

for (const arrangement of QA_ARRANGEMENTS)
  for (const colour of QA_COLOURS)
    for (const size of QA_SIZES)
      test(`${arrangement.id}/${colour.name}/${size.width}x${size.height}: Sabha flow whole-column, floors, Pro/Simple and remembered open/shut`, async ({
        browserName: _browserName,
      }, info) => {
        let running = await launchQaApp(info);
        const { userData } = running;
        const files = await writeFlows({ english: ENGLISH });
        try {
          await chooseQaSample(running.app, running.win, run, arrangement.id, colour);
          await sizeQaWindow(running.app, running.win, size);
          const { win, app } = running;
          const left = column(win),
            button = left.getByTestId('sabha-flow-button'),
            library = left.getByTestId('library-button');
          await expect(button).toHaveText('Sabha flow');
          await expect(library).toHaveText('Library');
          await expectWhole(button, 'complete Sabha flow button');
          await expectWhole(library, 'complete Library button');
          const [bb, lb] = await Promise.all([boxOf(button), boxOf(library)]);
          expect(bb.y).toBe(lb.y);
          expect(bb.x).toBeGreaterThanOrEqual(lb.x + lb.width);
          expect(bb.height).toBe(28);
          expect(lb.height).toBe(28);
          const before = await engineSnapshot(win);
          await button.click();
          const panel = flow(win);
          await expect(panel.getByRole('heading', { name: 'Sabha flow', exact: true })).toBeVisible();
          await expect(button).toHaveCount(0);
          await expect(library).toHaveCount(0);
          await expectFlowMemory(win, true);
          await overlay(panel);
          await expect(left.getByRole('separator')).toHaveCount(0);
          await expect(panel.getByTestId('flow-choose')).toBeFocused();
          await app.evaluate(({ dialog }, file) => {
            dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [file] });
          }, files.english);
          await panel.getByRole('button', { name: 'Choose PDF…', exact: true }).click();
          await expect(panel.getByTestId('flow-row')).toHaveCount(ENGLISH.items.length);
          await panel.getByTestId('flow-row').first().click();
          const first = ENGLISH.items[0],
            second = ENGLISH.items[1];
          assert(first && second);
          for (const text of first.slice(0, 3))
            await expect(panel.getByTestId('flow-now')).toContainText(text);
          for (const text of second) await expect(panel.getByTestId('flow-next')).toContainText(text);
          const panelBox = await boxOf(panel);
          await panel.getByTestId('flow-next-button').click();
          await expect
            .poll(
              async () =>
                (await win.evaluate(() => (globalThis as PageGlobals).drashti.flow.get())).state?.now,
            )
            .toBe(1);
          expect(await boxOf(panel)).toEqual(panelBox);
          await panel.getByTestId('flow-back-button').click();
          await expect
            .poll(
              async () =>
                (await win.evaluate(() => (globalThis as PageGlobals).drashti.flow.get())).state?.now,
            )
            .toBe(0);
          await floors(win, arrangement.id);
          expect(
            await engineSnapshot(win),
            'flow selection and navigation never change the live engine',
          ).toEqual(before);
          // Wallpaper remains outside the open whole-column space and usable; the picker never replaces the flow.
          const choose = qaSlot(win, 'wallpaper').getByRole('button', {
            name: 'Choose the wallpaper',
            exact: true,
          });
          await expectWhole(choose, 'Wallpaper with flow open');
          await choose.click();
          await expect(win.getByTestId('wallpaper-picker')).toBeVisible();
          await win.getByTestId('wallpaper-picker-close').click();
          await expect(panel).toBeVisible();
          await panel.getByRole('button', { name: 'Close the Sabha flow', exact: true }).click();
          await expect(panel).toHaveCount(0);
          await expect(button).toBeFocused();
          await expectFlowMemory(win, false);
          await button.click();
          await win.keyboard.press('Escape');
          await expect(panel).toHaveCount(0);
          await expect(button).toBeFocused();
          // Every Library entrance takes the same space and shuts flow; closing restores both original buttons.
          await button.click();
          const openBox = await boxOf(panel);
          await win.keyboard.press(process.platform === 'darwin' ? 'Meta+f' : 'Control+f');
          const sheet = win.getByTestId('library-sheet');
          await expect(sheet).toBeVisible();
          await expect(panel).toHaveCount(0);
          await expect(button).toHaveCount(0);
          expect(await boxOf(sheet)).toEqual(openBox);
          await win.getByTestId('library-close').click();
          await expect(button).toBeVisible();
          await expect(library).toBeVisible();
          expect(
            await win.evaluate(() =>
              (globalThis as PageGlobals).drashti.app.setSimpleFeature('sabha-flow', true),
            ),
          ).toMatchObject({ ok: true });
          await setMode(win, 'simple');
          const simpleLeft = column(win, true),
            simpleButton = simpleLeft.getByTestId('sabha-flow-button'),
            simplePanel = flow(win, true);
          await expect(simpleButton).toHaveText('Sabha flow');
          await expect(simpleLeft.getByTestId('library-button')).toHaveCount(0);
          await simpleButton.click();
          await overlay(simplePanel);
          await expect(simpleButton).toHaveCount(0);
          await expect(simplePanel.getByTestId('flow-replace')).toHaveCount(0);
          await expect(simplePanel.getByTestId('flow-remove')).toHaveCount(0);
          await floors(win, arrangement.id, true);
          await simplePanel.getByRole('button', { name: 'Close the Sabha flow', exact: true }).click();
          await expect(simpleButton).toBeFocused();
          await simpleButton.click();
          await win.keyboard.press('Escape');
          await expect(simplePanel).toHaveCount(0);
          await expect(simpleButton).toBeFocused();
          await expectNoSeriousA11yIssues(
            win,
            `UI29 ${arrangement.id}/${colour.name} Simple flow ${size.width}x${size.height}`,
          );
          // One memory across modes, then real restarts prove BOTH remembered states without startup focus theft.
          await simpleButton.click();
          await setMode(win, 'pro');
          await expect(flow(win)).toBeVisible();
          await expectFlowMemory(win, true);
          await expectNoSeriousA11yIssues(
            win,
            `UI29 ${arrangement.id}/${colour.name} Pro flow ${size.width}x${size.height}`,
          );
          await running.app.close();
          running = await launchQaApp(info, userData);
          await expect(qaGrid(running.win)).toHaveAttribute('data-arrangement', arrangement.id);
          await expect(flow(running.win)).toBeVisible();
          await expectFlowMemory(running.win, true);
          await expect(flow(running.win).getByTestId('flow-row')).toHaveCount(ENGLISH.items.length);
          expect(await flow(running.win).evaluate((n) => n.contains(document.activeElement))).toBe(false);
          await flow(running.win).getByRole('button', { name: 'Close the Sabha flow', exact: true }).click();
          await expectFlowMemory(running.win, false);
          await running.app.close();
          running = await launchQaApp(info, userData);
          await expect(qaGrid(running.win)).toHaveAttribute('data-arrangement', arrangement.id);
          await expect(flow(running.win)).toHaveCount(0);
          await expect(column(running.win).getByTestId('sabha-flow-button')).toBeVisible();
          await expect(column(running.win).getByTestId('library-button')).toBeVisible();
          await expectFlowMemory(running.win, false);
        } finally {
          if (running.app.process().exitCode === null) await running.app.close();
        }
      });
