import { expect, test } from '@playwright/test';
import { cube, dust } from '../../../soak/long-evening';
import { pageHeap } from '../../../soak/meters';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../../helpers/helpers';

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
    /** The nodes that stand in the window, what its own fields and lists are made of too. */
    const standing = async (): Promise<number> => {
      const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
      const count = (n: typeof root): number =>
        [...(n.children ?? []), ...(n.shadowRoots ?? []), ...(n.pseudoElements ?? [])].reduce(
          (sum, child) => sum + count(child),
          1,
        );
      const many = count(root);
      await cdp.send('DOM.disable');
      return many;
    };
    /** Those kept though they stand nowhere. The page is asked what stands last: asking makes nodes known, not kept. */
    const kept = async (): Promise<{ held: number; stand: number }> => {
      const held = await nodes();
      return { held, stand: await standing() };
    };
    // What a playlist deleted and brought back leaves, with the window it was done in still there.
    await dust(win);
    const before = await kept();
    const nowhere = (k: { held: number; stand: number }): number => k.held - k.stand;
    /** An empty window has some 1000 nodes: a third of one is no window. */
    const PIECE = 330;
    const after: { held: number; stand: number }[] = [];
    for (let i = 0; i < 2; i++) {
      await cube(win);
      // A press on nothing, so that the button pressed last is not the old window's.
      await win.mouse.click(700, 5);
      // A button the mouse has only just left is kept for its 400 ms way back (ui/buttons/use-console-motion.ts): what is
      // still there seconds later is held.
      const until = Date.now() + 10_000;
      let now = await kept();
      while (nowhere(now) - nowhere(before) >= PIECE && Date.now() < until) now = await kept();
      after.push(now);
      // To see what holds them, before the next work done lets go: A31_HEAP=<file>.
      const heap = process.env['A31_HEAP'];
      if (heap && i === 0) await pageHeap(app, win, heap);
      await dust(win);
    }
    const words = [before, ...after].map(
      ({ held, stand }) => `${String(held)} held, ${String(stand)} in the window`,
    );
    console.log(`x3 old window: ${words[0] ?? ''}; after Simple Mode and back ${words.slice(1).join('; ')}`);
    expect(
      Math.max(...after.map(nowhere)) - nowhere(before),
      'nodes kept of the window that went',
    ).toBeLessThan(PIECE);
  } finally {
    await app.close();
  }
});
