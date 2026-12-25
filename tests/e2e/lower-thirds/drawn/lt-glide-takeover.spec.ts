import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  lowerThirdInputSchema,
} from '../../../../src/shared/lower-thirds/lower-thirds';
import type { PageGlobals } from '../../helpers/helpers';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../../helpers/helpers';
import { engineState, holdClock, setMovement } from '../../helpers/shows/placeholder-slides';

/*
 * sc-ltv2 (sweep A106 / A127, D3): a lower third taken over while it glides up out of the standard band's way. The
 * incoming item draws its own takeover from ctx.from, the outgoing band as it is DRAWN (its glide included), not
 * where it is laid out. name-first poses its native panel onto the outgoing band at the takeover's first frame, so on
 * the screen its panel must stand exactly on the outgoing panel as drawn.
 *
 * The negative control is in the same run: the outgoing band's laid-out place differs from its drawn place by the
 * glide (measured, and required to be far more than the tolerance), so a ctx.from without the glide would put the
 * incoming panel on the laid-out place and fail the check by that much.
 */

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);
const inputOf = (id: string) => ({
  ...lowerThirdInputSchema.parse({
    lines: ['Placeholder name', 'Placeholder role'],
    look: DEFAULT_LOWER_THIRD_LOOK,
    where: 'hall',
    animation: 'name-first',
  }),
  id,
});

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}
/** Screen rects (CSS px) of the outgoing and the incoming panel as drawn, and the outgoing picture's glide. */
const placesOn = (output: Page) =>
  output.evaluate(() => {
    const box = (e: Element | null | undefined) => {
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { top: r.top, left: r.left, width: r.width, height: r.height };
    };
    const role = (r: string) => document.querySelector(`[data-lt-replacement-role="${r}"]`);
    return {
      fromDrawn: box(role('from')?.querySelector('[data-lt-design-panel]')),
      toDrawn: box(role('to')?.querySelector('[data-lt-design-panel]')),
      /** The glide the outgoing picture says it drew (canvas px). */
      glide: Number(role('from')?.getAttribute('data-lt-replacement-glide') ?? 'NaN'),
      /** CSS px per canvas px (the scene drawn to the window). */
      scale: (() => {
        const scene = document.querySelector<HTMLElement>('[data-testid="scene"]');
        return scene ? scene.getBoundingClientRect().height / scene.offsetHeight : NaN;
      })(),
    };
  });

const TOLERANCE = 1.5;
const near = (a: Box, b: Box) =>
  Math.max(
    Math.abs(a.top - b.top),
    Math.abs(a.left - b.left),
    Math.abs(a.width - b.width),
    Math.abs(a.height - b.height),
  );

test('a takeover while the lower third glides up starts on the outgoing band as drawn, not as laid out (D3)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const output = await outputPage(app);
    await outputReady(output);
    await setMovement(app, 'bold');
    await expect(output.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
    await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf('glide-a') });
    await expect(output.getByTestId('lower-third-layer')).toHaveAttribute('data-lt-phase', 'still', {
      timeout: 10_000,
    });
    // The screens' clock held; the band goes up and B is taken at once, while A has hardly begun its glide. Both are
    // sent together, never B after the band's reply: Main applies them in order as they come (runEngineCommand), so the
    // band's time up and B's take are apart by Main's own work alone. Main stamps both on the real clock, and the glide
    // is a quarter of a second eased out, most of it gone in its first 50 ms: a reply's round trip to this window and
    // back (GA29i, Windows at below-normal priority) could leave less of it than the negative control needs.
    await holdClock(app, Date.now());
    await win.evaluate(async (lowerThird) => {
      const engine = (globalThis as PageGlobals).drashti.engine;
      await Promise.all([
        engine.dispatch({
          type: 'showMessage',
          message: { id: 'glide-band', text: 'Placeholder message' },
        } as never),
        engine.dispatch({ type: 'showLowerThird', lowerThird } as never),
      ]);
    }, inputOf('glide-b'));
    const state = await engineState(win);
    const bandUp = state.layers.messages.find((m) => m.id === 'glide-band')?.shownAt;
    const takenAt = state.lowerThirdTakeover?.at;
    const evidence = `GLIDE-D3 ${JSON.stringify({ bandUp, takenAt, gapMs: (takenAt ?? NaN) - (bandUp ?? NaN) })}`;
    console.info(evidence);
    if (bandUp === undefined || takenAt === undefined) throw new Error('no band or no takeover');
    // Still a real check (the lead, 17 Dec): over 80 ms apart, too little of the glide is left on air for the negative
    // control below, so the run fails here with the line above, never passes on a check that cannot tell.
    expect(takenAt - bandUp, `band up and B taken too far apart: ${evidence}`).toBeLessThanOrEqual(80);
    expect(takenAt - bandUp, 'B taken early in the glide').toBeLessThan(150);
    // The takeover's first frame, on the screens' clock.
    await holdClock(app, takenAt);
    await expect(output.locator('[data-lt-replacement-role="to"]')).toHaveCount(1);
    // Drawn at the held time: the outgoing picture says the glide it drew there.
    await expect.poll(async () => (await placesOn(output)).glide).toBeGreaterThan(0);
    await expect
      .poll(async () => {
        const seen = await placesOn(output);
        return seen.toDrawn && seen.fromDrawn ? near(seen.toDrawn, seen.fromDrawn) : Infinity;
      })
      .toBeLessThanOrEqual(TOLERANCE);
    const at = await placesOn(output);
    // The evidence (the lead, 17 Dec): the gap, the glide (canvas px and on the screen), its scale, and how far the
    // incoming panel stands from the outgoing band as drawn.
    console.info(
      `GLIDE-D3 ${JSON.stringify({
        gapMs: takenAt - bandUp,
        glideOnScreen: at.glide * at.scale,
        distance: at.fromDrawn && at.toDrawn ? near(at.toDrawn, at.fromDrawn) : null,
        ...at,
      })}`,
    );
    if (!at.fromDrawn || !at.toDrawn) throw new Error('a picture is missing');
    // The glide on air: the outgoing band drawn well below where it is laid out (the negative control's size).
    const glide = at.glide * at.scale;
    expect(glide, `the outgoing band's glide (${JSON.stringify(at)})`).toBeGreaterThan(10 * TOLERANCE);
    // The check: the incoming panel stands on the outgoing panel as drawn...
    expect(near(at.toDrawn, at.fromDrawn), `on the drawn band (${JSON.stringify(at)})`).toBeLessThanOrEqual(
      TOLERANCE,
    );
    // ...and the negative control: not on its laid-out place (a ctx.from without the glide would put it there).
    const laidOut = { ...at.fromDrawn, top: at.fromDrawn.top - glide };
    expect(near(at.toDrawn, laidOut), 'off the laid-out place by the glide').toBeGreaterThan(10 * TOLERANCE);
    await holdClock(app, null);
  } finally {
    await app.close();
  }
});
