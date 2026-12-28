import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { DEFAULT_TIMER_LOOK, TIMER_SHOWS } from '../../../src/shared/messages-and-timers/timer-look';
import { launchApp, letTimePass, openSection, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
/* The gallery's own pictures, as the app draws them, kept as small files. */
const OUT = (process.env['A31_OUT'] ?? 'test-results/x').replace(/[^/]+$/u, 'stills');
test('the gallery kept', async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  const win = await operatorPage(app); await operatorReady(win);
  await win.evaluate(async (look) => { await (globalThis as PageGlobals).drashti.timers.create({ name: 'Placeholder', kind: 'countdown', durationMs: 300_000, targetTime: null, allowsOverrun: false, look } as never); }, DEFAULT_TIMER_LOOK);
  const cdp = await win.context().newCDPSession(win);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 4, mobile: false });
  await openSection(win, 'timers');
  await win.getByTestId('timer-look-open').first().click();
  await expect(win.getByTestId('timer-look').locator('[data-first-look]')).toHaveCount(0, { timeout: 60_000 });
  await letTimePass(win, 1500, 'the last one is drawn');
  mkdirSync(OUT, { recursive: true });
  const said: string[] = [];
  for (const show of TIMER_SHOWS) {
    const { from, url } = await win.evaluate((show) => {
      const its = document.querySelector<HTMLCanvasElement>(`[data-show-picture="${show}"]`);
      if (!its) return { from: 0, url: '' };
      const c = document.createElement('canvas'); c.width = 480; c.height = 270;
      const ctx = c.getContext('2d'); if (!ctx) return { from: 0, url: '' };
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 480, 270); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(its, 0, 0, 480, 270);
      return { from: its.width, url: c.toDataURL('image/webp', 0.86) };
    }, show);
    const file = Buffer.from(url.split(',')[1] ?? '', 'base64');
    writeFileSync(`${OUT}/${show}.webp`, file); said.push(`${show} ${String(from)} ${String(file.length)}`);
  }
  writeFileSync(`${OUT}/said.txt`, said.join('\n'));
  await app.close();
});
