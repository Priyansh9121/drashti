import { expect, test } from '@playwright/test';
import type { PageGlobals } from './helpers';
import { launchMotionApp, OPERATOR_OWNER, owner } from './ui29-operator-motion-native';

/*
 * alpha.31: LIVE's red dot breathes three times after the show changed, then rests. It breathed for as long as anything
 * was live, and that alone had the screen drawn 60 times a second through a whole sabha. In Palace Sunrise, whose own
 * light moves all the while, so only the dot's breath is read. Placeholder presentations only.
 */
const BREATH_MS = 2600;

interface Breathing {
  /** When the dot began and stopped breathing, each time, by the page's clock. */
  runs: { from: number; to: number | null }[];
  now: number;
}
type BreathWindow = typeof globalThis & { breathing31?: Breathing };

test('LIVE’s dot breathes three times after a change and then rests, until the next change', async () => {
  test.setTimeout(90_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    const presentation = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      await d.appearance.choose('s75');
      return (await d.library.listPresentations()).find((p) => p.slideCount > 2)?.id ?? '';
    });
    await expect(win.locator('html')).toHaveAttribute('data-look-motion', /light/u);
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

    // Every frame from here on: whether the dot is breathing.
    await win.evaluate((key) => {
      const w = globalThis as BreathWindow;
      const seen: Breathing = (w.breathing31 = { runs: [], now: performance.now() });
      const read = Reflect.get(document.documentElement, Symbol.for(key)) as () => { activeAmbient: number };
      const look = () => {
        seen.now = performance.now();
        const last = seen.runs.at(-1);
        const breathes = read().activeAmbient > 0;
        if (breathes && (!last || last.to !== null)) seen.runs.push({ from: seen.now, to: null });
        else if (!breathes && last?.to === null) last.to = seen.now;
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }, OPERATOR_OWNER);
    const breathing = () => win.evaluate(() => (globalThis as BreathWindow).breathing31 ?? null);

    for (const change of [1, 2]) {
      await win.getByTestId('show-next').click();
      await expect
        .poll(async () => (await breathing())?.runs.length, 'the dot begins to breathe')
        .toBe(change);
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
      // It rests for as long as another breath would take, looked at in every frame, with nothing of it left running.
      await expect
        .poll(
          async () => {
            const seen = await breathing();
            return (seen?.now ?? 0) - (seen?.runs.at(-1)?.to ?? Infinity);
          },
          { timeout: 4 * BREATH_MS },
        )
        .toBeGreaterThan(BREATH_MS);
      expect((await breathing())?.runs, 'it rests').toHaveLength(change);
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
    }
  } finally {
    await app.close();
  }
});
