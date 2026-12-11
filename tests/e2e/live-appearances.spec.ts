import { expect, test, type Page } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import { holdStill, launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';

const state = (win: Page) => win.locator('html').getAttribute('data-live-surfaces');
const moving = (win: Page) =>
  win.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a instanceof CSSAnimation && a.animationName === 'live-surface-drift')
      .map((a) => ({ state: a.playState, frames: (a.effect as KeyframeEffect).getKeyframes() })),
  );

test('White has one exact ground, header and panels, a light cream #f3eee3 (alpha.28; the owner on the warm white #fbf8f1: “this is tooo white”; #FFFFFF before), with no live decoration', async () => {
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
      await expect(win.locator(part)).toHaveCSS('background-color', 'rgb(243, 238, 227)');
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
    const controls = () =>
      win.locator('[data-show-control]:visible').evaluateAll((els) =>
        els.map((control) => {
          const ancestors: string[][] = [];
          for (let node: Element | null = control; node; node = node.parentElement) {
            const style = getComputedStyle(node);
            ancestors.push([style.transform, style.opacity, style.translate, style.scale, style.rotate]);
          }
          return { id: control.getAttribute('data-testid'), ancestors };
        }),
      );
    const before = await controls();
    expect(before.length).toBeGreaterThan(0);
    // Disabled controls may be dim at rest. Every opacity and transform must stay exactly as it was.
    await holdStill(
      async () => JSON.stringify(await controls()) === JSON.stringify(before),
      1500,
      'every show control and ancestor holds its exact appearance during moving light',
    );
    const animationsOnControls = await win.evaluate(() =>
      [...document.querySelectorAll('[data-show-control]')].flatMap((control) => {
        const found: string[] = [];
        for (let node: Element | null = control; node; node = node.parentElement)
          for (const a of node.getAnimations())
            if (!(
              a instanceof CSSAnimation &&
              a.animationName === 'live-surface-drift' &&
              getComputedStyle(node).animationName === 'none'
            ))
              found.push(node.tagName);
        return found;
      }),
    );
    expect(animationsOnControls).toEqual([]);
    // The middle's light moved from the column itself to its direct main (live-surfaces.css; CI run 46805865714): it
    // is drawn there, as pointer-free decoration below the content on one running timeline, and the column's own
    // ::after draws nothing and has no timeline, so the middle never has two lights.
    const middle = await win.getByTestId('column-middle').evaluate((column) => {
      const host = column.querySelector(':scope > main');
      const light = host ? getComputedStyle(host, '::after') : null;
      const old = getComputedStyle(column, '::after');
      const timelines = (target: Element | null) =>
        document
          .getAnimations()
          .filter(
            (a) =>
              a instanceof CSSAnimation &&
              a.animationName === 'live-surface-drift' &&
              (a.effect as KeyframeEffect | null)?.target === target &&
              (a.effect as KeyframeEffect | null)?.pseudoElement === '::after',
          )
          .map((a) => a.playState);
      return {
        light: light && {
          content: light.content,
          pointerEvents: light.pointerEvents,
          position: light.position,
          zIndex: light.zIndex,
          animationName: light.animationName,
          gradient: light.backgroundImage.includes('gradient('),
        },
        timelines: timelines(host),
        old: { content: old.content, animationName: old.animationName, backgroundImage: old.backgroundImage },
        oldTimelines: timelines(column),
      };
    });
    expect(middle).toEqual({
      light: {
        content: '""',
        pointerEvents: 'none',
        position: 'absolute',
        zIndex: '-1',
        animationName: 'live-surface-drift',
        gradient: true,
      },
      timelines: ['running'],
      old: { content: 'none', animationName: 'none', backgroundImage: 'none' },
      oldTimelines: [],
    });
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

/*
 * Native hide, the moving surfaces really running first (lead ruling 2 Dec 19:20). Run 46820875480 left this test
 * vacuous on both runners. The Windows runner draws without a chip, so nothing moved (`[]`). On the Mac runner the
 * clocks had not started when the window was hidden (`[0,0,0,0,0,0]`), so they held still through any hide. Here the
 * tests' chip switch (warm-up.spec's WITH_A_CHIP) moves the surfaces on both. Every clock must be running and
 * advancing before the hide. Software drawing with no chip is the chipless case above.
 *
 * A paused CSS animation commits its pause only on a drawn frame. Until then it is pending and its time still follows
 * the timeline (448.7 / 929.2 ms on the Mac runner), and a natively hidden window may draw no frame at all: on Windows,
 * 57329 and 81973 waited 20 s for that commit and never saw it, and 76515's third Windows repeat found all six clocks
 * still pending. So the product commits it (alpha.27 P1, src/preload/index.ts): the hide's own appearance call seeks
 * each pending live-surface pause to its own time. This test proves that: at the first reading after the root says
 * hidden, every clock is paused and already committed, past where it ran, and from there every clock holds exactly for
 * 1500 ms (S1: every clock, not only those a frame happened to commit). The clocks are the very animations seen running
 * before the hide (N31): each must still be one of the page's own, with no other added, through the hide and the show.
 */
test('native hide pauses live surfaces even while page visibility stays visible, and show resumes them', async () => {
  const { app } = await launchApp({
    DRASHTI_TEST_APPEARANCE: 'dusk-slate',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-window-visible', 'yes');
    await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
    await expect.poll(() => state(win)).toBe('moving');
    // The steady state this test is about: LIVE's start-up warm-up over (seconds on CI; WarmUp.tsx), so the hide never
    // races its frames. The same wait as deck-cover-pipelines.spec.ts:155.
    await expect.poll(() => win.locator('[data-testid="live-preview"] [data-warm-up]').count()).toBe(0);
    /** Each surface clock: its play state, whether that is still pending, and its time (ms). */
    const clocks = () =>
      win.evaluate(() =>
        document
          .getAnimations()
          .filter((a) => a instanceof CSSAnimation && a.animationName === 'live-surface-drift')
          .map((a) => ({
            state: a.playState,
            pending: a.pending,
            time: typeof a.currentTime === 'number' ? a.currentTime : null,
          })),
      );
    // Every clock running before the hide: committed, past 0, and advancing.
    await expect
      .poll(async () => {
        const now = await clocks();
        return (
          now.length > 0 &&
          now.every((clock) => clock.state === 'running' && !clock.pending && (clock.time ?? 0) > 0)
        );
      })
      .toBe(true);
    // The very animations now running (N31): every later reading is of these objects, not of whatever the page has.
    const surfaces = await win.evaluateHandle(() =>
      document
        .getAnimations()
        .filter(
          (a): a is CSSAnimation => a instanceof CSSAnimation && a.animationName === 'live-surface-drift',
        ),
    );
    /** Those surfaces' clocks, each still the page's own or not, with how many live surfaces the page has now. */
    const same = () =>
      surfaces.evaluate((list) => {
        const now = document.getAnimations();
        return {
          count: now.filter((a) => a instanceof CSSAnimation && a.animationName === 'live-surface-drift')
            .length,
          clocks: list.map((a) => ({
            state: a.playState,
            pending: a.pending,
            time: typeof a.currentTime === 'number' ? a.currentTime : null,
            own: now.includes(a),
          })),
        };
      });
    type Same = Awaited<ReturnType<typeof same>>;
    /** The same surfaces, every one still the page's own and no other added. */
    const intact = (now: Same) =>
      now.clocks.length > 0 && now.count === now.clocks.length && now.clocks.every((clock) => clock.own);
    const times = (now: Same) => now.clocks.map((clock) => clock.time);
    const first = await same();
    expect(intact(first), 'the surfaces seen running are the page’s own').toBe(true);
    const running = times(first);
    await expect
      .poll(async () => {
        const now = await same();
        return (
          intact(now) &&
          now.clocks.every(
            (clock, index) =>
              clock.state === 'running' &&
              clock.time !== null &&
              clock.time > (running[index] ?? Number.POSITIVE_INFINITY),
          )
        );
      })
      .toBe(true);
    // Chromium can report visible after a real native hide. Keep that hard case deterministic.
    await win.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    });
    const window = await app.browserWindow(win);
    await window.evaluate((w: BrowserWindow) => {
      w.hide();
    });
    await expect.poll(() => window.evaluate((w: BrowserWindow) => w.isVisible())).toBe(false);
    await expect(win.locator('html')).toHaveAttribute('data-window-visible', 'no');
    // The first reading after the root says hidden, with no wait for a frame: P1 committed each pause in that same task.
    const hidden = await same();
    const frozen = times(hidden);
    const split = hidden.clocks.map((clock, index) => ({ index, pending: clock.pending, time: clock.time }));
    const committed = split.filter((clock) => !clock.pending);
    const pending = split.filter((clock) => clock.pending);
    console.log('DEPTH_NATIVE native-hide', { running, committed, pending, count: hidden.count });
    expect(intact(hidden), 'the same surfaces, still the page’s own, after the hide').toBe(true);
    expect(pending, 'every pause committed at the hide, with no frame drawn').toEqual([]);
    expect(
      hidden.clocks.every(
        (clock, index) =>
          clock.state === 'paused' &&
          clock.time !== null &&
          clock.time > (running[index] ?? Number.POSITIVE_INFINITY),
      ),
      'every clock paused past where it was seen running',
    ).toBe(true);
    expect(await win.evaluate(() => document.visibilityState)).toBe('visible');
    await expect.poll(() => state(win)).toBe('paused');
    for (const a of await moving(win)) expect(a.state).toBe('paused');
    const stopped = JSON.stringify(frozen);
    await holdStill(
      async () => {
        const now = await same();
        return (
          intact(now) &&
          now.clocks.every((clock) => clock.state === 'paused' && !clock.pending) &&
          JSON.stringify(times(now)) === stopped
        );
      },
      1500,
      'native hide holds every surface clock exactly from the hide, without relying on document visibility',
    );
    await window.evaluate((w: BrowserWindow) => {
      w.show();
    });
    await expect.poll(() => window.evaluate((w: BrowserWindow) => w.isVisible())).toBe(true);
    await expect(win.locator('html')).toHaveAttribute('data-window-visible', 'yes');
    // Where each clock was at show: it must move on from there, as well as from where it was held.
    const shown = times(await same());
    await expect.poll(() => state(win)).toBe('moving');
    const animations = await moving(win);
    expect(animations.length).toBeGreaterThan(0);
    expect(animations.every((a) => a.state === 'running')).toBe(true);
    // Resumed: the same surfaces, every clock running again, on from where it was held and from where it was at show.
    await expect
      .poll(async () => {
        const now = await same();
        return (
          intact(now) &&
          now.clocks.every(
            (clock, index) =>
              clock.state === 'running' &&
              !clock.pending &&
              clock.time !== null &&
              clock.time > (frozen[index] ?? Number.POSITIVE_INFINITY) &&
              clock.time > (shown[index] ?? Number.POSITIVE_INFINITY),
          )
        );
      })
      .toBe(true);
    await surfaces.dispose();
    await win.evaluate(() => {
      Reflect.deleteProperty(document, 'visibilityState');
    });
    await window.dispose();
  } finally {
    await app.close();
  }
});
