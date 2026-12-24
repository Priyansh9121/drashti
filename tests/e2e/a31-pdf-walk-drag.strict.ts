import { expect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openGeneratedPdf, usePdfTools } from './pdf-tools-fixtures';

/* Which event ends a drag of the crop's corner early: every pointer event the box hears, kept as it comes. */
const OUT = process.env['A31_PDF_OUT'] ?? 'test-results';
const TIMES = Number(process.env['A31_DRAGS'] ?? '60');

test('the crop’s corner goes with the hand to the end, however slow the window is', async () => {
  test.setTimeout(400_000);
  const s = await openGeneratedPdf();
  try {
    await usePdfTools(s.ed);
    const cdp = await s.ed.context().newCDPSession(s.ed);
    await s.ed.evaluate(() => {
      const kept: string[] = [];
      (globalThis as unknown as { __drag: string[] }).__drag = kept;
      const kinds =
        'pointerdown pointermove pointerup pointercancel gotpointercapture lostpointercapture dragstart selectstart blur focusin contextmenu';
      for (const kind of kinds.split(' '))
        window.addEventListener(
          kind,
          (e) => {
            const p = e as PointerEvent;
            const at =
              e.target instanceof HTMLElement ? (e.target.dataset['edge'] ?? e.target.tagName) : 'window';
            kept.push(
              `${String(Math.round(performance.now()))} ${kind} on ${at} b=${String(p.buttons)} ${String(p.clientX)},${String(p.clientY)} trusted=${String(e.isTrusted)}`,
            );
          },
          true,
        );
    });
    const lost: string[] = [];
    for (let n = 0; n < TIMES; n++) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: n % 3 === 0 ? 1 : n % 3 === 1 ? 4 : 12 });
      await s.ed.getByRole('button', { name: 'Crop page…', exact: true }).click();
      const dialog = s.ed.getByTestId('pdf-crop-dialog');
      const box = dialog.getByTestId('pdf-crop-box');
      const whole = await box.boundingBox();
      const corner = await box.locator('[data-edge="se"]').boundingBox();
      if (!whole || !corner) throw new Error('no crop box');
      await s.ed.evaluate(() => (globalThis as unknown as { __drag: string[] }).__drag.splice(0));
      const from = { x: corner.x + corner.width / 2, y: corner.y + corner.height / 2 };
      await s.ed.mouse.move(from.x, from.y);
      await s.ed.mouse.down();
      await s.ed.mouse.move(from.x - whole.width / 2, from.y - whole.height / 2, { steps: 10 });
      await s.ed.mouse.up();
      await s.ed.waitForTimeout(150);
      const says = (await dialog.getByTestId('crop-readout').textContent()) ?? '';
      const heard = await s.ed.evaluate(() =>
        (globalThis as unknown as { __drag: string[] }).__drag.join('\n'),
      );
      const ok = /right (4[5-9]|5[0-5])%/u.test(says);
      console.log(`drag ${String(n + 1)} ${ok ? 'whole' : 'LOST'}: ${says}`);
      if (!ok || n === 0) lost.push(`drag ${String(n + 1)}: ${says}\n${heard}`);
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(dialog).toHaveCount(0);
    }
    writeFileSync(join(OUT, 'drags.txt'), lost.join('\n\n'));
    expect(lost.length - 1, lost.slice(1).join('\n\n')).toBeLessThanOrEqual(0);
  } finally {
    await s.app.close();
  }
});
