import { expect, test } from '@playwright/test';
import { launchApp, openSection, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

test('a timer created inside a stage layout and its background stay independent of the audience timer and background', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const audience = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const created = await d.timers.create({
        name: 'Placeholder audience countdown',
        kind: 'countdown',
        durationMs: 300000,
        targetTime: null,
        allowsOverrun: false,
      });
      if (!created.ok) throw new Error(created.message);
      const shown = await d.engine.dispatch({ type: 'showAudienceTimer', timerId: created.id });
      if (!shown.ok) throw new Error(shown.message);
      return { timerId: created.id, background: (await d.engine.snapshot()).state.layers.background };
    });
    await openSection(win, 'stage');
    await win.getByTestId('stage-edit-layout').click();
    const editor = win.getByTestId('stage-layout-editor');
    await editor.getByTestId('stage-layout-new').click();
    await editor.getByTestId('stage-layout-name').fill('Placeholder independent stage');
    await editor.getByTestId('stage-layout-background').fill('#112233');
    await editor.getByTestId('stage-box-kind').selectOption('timer');
    await editor.getByTestId('stage-box-add').click();
    await editor.getByTestId('stage-create-timer').click();
    const form = editor.getByTestId('timer-form');
    await form.getByRole('textbox', { name: 'Timer name', exact: true }).fill('Placeholder stage countdown');
    await form.getByRole('textbox', { name: 'Length', exact: true }).fill('2:00');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(form).toHaveCount(0);
    const stageTimerId = await editor.getByTestId('stage-box-timer').inputValue();
    expect(stageTimerId).not.toBe('');
    expect(stageTimerId).not.toBe(audience.timerId);
    await editor.getByTestId('stage-layout-save').click();
    await editor.getByRole('button', { name: 'Close stage layouts', exact: true }).click();
    await win.getByTestId('stage-layout-choice').selectOption({ label: 'Placeholder independent stage' });
    await win.evaluate(async (timerId) => {
      const result = await (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'startTimer',
        timerId,
      });
      if (!result.ok) throw new Error(result.message);
    }, stageTimerId);
    const state = await win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state,
    );
    expect(state.stage?.layout?.background).toBe('#112233');
    expect(state.stage?.layout?.boxes.find((box) => box.kind === 'timer')?.timerId).toBe(stageTimerId);
    expect(state.layers.timer?.timerId).toBe(audience.timerId);
    expect(state.layers.background).toEqual(audience.background);
    expect(state.timers.find((timer) => timer.id === stageTimerId)).toMatchObject({ durationMs: 120000 });
    expect(state.timers.find((timer) => timer.id === stageTimerId)?.startedAt).not.toBeNull();
    expect(state.timers.find((timer) => timer.id === audience.timerId)?.startedAt).toBeNull();
  } finally {
    await app.close();
  }
});
