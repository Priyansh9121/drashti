import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, openSection, operatorPage, operatorReady } from '../helpers/helpers';

/*
 * Every panel and dialog Session 11 added passes the accessibility checks at
 * 1280 x 720: Screens with a stage group's layout and a key and fill group;
 * the stage layout editor; the MIDI dialog (Session 44: Macros are gone, and
 * MIDI has its own section under LIVE since alpha.22). The Looks and Masks panels, Screens' Looks and the
 * mask editor were checked here too until Session 55 took them out.
 * Placeholder names only.
 */

test('the new panels and dialogs pass the accessibility checks at 1280 x 720', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  // MIDI has its own section under LIVE (alpha.22; More tools' from Session 44).
  await openSection(win, 'midi');
  await win.setViewportSize({ width: 1280, height: 720 });
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    for (const [name, role] of [
      ['Placeholder hall', 'audience'],
      ['Placeholder stage', 'stage'],
      ['Placeholder switcher', 'keyfill'],
    ] as const) {
      const made = await d.screens.createGroup(name);
      if (!made.ok) throw new Error(made.message);
      const group = made.snapshot.groups.find((g) => g.name === name);
      if (role !== 'audience') await d.screens.setGroupRole(group?.id ?? '', role);
    }
    await d.stageLayouts.save(null, {
      name: 'Placeholder band',
      background: '#000000',
      boxes: [
        {
          id: 'b1',
          kind: 'clock',
          frame: { x: 100, y: 100, width: 600, height: 200 },
          size: 'fit',
          color: '#ffffff',
          align: 'left',
          label: '',
        },
      ],
    });
  });

  await expectNoSeriousA11yIssues(win, 'the operator window');

  // Screens: a stage group's and a key and fill group's settings.
  await win.getByRole('button', { name: 'Screens', exact: true }).click();
  await expect(win.getByTestId('keyfill-hint')).toBeVisible();
  // Session 55: a stage group's settings say where its layout is chosen (the Stage screen panel), never per Look.
  await expect(win.getByTestId('look-stage-layout-note')).toBeVisible();
  await expectNoSeriousA11yIssues(win, 'Screens with a stage group and a key and fill group');
  await win.getByTestId('edit-stage-layouts').click();
  const layouts = win.getByTestId('stage-layout-editor');
  await expect(layouts).toBeVisible();
  await expectNoSeriousA11yIssues(win, 'the stage layout editor (Standard)');
  await layouts.getByRole('button', { name: 'Placeholder band' }).click();
  await layouts.getByTestId('stage-box-list').getByRole('button').first().click();
  await expect(layouts.getByTestId('stage-box-settings')).toBeVisible();
  await expectNoSeriousA11yIssues(win, 'the stage layout editor (a layout, a box chosen)');
  await layouts.getByRole('button', { name: 'Close stage layouts' }).click();
  await win.getByRole('button', { name: 'Close screens' }).click();

  // The MIDI dialog.
  await win.getByTestId('section-midi').getByTestId('open-midi').click();
  await expect(win.getByTestId('midi-dialog')).toBeVisible();
  await expectNoSeriousA11yIssues(win, 'the MIDI dialog');
  await win.getByRole('button', { name: 'Close MIDI' }).click();
  await app.close();
});
