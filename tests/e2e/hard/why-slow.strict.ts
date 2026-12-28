import { expect, test, type Page } from '@playwright/test';
import {
  launchApp,
  letTimePass,
  openLibrary,
  closeLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';

/*
 * What still moves after a press, and until when (alpha.32): each movement with an end, from when to when after the press,
 * on which part and of which properties, as on a computer whose larger movements are shortened.
 */
type Moves = typeof globalThis & {
  moves32?: { pressed: number; seen: Map<string, [number, number]>; on: boolean };
};

const watch = (win: Page) =>
  win.evaluate(() => {
    const own = { pressed: 0, seen: new Map<string, [number, number]>(), on: true };
    (globalThis as Moves).moves32 = own;
    addEventListener('pointerdown', () => (own.pressed ||= performance.now()), { capture: true, once: true });
    const named = (node: Element | null): string => {
      const said: string[] = [];
      for (let at = node; at && said.length < 3; at = at.parentElement) {
        const marks = [...at.attributes].filter((a) => a.name.startsWith('data-')).slice(0, 3);
        if (marks.length > 0) said.push(marks.map((a) => `${a.name}=${a.value.slice(0, 18)}`).join(' '));
      }
      return `${node?.tagName ?? '?'} ${said.join(' < ')}`;
    };
    const step = () => {
      if (!own.on) return;
      const now = performance.now() - own.pressed;
      if (own.pressed > 0) {
        for (const a of document.getAnimations()) {
          const { endTime } = a.effect?.getComputedTiming() ?? {};
          if (a.playState !== 'running' || !Number.isFinite(Number(endTime))) continue;
          const effect = a.effect as KeyframeEffect;
          const { animationName, transitionProperty } = a as Partial<CSSAnimation & CSSTransition>;
          const props = Object.keys(effect.getKeyframes()[0] ?? {}).filter(
            (k) => !/offset|easing|composite/iu.test(k),
          );
          const what = `${animationName ?? transitionProperty ?? props.join('+')} of ${String(Math.round(Number(endTime)))} | ${named(effect.target)}${effect.pseudoElement ?? ''}`;
          own.seen.set(what, [own.seen.get(what)?.[0] ?? now, now]);
        }
        for (const piece of document.querySelectorAll<HTMLElement>('[data-showpiece]')) {
          const what = `showpiece ${piece.dataset['showpiece'] ?? ''}`;
          own.seen.set(what, [own.seen.get(what)?.[0] ?? now, now]);
        }
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

test('what moves after each press', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_TEST_BRISK: '1',
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.emulateMedia({ reducedMotion: 'no-preference' });
  await setUpScreen(win, 'Main Hall', 0);
  await outputReady(await outputPage(app));
  await letTimePass(win, 10_000, 'the start is over');
  console.log(await win.evaluate(() => JSON.stringify(document.documentElement.dataset)));
  const act = async (what: string, go: () => Promise<unknown>) => {
    await watch(win);
    await go();
    await letTimePass(win, 2500, 'what it began');
    const lines = await win.evaluate(() => {
      const own = (globalThis as Moves).moves32;
      if (!own) return [];
      own.on = false;
      return [...own.seen]
        .sort((a, b) => b[1][1] - a[1][1])
        .slice(0, 14)
        .map(([name, [from, to]]) => `${String(Math.round(from))}-${String(Math.round(to))} ${name}`);
    });
    console.log(`## ${what}\n   ${lines.join('\n   ')}`);
  };
  for (const tool of ['timers', 'messages', 'lower-thirds', 'audio', 'timers']) {
    await act(tool, () => win.getByTestId(`tool-rail-${tool}`).first().click());
    await win.mouse.move(700, 420);
  }
  await act('Library', () => openLibrary(win));
  await closeLibrary(win);
  await letTimePass(win, 1000, 'the Library is gone');
  const turn = () => win.locator('.console-mode-group').getByRole('button').first().dblclick();
  await act('to Simple', turn);
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await act('to Pro', turn);
  await expect(win.getByTestId('simple-mode')).toHaveCount(0);
  const at = win.getByTestId('day-switch').first().getByRole('radio', { name: 'Sunrise', exact: true });
  await win.getByTestId('day-key').first().click();
  await at.hover();
  await letTimePass(win, 1200, 'the switch is open, the hand on it');
  await act('colour', () => at.click({ timeout: 10_000 }));
  await app.close();
});
