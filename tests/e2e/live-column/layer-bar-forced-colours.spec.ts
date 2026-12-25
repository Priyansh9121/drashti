import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';

test('raw disabled LayerBar controls keep full opacity and system colours in forced colours', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.emulateMedia({ forcedColors: 'active' });
    const bar = win.getByTestId('layer-bar');
    await expect(bar).toBeVisible();
    const disabled = bar.locator('button:disabled');
    await expect(disabled).toHaveCount(5);
    const read = await disabled.evaluateAll((buttons) => {
      const probe = document.createElement('span');
      probe.style.forcedColorAdjust = 'none';
      document.body.append(probe);
      const palette = ['CanvasText', 'ButtonText', 'GrayText'].map((colour) => {
        probe.style.color = colour;
        return getComputedStyle(probe).color;
      });
      probe.remove();
      return {
        palette,
        controls: buttons.map((button) => {
          const styles = getComputedStyle(button);
          const ancestors: number[] = [];
          for (let at: Element | null = button; at; at = at.parentElement)
            ancestors.push(Number(getComputedStyle(at).opacity));
          return {
            name: button.getAttribute('aria-label') ?? button.textContent.trim(),
            opacity: Number(styles.opacity),
            effectiveOpacity: ancestors.reduce((a, b) => a * b, 1),
            colour: styles.color,
          };
        }),
      };
    });
    for (const control of read.controls) {
      expect(control.opacity, control.name).toBe(1);
      expect(control.effectiveOpacity, control.name).toBe(1);
      expect(read.palette, control.name).toContain(control.colour);
    }
  } finally {
    await app.close();
  }
});
