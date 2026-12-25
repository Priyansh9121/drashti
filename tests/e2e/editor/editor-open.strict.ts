import { expect, test } from '@playwright/test';
import { volunteerDeck } from './editor-decks';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  slideEditorClosed,
  slideEditorWindow,
  type PageGlobals,
} from '../helpers/helpers';

/* Where the slide editor's opening goes with 200 slides: a trace of every process, for a person to read. A31_OUT=<file> */
test('the slide editor’s opening, traced', async () => {
  test.setTimeout(200_000);
  const { app } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const { file } = await volunteerDeck(
    win,
    'Placeholder speed slides',
    Number(process.env['A31_COUNTS'] ?? 200),
  );
  const [id = ''] = await importAndGetIds(win, [file]);
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: /^Placeholder speed/u })
    .click();
  const asked = await win.evaluate(async (id) => {
    const took: number[] = [];
    for (let i = 0; i < 3; i++) {
      const from = performance.now();
      await (globalThis as PageGlobals).drashti.library.slidesForEdit(id);
      took.push(Math.round(performance.now() - from));
    }
    return took;
  }, id);
  const open = async () => {
    const from = Date.now();
    await win.getByTestId('edit-slides').click();
    const { ed, editor } = await slideEditorWindow(app, { simple: true });
    await ed.waitForFunction(
      () => document.querySelectorAll('[data-testid="editor-slide-thumb"] [data-element]').length > 0,
    );
    const until = Date.now();
    const page = await ed.evaluate(() => ({
      began: performance.timeOrigin,
      ready: performance.getEntriesByType('navigation')[0]?.toJSON() as Record<string, number>,
      paints: performance.getEntriesByType('paint').map((p) => [p.name, Math.round(p.startTime)]),
    }));
    return {
      editor,
      line: {
        all: until - from,
        toPage: Math.round(page.began - from),
        toScript: Math.round(page.ready['domInteractive'] ?? 0),
        loaded: Math.round(page.ready['loadEventEnd'] ?? 0),
        paints: page.paints,
      },
    };
  };
  const first = await open();
  await first.editor.getByTestId('save-slides').click();
  await slideEditorClosed(app);
  await app.evaluate(({ contentTracing }) =>
    contentTracing.startRecording({
      included_categories: ['devtools.timeline', 'toplevel', 'disabled-by-default-v8.cpu_profiler', 'v8'],
    }),
  );
  const second = await open();
  const out = process.env['A31_OUT'] ?? 'test-results/editor-open.json';
  await app.evaluate(({ contentTracing }, path) => contentTracing.stopRecording(path), out);
  console.log(JSON.stringify({ asked, first: first.line, second: second.line }));
  expect(second.line.all).toBeGreaterThan(0);
  await app.close();
});
