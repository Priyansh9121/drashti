import { expect, test, type Page } from '@playwright/test';
import { holdStill, launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';

const state = (win: Page) => win.locator('html').getAttribute('data-live-surfaces');
const moving = (win: Page) =>
  win.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a instanceof CSSAnimation && a.animationName === 'live-surface-drift')
      .map((a) => ({ state: a.playState, frames: (a.effect as KeyframeEffect).getKeyframes() })),
  );

test('White has exact #FFFFFF ground, header and panels, with no live decoration', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: 'white' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    for (const part of [
      'body',
      '[data-header]',
      '[data-zone="left"]',
      '[data-zone="middle"]',
      '[data-zone="right"]',
      '[data-zone="bar"]',
    ])
      await expect(win.locator(part)).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    expect(await state(win)).toBeNull();
    expect(await moving(win)).toEqual([]);
  } finally {
    await app.close();
  }
});

test('a live appearance lights the ground and panel headings by transform alone, while every show control stays still', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: 'dusk-slate' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-opened', '');
    await expect(win.locator('html')).toHaveAttribute('data-chip', /^(yes|no)$/u);
    if ((await win.locator('html').getAttribute('data-chip')) === 'no') {
      await holdStill(
        async () => (await state(win)) === null && (await moving(win)).length === 0,
        1500,
        'no chip means no moving surfaces',
      );
      return;
    }
    await expect.poll(() => state(win)).toBe('moving');
    await expect.poll(async () => (await moving(win)).length).toBeGreaterThan(0);
    for (const animation of await moving(win)) {
      expect(animation.state).toBe('running');
      for (const frame of animation.frames)
        expect(
          Object.keys(frame).filter(
            (key) => !['offset', 'computedOffset', 'easing', 'composite', 'transform'].includes(key),
          ),
        ).toEqual([]);
    }
    const controls = await win.locator('[data-show-control]:visible').evaluateAll((els) =>
      els.map((el) => {
        const s = getComputedStyle(el);
        return { id: el.getAttribute('data-testid'), transform: s.transform, opacity: s.opacity };
      }),
    );
    expect(controls.length).toBeGreaterThan(0);
    for (const control of controls) {
      expect(control.transform, control.id ?? '').toBe('none');
      expect(control.opacity, control.id ?? '').toBe('1');
    }
    // A full second of actual moving frames, checking the controls and all their ancestors each time.
    await holdStill(
      () =>
        win.evaluate(() =>
          [...document.querySelectorAll('[data-show-control]')].every((control) => {
            for (let node: Element | null = control; node; node = node.parentElement) {
              const s = getComputedStyle(node);
              if (s.transform !== 'none' || s.opacity !== '1') return false;
              if (node.getAnimations().some((a) => !(a.effect as KeyframeEffect | null)?.pseudoElement))
                return false;
            }
            return true;
          }),
        ),
      1500,
      'show controls never move or fade during the live light',
    );
    const middle = win.getByTestId('column-middle');
    expect(await middle.evaluate((el) => getComputedStyle(el, '::before').pointerEvents)).toBe('none');
  } finally {
    await app.close();
  }
});

test('Moving Off, Motion Off, reduced motion, forced colours and no chip suppress the surface animation', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: 'diwali' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-chip', /^(yes|no)$/u);
    const expected = (await win.locator('html').getAttribute('data-chip')) === 'yes' ? 'moving' : null;
    await expect.poll(() => state(win)).toBe(expected);
    const still = async () => {
      await expect.poll(() => state(win)).toBeNull();
      expect(await moving(win)).toEqual([]);
    };
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMoving(false));
    await still();
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMoving(true));
    await expect.poll(() => state(win)).toBe(expected);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off'));
    await still();
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('calm'));
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await still();
    await win.emulateMedia({ reducedMotion: 'no-preference', forcedColors: 'active' });
    await still();
    await win.emulateMedia({ forcedColors: 'none' });
    await expect.poll(() => state(win)).toBe(expected);
  } finally {
    await app.close();
  }
  const chipless = await launchApp({
    DRASHTI_TEST_APPEARANCE: 'dusk-slate',
    DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software',
  });
  try {
    const win = await operatorPage(chipless.app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-chip', 'no');
    await holdStill(
      async () => (await state(win)) === null && (await moving(win)).length === 0,
      1500,
      'software drawing never animates an appearance',
    );
  } finally {
    await chipless.app.close();
  }
});

test('minimising the operator window pauses surface animations and restoring it resumes them', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: 'dusk-slate' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-chip', /^(yes|no)$/u);
    const chip = (await win.locator('html').getAttribute('data-chip')) === 'yes';
    await expect.poll(() => state(win)).toBe(chip ? 'moving' : null);
    const window = await app.browserWindow(win);
    await window.evaluate((w) => w.minimize());
    await expect.poll(() => win.evaluate(() => document.visibilityState)).toBe('hidden');
    await expect.poll(() => state(win)).toBe(chip ? 'paused' : null);
    for (const a of await moving(win)) expect(a.state).toBe('paused');
    await window.evaluate((w) => {
      w.restore();
      w.show();
    });
    await expect.poll(() => win.evaluate(() => document.visibilityState)).toBe('visible');
    await expect.poll(() => state(win)).toBe(chip ? 'moving' : null);
    if (chip) {
      const animations = await moving(win);
      expect(animations.length).toBeGreaterThan(0);
      expect(animations.every((a) => a.state === 'running')).toBe(true);
    }
    await window.dispose();
  } finally {
    await app.close();
  }
});
