import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { TEMPLATE_DESIGNS_29 } from '../../src/shared/lower-third-template-data-29';
import { lowerThirdInputSchema } from '../../src/shared/lower-thirds';
import type { PageGlobals } from './helpers';
import { launchApp, operatorPage, operatorReady, outputPage, setUpScreen } from './helpers';
import { setMovement } from './placeholder-slides';

/*
 * An alpha.29 template on a real screen (HANDOVER-FINAL-alpha29 §10b, step E): its own authored scene comes in frame
 * by frame on the screens' one frame loop, settles, and goes out. Placeholder words only.
 */
const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** What the screen paints each frame for this long: the template's phase and its painted parts. */
const watch = (out: Page, ms: number) =>
  out.evaluate(async (span) => {
    const seen: string[] = [];
    const end = performance.now() + span;
    while (performance.now() < end) {
      await new Promise((go) => requestAnimationFrame(go));
      const root = document.querySelector<HTMLElement>('[data-lt-template]');
      if (!root) {
        seen.push('none');
        continue;
      }
      const parts = [...root.querySelectorAll<HTMLElement>('[data-lt29-target]')].map((e) =>
        e.getAttribute('style'),
      );
      seen.push(`${root.dataset['ltPhase'] ?? ''}:${parts.join('|')}`);
    }
    return seen;
  }, ms);

test('an alpha.29 template comes in frame by frame on a screen, settles, and goes out', async () => {
  test.setTimeout(180_000);
  const design = TEMPLATE_DESIGNS_29.find((d) => d.template.input.animation.startsWith('lt29-motion-'));
  if (!design) throw new Error('Expected a moving template');
  const input = lowerThirdInputSchema.parse({
    ...design.template.input,
    lines: ['Placeholder name', 'Placeholder role'],
    where: 'hall',
  });
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-fonts', 'ready', { timeout: 20_000 });
    await setMovement(app, 'bold');
    // Once to load the designs (their own chunk), then off.
    await dispatch(win, { type: 'showLowerThird', lowerThird: { ...input, id: 'warm' } });
    await expect(out.locator(`[data-lt-template="${design.id}"]`)).toHaveAttribute('data-lt-phase', 'hold');
    await dispatch(win, { type: 'hideLowerThird' });
    await expect(out.locator('[data-lt-template]')).toHaveCount(0);

    await dispatch(win, { type: 'showLowerThird', lowerThird: { ...input, id: 'shown' } });
    const coming = await watch(out, 1600);
    const ins = new Set(coming.filter((f) => f.startsWith('in:')));
    expect(ins.size, `in frames: ${coming.slice(0, 6).join(' / ')}`).toBeGreaterThan(2);
    expect(coming.at(-1)?.startsWith('hold:'), coming.at(-1)).toBe(true);
    await expect(out.locator(`[data-lt-template="${design.id}"]`)).toContainText('Placeholder name');

    await dispatch(win, { type: 'hideLowerThird' });
    const going = await watch(out, 1600);
    expect(
      going.some((f) => f.startsWith('out:')),
      going.slice(0, 4).join(' / '),
    ).toBe(true);
    expect(going.at(-1)).toBe('none');
  } finally {
    await app.close();
  }
});
