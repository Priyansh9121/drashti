import { expect, test, type Page } from '@playwright/test';
import { appendFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { volunteerDeck } from './editor-decks';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  sizeSlideEditor,
  slideEditorClosed,
  slideEditorWindow,
} from '../helpers/helpers';

/*
 * How long the slide editor keeps a person waiting (alpha.31), the same for an older build and this one: its opening the
 * first and the second time, a press on words, a letter, another slide, and a drag's longest frame, with 10 and with 200
 * slides, at full speed and slowed 4 times. An M5 slowed 4 times is not an old Intel Mac; it only says what grows.
 *   A31_OUT=<file>      a line of JSON for each
 *   A31_COUNTS=10,200   A31_RATES=1,4   A31_ROUNDS=3
 */
const COUNTS = (process.env['A31_COUNTS'] ?? '10,200').split(',').map(Number);
const RATES = (process.env['A31_RATES'] ?? '1,4').split(',').map(Number);
const ROUNDS = Number(process.env['A31_ROUNDS'] ?? '3');

const middleOf = (all: readonly number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0;
const summary = (all: readonly number[]) =>
  `${String(Math.round(middleOf(all)))} (${String(Math.round(Math.max(...all)))})`;

/** From the press as the computer had it to the frame that shows its answer, the browser's own measure of it. */
async function answers(ed: Page, act: () => Promise<void>): Promise<number> {
  await ed.evaluate(() => {
    const kept: number[] = [];
    const watch = new PerformanceObserver((list) => {
      for (const one of list.getEntries()) kept.push(one.duration);
    });
    watch.observe({ type: 'event', durationThreshold: 16 } as PerformanceObserverInit);
    Object.assign(globalThis, { a31Answers: { kept, watch } });
  });
  await act();
  return ed.evaluate(async () => {
    // eslint-disable-next-line no-restricted-syntax -- no sleep: the turn after a frame, when the browser has told of it
    const at = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)));
    for (let i = 0; i < 3; i++) await at();
    const { kept, watch } = (
      globalThis as unknown as { a31Answers: { kept: number[]; watch: PerformanceObserver } }
    ).a31Answers;
    for (const one of watch.takeRecords()) kept.push(one.duration);
    watch.disconnect();
    // Nothing said: under 16 ms.
    return Math.max(8, ...kept);
  });
}

for (const count of COUNTS)
  test(`the slide editor's waits with ${String(count)} slides`, async () => {
    test.setTimeout(280_000);
    const out: Record<string, unknown> = { count, load: loadavg()[0]?.toFixed(0) };
    const { app } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1' });
    const win = await operatorPage(app);
    await operatorReady(win);
    const { file } = await volunteerDeck(win, 'Placeholder speed slides', count);
    await importAndGetIds(win, [file]);
    await openLibrary(win);
    await win
      .getByTestId('presentation-list')
      .getByRole('button', { name: /^Placeholder speed/u })
      .click();

    const opening = async () => {
      const from = Date.now();
      await win.getByTestId('edit-slides').click();
      await expect
        .poll(() => app.windows().some((p) => p.url().includes('slide-editor.html')), { intervals: [5] })
        .toBe(true);
      const { ed } = await slideEditorWindow(app, { simple: true });
      await ed.waitForFunction(
        () =>
          document.querySelector('[data-testid="editor-slide"]')?.textContent.includes('everybody') ===
            true && document.querySelectorAll('[data-testid="editor-slide-thumb"] [data-element]').length > 0,
      );
      return Date.now() - from;
    };
    const opens = [await opening()];
    for (let i = 0; i < 2; i++) {
      const { editor } = await slideEditorWindow(app, { simple: true });
      await editor.getByTestId('save-slides').click();
      await slideEditorClosed(app);
      opens.push(await opening());
    }
    out['opens'] = opens;

    const { ed, editor } = await slideEditorWindow(app, { simple: true });
    await sizeSlideEditor(app, ed, { width: 1280, height: 800 });
    const cdp = await ed.context().newCDPSession(ed);
    const slide = editor.getByTestId('editor-slide');
    const thumbs = editor.getByTestId('editor-slide-thumb');
    const words = slide.locator('[data-element]').filter({ hasText: 'placeholder point' });
    for (const rate of RATES) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      const took: Record<string, number[]> = { choose: [], letter: [], slide: [], undo: [], drag: [] };
      for (let round = 0; round < ROUNDS; round++) {
        for (const at of [1, 2, 3, 0]) {
          // The list follows the slide shown: one of these may stand half under what is above the list.
          await thumbs.nth(at).scrollIntoViewIfNeeded();
          const box = await thumbs.nth(at).boundingBox();
          if (!box) throw new Error('No slide in the list');
          took['slide']?.push(await answers(ed, () => ed.mouse.click(box.x + 40, box.y + 30)));
        }
        const at = await words.boundingBox();
        if (!at) throw new Error('No words');
        const here = { x: at.x + 60, y: at.y + 20 };
        took['choose']?.push(await answers(ed, () => ed.mouse.click(here.x, here.y)));
        await ed.mouse.dblclick(here.x, here.y);
        await expect(editor.getByTestId('text-editing')).toBeVisible();
        for (const letter of 'abcd') took['letter']?.push(await answers(ed, () => ed.keyboard.press(letter)));
        await ed.keyboard.press('Escape');
        await expect(editor.getByTestId('text-editing')).toHaveCount(0);
        // A drag: the longest time from one frame to the next while it goes.
        await ed.mouse.move(here.x, here.y);
        await ed.mouse.down();
        await ed.evaluate(() => {
          const frames: number[] = [];
          let last = performance.now();
          const next = () => {
            const now = performance.now();
            frames.push(now - last);
            last = now;
            (globalThis as { a31Frame?: number }).a31Frame = requestAnimationFrame(next);
          };
          Object.assign(globalThis, { a31Frames: frames, a31Frame: requestAnimationFrame(next) });
        });
        await ed.mouse.move(here.x + 160, here.y + 60, { steps: 40 });
        const frames = await ed.evaluate(() => {
          const g = globalThis as unknown as { a31Frames: number[]; a31Frame: number };
          cancelAnimationFrame(g.a31Frame);
          return g.a31Frames.slice(1);
        });
        await ed.mouse.up();
        took['drag']?.push(Math.max(...frames));
        took['undo']?.push(
          await answers(ed, () => ed.getByRole('button', { name: 'Undo', exact: true }).click()),
        );
      }
      out[`x${String(rate)}`] = Object.fromEntries(
        Object.entries(took).map(([what, all]) => [what, summary(all)]),
      );
    }
    out['loadAfter'] = loadavg()[0]?.toFixed(0);
    const line = JSON.stringify(out);
    console.log(line);
    if (process.env['A31_OUT']) appendFileSync(process.env['A31_OUT'], `${line}\n`);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await app.close();
  });
