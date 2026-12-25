import { expect, type Page } from '@playwright/test';

/*
 * What moves in a page (alpha.31): for the tests which say that with reduced motion nothing does. Such a test starts the
 * app lively, as a new install starts (the tests' own start is calm, helpers.ts), and sees it move with this first: a
 * watch that never saw anything says nothing by its silence.
 */

/**
 * The page is one that may move all it can: lively, and on a graphics chip, which every Lively rule asks for too
 * (app.css). The tests' app has neither unless it is started with DRASHTI_TEST_MOTION_AT_START: 'lively' and
 * DRASHTI_TEST_GPU_COMPOSITING: 'enabled'.
 */
export async function livelyOnAChip(page: Page): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-interface-motion', 'lively');
  await expect(page.locator('html')).toHaveAttribute('data-chip', 'yes');
}

type Watched = typeof globalThis & { a31Movement?: Set<string> };

/**
 * From now on, at every frame and as each starts: every animation that runs in `inside` (the whole page) and not in
 * `but`, a script's, CSS's or a transition's; one of no length and the start's own unseen warm-ups are left out. What is
 * given reads what ran since it was last read, each once: `<what holds it>: <what of it> <ms>`.
 */
export async function watchMovement(
  page: Page,
  { inside = 'html', but = [] }: { inside?: string; but?: string[] } = {},
): Promise<() => Promise<string[]>> {
  const where = {
    inside,
    outside: ['[data-warm-up]', '[data-chip-warm-up]', '[data-warm-ui-drawing]', ...but].join(', '),
  };
  await page.evaluate(({ inside, outside }) => {
    const g = globalThis as Watched;
    if (g.a31Movement) throw new Error('This page is watched already.');
    const ran = (g.a31Movement = new Set<string>());
    const look = () => {
      for (const animation of document.getAnimations()) {
        const { effect } = animation;
        if (animation.playState !== 'running' || !(effect instanceof KeyframeEffect)) continue;
        const { duration, iterations } = effect.getComputedTiming();
        if (Number(duration) <= 1 && iterations !== Infinity) continue;
        const { target } = effect;
        if (!target?.closest(inside) || target.closest(outside)) continue;
        const host = target.closest('[data-testid], [role="menu"], [role="dialog"], button') ?? target;
        const name =
          host.getAttribute('data-testid') ??
          host.getAttribute('aria-label') ??
          host.getAttribute('role') ??
          (host.textContent.trim().slice(0, 24) || host.localName);
        const what = new Set(effect.getKeyframes().flatMap((frame) => Object.keys(frame)));
        for (const key of ['offset', 'computedOffset', 'easing', 'composite']) what.delete(key);
        ran.add(
          `${name}${effect.pseudoElement ?? ''}: ${[...what].sort().join(' and ')} ${String(duration)}`,
        );
      }
    };
    const everyFrame = () => {
      look();
      requestAnimationFrame(everyFrame);
    };
    everyFrame();
    document.addEventListener('transitionrun', look, true);
    document.addEventListener('animationstart', look, true);
    const own = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')?.value as Element['animate'];
    Element.prototype.animate = function (this: Element, frames, options) {
      const animation = own.call(this, frames, options);
      look();
      return animation;
    };
  }, where);
  return () =>
    page.evaluate(() => {
      const ran = (globalThis as Watched).a31Movement;
      if (!ran) throw new Error('Nobody watches this page: it was loaded again.');
      const all = [...ran];
      ran.clear();
      return all;
    });
}
