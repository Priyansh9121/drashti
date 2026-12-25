import { expect, test } from '@playwright/test';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launchApp, letTimePass, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * What the moving light behind an extreme colour costs (appearance/MovingLight.tsx): the processor time of every
 * Drashti process with it moving, with Moving off, and in a colour that has none, a few times each, in turn.
 *   A31_COLOUR=s55   the colour     A31_SECONDS=10   each part     A31_ROUNDS=3
 * /usr/sbin/taskpolicy -b before the command holds the app to the slow cores, as an older computer.
 */
const COLOUR = process.env['A31_COLOUR'] ?? 's55';
const SECONDS = Number(process.env['A31_SECONDS'] ?? '10');
const ROUNDS = Number(process.env['A31_ROUNDS'] ?? '3');

test('what the moving light costs', async () => {
  test.setTimeout(600_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_NO_TEST_SLIDES: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    const busy = () =>
      app.evaluate(({ app: a }) =>
        Object.fromEntries(
          a.getAppMetrics().map((m) => [`${m.type} ${m.name ?? ''} ${m.pid}`, m.cpu.cumulativeCPUUsage ?? 0]),
        ),
      );
    const where = () => win.locator('[data-pool31="1"]').evaluate((n) => (n as HTMLElement).style.transform);
    const parts = ['moving', 'held', 'plain'] as const;
    const lines: Record<string, number[]> = { moving: [], held: [], plain: [] };
    for (let round = 0; round < ROUNDS; round++)
      for (const part of parts) {
        await win.evaluate(
          async ([colour, on]) => {
            const { appearance } = (globalThis as PageGlobals).drashti;
            await appearance.setMoving(on);
            await appearance.choose(colour);
          },
          [part === 'plain' ? 's11' : COLOUR, part === 'moving'] as const,
        );
        await letTimePass(win, 2500, 'the new colour has settled');
        const at = part === 'plain' ? '' : await where();
        const before = await busy();
        await letTimePass(win, SECONDS * 1000, 'the processor time of this part');
        const after = await busy();
        if (part === 'moving') expect(await where(), 'the light moves').not.toBe(at);
        if (part === 'held') expect(await where(), 'the light is held').toBe(at);
        const spent = Object.entries(after).map(([k, v]) => [k, v - (before[k] ?? 0)] as const);
        const total = (spent.reduce((sum, [, v]) => sum + v, 0) / SECONDS) * 100;
        lines[part]?.push(total);
        const top = [...spent].sort((a, b) => b[1] - a[1]).slice(0, 3);
        console.log(
          `${part}: ${total.toFixed(1)}% of one core; ${top.map(([k, v]) => `${k} ${((v / SECONDS) * 100).toFixed(1)}%`).join(', ')}`,
        );
      }
    mkdirSync('test-results', { recursive: true });
    appendFileSync(join('test-results', 'a31-light.jsonl'), `${JSON.stringify({ COLOUR, lines })}\n`);
    console.log(
      Object.entries(lines)
        .map(
          ([k, v]) =>
            `${k}: median ${[...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]?.toFixed(1)}% of one core`,
        )
        .join('\n'),
    );
  } finally {
    await app.close();
  }
});
