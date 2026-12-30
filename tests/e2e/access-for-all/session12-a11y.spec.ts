import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { editorClosed, openEditor } from '../helpers/seeing/tool-window';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, openSection, operatorPage, operatorReady } from '../helpers/helpers';

/*
 * Every panel and dialog Session 12 added passes the accessibility checks at
 * 1280 x 720, beyond those its own tests check as they go (the Books tab
 * and Texts, the passage picker, timer cues and slots, the Calendar dialog;
 * the arti left in Session 44): today's line along the bottom, the stage
 * layout editor with a Samvat box and a quote box, a message with a Samvat
 * field, and Simple Mode with today's line (the macro that started the idle
 * rotation left with Macros, Session 44; the Idle rotation's panel, a group's
 * "When nothing is up" and writing a quote, with the idle rotation in Session
 * 55). Placeholder names and a made-up calendar only.
 */

const pad = (n: number) => String(n).padStart(2, '0');
function today(): string {
  const d = new Date();
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

test('the new panels and dialogs pass the accessibility checks at 1280 x 720', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1280, height: 720 });
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-a11y-')), 'placeholder-calendar.json');
  writeFileSync(
    file,
    JSON.stringify({
      format: 'drashti-calendar',
      version: 1,
      name: 'Placeholder calendar',
      days: [
        {
          date: today(),
          samvat: 1001,
          month: { gu: 'નમૂના માસ', en: 'Placeholder month' },
          paksha: { gu: 'પહેલો પક્ષ', en: 'First half' },
          tithi: { gu: 'નમૂના તિથિ', en: 'Placeholder tithi' },
          festivals: [{ gu: 'નમૂના ઉત્સવ', en: 'Placeholder festival' }],
        },
      ],
    }),
  );
  await win.evaluate(async (path) => {
    const d = (globalThis as PageGlobals).drashti;
    const loaded = await d.library.importPaths([path]);
    if (!loaded.ok) throw new Error(loaded.message);
    const made = await d.screens.createGroup('Placeholder hall');
    if (!made.ok) throw new Error(made.message);
    const stage = await d.screens.createGroup('Placeholder stage');
    if (!stage.ok) throw new Error(stage.message);
    await d.screens.setGroupRole(
      stage.snapshot.groups.find((g) => g.name === 'Placeholder stage')?.id ?? '',
      'stage',
    );
    await d.stageLayouts.save(null, {
      name: 'Placeholder calendar band',
      background: '#000000',
      boxes: [
        {
          id: 's',
          kind: 'samvat',
          frame: { x: 48, y: 48, width: 1200, height: 200 },
          size: 56,
          color: '#ffffff',
          align: 'left',
          label: '',
          lang: 'gu',
        },
        {
          id: 'q',
          kind: 'quote',
          frame: { x: 48, y: 400, width: 1200, height: 400 },
          size: 48,
          color: '#ffffff',
          align: 'left',
          label: '',
        },
      ],
    });
    await d.messages.create({
      name: 'Placeholder today',
      template: 'Today: {date}',
      fields: { date: { kind: 'samvat', lang: 'gu' } },
    });
  }, file);

  // Today's line along the bottom.
  await expect(win.getByTestId('today-calendar')).toContainText('Placeholder festival');
  await expectNoSeriousA11yIssues(win, 'the operator window with today’s line');

  // A message with a Samvat field, being changed.
  await openSection(win, 'messages');
  const row = win.getByTestId('message-row').filter({ hasText: 'Placeholder today' });
  // Changed in its own small window (alpha.28, P11).
  const edit = await openEditor(app, row.getByRole('button', { name: 'Edit' }), 'messages');
  await expect(edit.getByRole('combobox', { name: 'How {date} is filled' })).toHaveValue('samvat:gu');
  await expectNoSeriousA11yIssues(edit, 'a message template with a Samvat field');
  await edit.getByRole('button', { name: 'Cancel', exact: true }).click();
  await editorClosed(app, 'messages');

  // Screens, and the stage layout editor's new boxes.
  await win.getByRole('button', { name: 'Screens', exact: true }).click();
  await expect(win.getByTestId('edit-stage-layouts').first()).toBeVisible();
  await expectNoSeriousA11yIssues(win, 'Screens');
  await win.getByTestId('edit-stage-layouts').first().click();
  const layouts = win.getByTestId('stage-layout-editor');
  await layouts.getByRole('button', { name: 'Placeholder calendar band' }).click();
  for (const box of [0, 1]) {
    await layouts.getByTestId('stage-box-list').getByRole('button').nth(box).click();
    await expect(layouts.getByTestId('stage-box-settings')).toBeVisible();
    await expectNoSeriousA11yIssues(win, `the stage layout editor (a ${box === 0 ? 'Samvat' : 'quote'} box)`);
  }
  await layouts.getByRole('button', { name: 'Close stage layouts' }).click();
  await win.getByRole('button', { name: 'Close screens' }).click();

  // Simple Mode, with today's line.
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(win.getByTestId('simple-mode').getByTestId('today-calendar')).toBeVisible();
  // Its empty middle (since alpha.33 no playlist is made or opened as Simple Mode comes) is checked once it stands there
  // whole, never part way through (axe reads a word fading in as a word too faint to read).
  const empty = win.getByTestId('simple-mode').getByTestId('no-playlist-open').locator('[data-empty]');
  await expect(empty.first()).toBeVisible();
  for (const place of await empty.all()) await expect(place).toHaveCSS('opacity', '1');
  await expectNoSeriousA11yIssues(win, 'Simple Mode with today’s line');
  await app.close();
});
