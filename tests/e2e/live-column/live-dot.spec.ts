import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { launchMotionApp, OPERATOR_OWNER, owner } from '../helpers/operator-motion-native';

/*
 * alpha.31: LIVE's red dot breathes three times as something goes live, then rests; one slide after another starts it no
 * more. It breathed for as long as anything was live, and that alone had the screen drawn 60 times a second through a
 * whole sabha. In Palace Sunrise, the colour with the most light. Placeholder presentations only.
 */
const BREATH_MS = 2600;

interface Breathing {
  /** When the dot began and stopped breathing, each time, by the page's clock. */
  runs: { from: number; to: number | null }[];
  now: number;
}
type BreathWindow = typeof globalThis & { breathing31?: Breathing };

test('LIVE’s dot breathes three times as something goes live and then rests, whatever slide follows', async () => {
  test.setTimeout(90_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    const presentation = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      await d.appearance.choose('s75');
      return (await d.library.listPresentations()).find((p) => p.slideCount > 2)?.id ?? '';
    });
    await expect(win.locator('html')).toHaveAttribute('data-look-motion', /light/u);
    // Every frame from here on: whether the dot is breathing.
    await win.evaluate((key) => {
      const w = globalThis as BreathWindow;
      const seen: Breathing = (w.breathing31 = { runs: [], now: performance.now() });
      const read = Reflect.get(document.documentElement, Symbol.for(key)) as () => { activeAmbient: number };
      const look = () => {
        seen.now = performance.now();
        const last = seen.runs.at(-1);
        const breathes = read().activeAmbient > 0;
        if (breathes && last?.to !== null) seen.runs.push({ from: seen.now, to: null });
        else if (!breathes && last?.to === null) last.to = seen.now;
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }, OPERATOR_OWNER);
    const breathing = () => win.evaluate(() => (globalThis as BreathWindow).breathing31 ?? null);

    /** Frames go by, each looked at, for as long as the quiet after a change and one breath more. */
    const lookedOn = async () => {
      const from = (await breathing())?.now ?? Infinity;
      await expect
        .poll(async () => ((await breathing())?.now ?? 0) - from, { timeout: 6 * BREATH_MS })
        .toBeGreaterThan(800 + BREATH_MS);
    };

    for (const time of [1, 2]) {
      // It goes live by the mouse.
      await win.locator('#live-preview-title').click();
      expect(
        await win.evaluate(
          (id) =>
            (globalThis as PageGlobals).drashti.engine.dispatch({
              type: 'goLive',
              presentationId: id,
              slideIndex: 0,
            }),
          presentation,
        ),
      ).toMatchObject({ ok: true });
      await expect(win.locator('#live-preview-title')).toHaveAttribute('data-lit', 'true');
      await expect.poll(async () => (await breathing())?.runs.length, 'the dot begins to breathe').toBe(time);
      await expect
        .poll(async () => (await breathing())?.runs.at(-1)?.to ?? null, {
          message: 'and comes to rest',
          timeout: 6 * BREATH_MS,
        })
        .not.toBeNull();
      const run = (await breathing())?.runs.at(-1);
      const breaths = ((run?.to ?? 0) - (run?.from ?? 0)) / BREATH_MS;
      expect(breaths, 'three breaths').toBeGreaterThan(2.7);
      expect(breaths, 'three breaths').toBeLessThan(3.3);

      // It rests, looked at in every frame: by itself, and as Next and Back are pressed.
      await lookedOn();
      for (const key of ['show-next', 'show-back']) {
        await win.getByTestId(key).click();
        await expect.poll(async () => (await owner(win)).sinceShow ?? Infinity).toBeLessThan(800);
        await lookedOn();
      }
      expect((await breathing())?.runs, 'it rests').toHaveLength(time);
      expect(await owner(win)).toMatchObject({ activeAmbient: 0 });
      await expect(win.locator('#live-preview-title'), 'still live').toHaveAttribute('data-lit', 'true');
      expect(
        await win
          .locator('#live-preview-title')
          .evaluate(
            (el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
          ),
        'nothing of LIVE’s word or dot is still drawn anew',
      ).toBe(0);
      await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
      await expect(win.locator('#live-preview-title')).not.toHaveAttribute('data-lit', 'true');
    }
  } finally {
    await app.close();
  }
});
