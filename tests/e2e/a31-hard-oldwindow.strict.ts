import { expect, test } from '@playwright/test';
import { cube, dust } from '../soak/long-evening';
import { pageHeap } from '../soak/meters';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';

/*
 * Pro to Simple Mode and back leaves nothing of the window that went (alpha.31, found by the longest sabha:
 * tests/soak/long-evening.ts). The press an answer went out from last, the Undo of a playlist, was kept until the next
 * answer, and with its button the whole Pro window it had stood in: some 27,000 nodes, for the rest of the evening.
 */
test('Pro to Simple Mode and back twice: the window that went is let go of, though its Undo was the last work done', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.playlists.create(
        'Placeholder spare one',
        null,
        false,
      );
      if (!made.ok) throw new Error(made.message);
    });
    const cdp = await win.context().newCDPSession(win);
    await cdp.send('Performance.enable');
    const nodes = async (): Promise<number> => {
      // Twice: what the first frees may have held more.
      await cdp.send('HeapProfiler.collectGarbage');
      await cdp.send('HeapProfiler.collectGarbage');
      const { metrics } = await cdp.send('Performance.getMetrics');
      return metrics.find((m) => m.name === 'Nodes')?.value ?? 0;
    };
    // What a playlist deleted and brought back leaves, with the window it was done in still there.
    await dust(win);
    const before = await nodes();
    const after: number[] = [];
    for (let i = 0; i < 2; i++) {
      await cube(win);
      // A press on nothing, so that the button pressed last is not the old window's.
      await win.mouse.click(700, 5);
      after.push(await nodes());
      await dust(win);
    }
    // To see what holds them: A31_HEAP=<file>.
    const heap = process.env['A31_HEAP'];
    if (heap) await pageHeap(app, win, heap);
    console.log(`x3 old window: ${String(before)} nodes, after Simple Mode and back ${after.join(', ')}`);
    expect(Math.max(...after), 'nodes held after the window went and came again').toBeLessThan(1.5 * before);
  } finally {
    await app.close();
  }
});
