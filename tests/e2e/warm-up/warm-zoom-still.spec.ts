import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';

/*
 * The LIVE picture's warm-up starts no slow zoom (render/warm-up/WarmUp.tsx, render/warm-up/warm-drawing.ts). As Drashti starts, the
 * LIVE picture draws every transition part-way, unseen, its clock paused at one moment; a slide that came on by a slow
 * zoom among them. Its slide layer started that zoom as an animation (a 20 s scale to 1.08) for each such scene,
 * though no slide was shown: since its scenes turn at idle moments (sc-warm E188), up to four of them in the operator
 * window's first second or two, outside any operator motion's paint (ui29-operator-motion-items' guard). Now a
 * warm-up's slide draws its zoom where it is at the clock's moment, as the animation drew it there, and starts none.
 * A test switch keeps the warm-up drawn, to look at.
 */

const HOLD = { DRASHTI_TEST_HOLD_WARM_UP: '1' };
const WITH_A_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };
const LIVE = '[data-testid="live-preview"]';

test('the LIVE picture’s warm-up draws each slow zoom at its moment and starts no zoom in the operator window', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ ...HOLD, ...WITH_A_CHIP });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // All of it turned part-way (held there).
    await expect(win.locator(`${LIVE} [data-warm-up="during"]`)).toHaveCount(1, { timeout: 30_000 });
    const seen = await win.evaluate((live) => {
      const tree = document.querySelector(live)?.querySelector('[data-warm-up]')?.shadowRoot;
      /** Whether an animation is a slow zoom's: a transform ending at the zoom's full size. */
      const zooms = (animations: Animation[]) =>
        animations.filter((a) =>
          a.effect instanceof KeyframeEffect
            ? a.effect.getKeyframes().some((k) => String(k['transform']).startsWith('scale(1.08'))
            : false,
        ).length;
      return {
        scenes: [...(tree?.querySelectorAll('[data-zoom]') ?? [])].map((el) => ({
          scene: el.closest('[data-warm-scene]')?.getAttribute('data-warm-scene') ?? null,
          animations: el.getAnimations().length,
          // What is drawn: the zoom's size at the clock's moment (matrix(s, 0, 0, s, 0, 0)), however it is made.
          transform: getComputedStyle(el).transform,
        })),
        window: zooms(document.getAnimations()),
        warmUp: zooms(tree?.getAnimations() ?? []),
      };
    }, LIVE);
    // The zoom's scenes are drawn (Calm and Bold), each part-way through its zoom, as before; none started.
    expect(seen.scenes.map((s) => s.scene)).toEqual(expect.arrayContaining(['zoom/calm', 'zoom/bold']));
    for (const s of seen.scenes) {
      const size = Number(/^matrix\(([\d.]+),/u.exec(s.transform)?.[1]);
      expect(size, `${String(s.scene)}: drawn part-way through its zoom (${s.transform})`).toBeGreaterThan(1);
      expect(size, `${String(s.scene)}: short of its full size`).toBeLessThan(1.08);
    }
    expect(
      seen.scenes.map((s) => [s.scene, s.animations]),
      'zooms started by the warm-up’s slides',
    ).toEqual(seen.scenes.map((s) => [s.scene, 0]));
    // Nowhere in the operator window: no slide was shown, so no zoom was asked for.
    expect(seen.window, 'slow zooms running in the operator window').toBe(0);
    expect(seen.warmUp, 'slow zooms running in the LIVE picture’s warm-up').toBe(0);
  } finally {
    await app.close();
  }
});
