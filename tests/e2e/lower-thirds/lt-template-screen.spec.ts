import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { TEMPLATE_DESIGNS_29 } from '../../../src/shared/lower-thirds/templates/lower-third-template-data';
import { lowerThirdInputSchema } from '../../../src/shared/lower-thirds/lower-thirds';
import { resolveLowerThirdTier } from '../../../src/shared/lower-thirds/lifecycle/lower-third-tier';
import type { PageGlobals } from '../helpers/helpers';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { setMovement } from '../helpers/shows/placeholder-slides';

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
      const fade = root.querySelector<HTMLElement>('[data-lt-authored-scene] > div')?.style.opacity ?? '';
      seen.push(`${root.dataset['ltTemplatePhase'] ?? ''}:${fade}:${parts.join('|')}`);
    }
    return seen;
  }, ms);

const inputOf = (design: (typeof TEMPLATE_DESIGNS_29)[number], id: string) => ({
  ...lowerThirdInputSchema.parse({
    ...design.template.input,
    lines: ['Placeholder name', 'Placeholder role'],
    where: 'hall',
  }),
  id,
});

test('an alpha.29 template comes in frame by frame on a screen, settles, and goes out (a Pro or Max one moves its parts; a Standard one comes in whole)', async () => {
  test.setTimeout(180_000);
  const moving = TEMPLATE_DESIGNS_29.find(
    (d) =>
      d.template.input.animation.startsWith('lt29-motion-') &&
      resolveLowerThirdTier(d.template.input).tier !== 'standard',
  );
  const standard = TEMPLATE_DESIGNS_29.find(
    (d) => resolveLowerThirdTier(d.template.input).tier === 'standard',
  );
  if (!moving || !standard) throw new Error('Expected a moving Pro or Max template and a Standard one');
  // Its parts move only in a Pro or Max template in a Bold room; a Standard one, or any in a Calm room, comes in whole
  // (a fade). The screens follow the room's Movement (owner ruling 15 Dec 2026).
  const cases = [
    { design: moving, movement: 'bold', parts: 'move' },
    { design: standard, movement: 'bold', parts: 'still' },
    { design: moving, movement: 'calm', parts: 'still' },
  ] as const;
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await outputReady(out);
    // Once to load the designs (their own chunk), then off.
    await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(moving, 'warm') });
    await expect(out.locator(`[data-lt-template="${moving.id}"]`)).toHaveAttribute(
      'data-lt-template-phase',
      'hold',
    );
    await dispatch(win, { type: 'hideLowerThird' });
    await expect(out.locator('[data-lt-template]')).toHaveCount(0);

    for (const [n, { design, movement, parts }] of cases.entries()) {
      const what = `${design.id}, ${movement}`;
      await setMovement(app, movement);
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', movement);
      await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(design, `shown-${String(n)}`) });
      const coming = await watch(out, 1600);
      const ins = new Set(coming.filter((f) => f.startsWith('in:')));
      expect(ins.size, `${what}: in frames ${coming.slice(0, 4).join(' / ')}`).toBeGreaterThan(2);
      expect(coming.at(-1)?.startsWith('hold:'), `${what}: ${coming.at(-1) ?? ''}`).toBe(true);
      const posed = new Set([...ins].map((f) => f.split(':').slice(2).join(':')));
      if (parts === 'move') expect(posed.size, `${what}: its parts move as it comes in`).toBeGreaterThan(2);
      else expect(posed.size, `${what}: its parts held still, the whole of it fading in`).toBe(1);
      await expect(out.locator(`[data-lt-template="${design.id}"]`)).toContainText('Placeholder name');

      await dispatch(win, { type: 'hideLowerThird' });
      const going = await watch(out, 1600);
      const outs = new Set(going.filter((f) => f.startsWith('out:')));
      expect(outs.size, `${what}: out frames ${going.slice(0, 4).join(' / ')}`).toBeGreaterThan(1);
      expect(going.at(-1), what).toBe('none');
    }
  } finally {
    await app.close();
  }
});
