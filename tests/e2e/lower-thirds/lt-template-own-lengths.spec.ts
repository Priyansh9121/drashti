import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { TEMPLATE_DESIGNS_29 } from '../../../src/shared/lower-thirds/templates/lower-third-template-data';
import { lowerThirdInputSchema } from '../../../src/shared/lower-thirds/lower-thirds';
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
 * A Pro alpha.29 template saved with another animation, on a real screen (SC-RVSEAM finding 9): its in and out last
 * its own plan's lengths. The screen took the saved animation's: a quick one (300 ms) cut its 760 ms in short and
 * jumped it to its hold; a slow one (3033 ms in, 2123 ms out) held it at its end pose, and kept it out long after its
 * scene had gone. Frame times are the output page's own, from its first frame of each phase, so the bounds are wide:
 * every case they tell apart is hundreds of milliseconds away. Placeholder words only.
 */
const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** Each frame for this long: its time (ms) and the template's screen phase, or none. */
const watch = (out: Page, ms: number) =>
  out.evaluate(async (span) => {
    const seen: [number, string][] = [];
    const end = performance.now() + span;
    while (performance.now() < end) {
      const at = await new Promise<number>((go) => requestAnimationFrame(go));
      const root = document.querySelector<HTMLElement>('[data-lt-template]');
      seen.push([at, root ? (root.dataset['ltPhase'] ?? '') : 'none']);
    }
    return seen;
  }, ms);

/** The same, watching already as the command goes: on a busy computer the in can be over before a later watch starts. */
const watchOver = async (out: Page, win: Page, command: unknown, ms: number) => {
  const watching = watch(out, ms);
  await dispatch(win, command);
  return watching;
};

/** How long a phase was drawn: from its first frame to the first frame after it of the next phase. */
const lasted = (seen: [number, string][], phase: string, next: string) => {
  const from = seen.find(([, p]) => p === phase)?.[0];
  const to = seen.find(([at, p]) => from !== undefined && at > from && p === next)?.[0];
  return from === undefined || to === undefined ? null : to - from;
};

const inputOf = (design: (typeof TEMPLATE_DESIGNS_29)[number], id: string, animation?: string) => ({
  ...lowerThirdInputSchema.parse({
    ...design.template.input,
    ...(animation === undefined ? {} : { animation, outAnimation: animation }),
    lines: ['Placeholder name', 'Placeholder role'],
    where: 'hall',
  }),
  id,
});

test('a Pro template saved with another animation comes in and goes out at its own lengths', async () => {
  test.setTimeout(180_000);
  const design = TEMPLATE_DESIGNS_29.find((d) => d.template.tier === 'pro');
  if (!design) throw new Error('Expected a Pro template');
  const own = { in: design.motion.plan.in.ms, out: design.motion.plan.out.ms };
  expect(own).toEqual({ in: 760, out: 460 });
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await outputReady(out);
    await setMovement(app, 'bold');
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
    // Once as designed, to load the designs (their own chunk), then off.
    await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(design, 'warm') });
    await expect(out.locator(`[data-lt-template="${design.id}"]`)).toHaveAttribute('data-lt-phase', 'still');
    await dispatch(win, { type: 'hideLowerThird' });
    await expect(out.locator('[data-lt-template]')).toHaveCount(0);

    // Quick: its in is not cut to the animation's 300 ms. Its out's end is not timed here (a quick out under load).
    const quick = await watchOver(
      out,
      win,
      { type: 'showLowerThird', lowerThird: inputOf(design, 'quick', 'fade-quick') },
      2000,
    );
    const quickIn = lasted(quick, 'in', 'still');
    expect(quickIn, `fade-quick: its in (${quick.map(([, p]) => p).join(' ')})`).not.toBeNull();
    // Cut, it lasts at most the animation's 300 ms; its own is 760 ms, less the wait for the first frame drawn.
    expect(quickIn, 'fade-quick: its in, not cut to 300 ms').toBeGreaterThan(450);
    await dispatch(win, { type: 'hideLowerThird' });
    await expect(out.locator('[data-lt-template]')).toHaveCount(0);

    // Slow: its in and its out end at its own 760 and 460 ms, not the animation's 3033 and 2123.
    const slow = await watchOver(
      out,
      win,
      { type: 'showLowerThird', lowerThird: inputOf(design, 'slow', 'letter-type-band-fade-slow') },
      4000,
    );
    const slowIn = lasted(slow, 'in', 'still');
    expect(slowIn, `slow: its in (${slow.map(([, p]) => p).join(' ')})`).not.toBeNull();
    expect(slowIn, 'slow: its in ends at its own length').toBeLessThan(own.in + 500);
    const going = await watchOver(out, win, { type: 'hideLowerThird' }, 3000);
    const slowOut = lasted(going, 'out', 'none');
    expect(slowOut, `slow: its out (${going.map(([, p]) => p).join(' ')})`).not.toBeNull();
    expect(slowOut, 'slow: its out ends at its own length').toBeLessThan(own.out + 500);
  } finally {
    await app.close();
  }
});
