import { cssPaint30 } from '../helpers/seeing/css-paint';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { chooseMenuItem, launchApp, openLibrary, operatorPage, operatorReady } from '../helpers/helpers';

/*
 * Show controls change at once (Session 25): Black-out, Logo, the layer clears and the live
 * slide's border take their new colour in the same frame as the screens, never fading. Each is
 * read the moment its class changes (a MutationObserver, which runs before the next frame): a
 * colour fade would still show the old colour there, and list a running transition.
 */

interface Seen {
  colour: string;
  running: number;
}

/**
 * The colour a combination's colour variable gives in the bottom strip (alpha.29: each clear's own edge,
 * `--clear-<slug>-edge`, 6d606bdb4 "Give tools and slide groups semantic colour identities"), as a computed value.
 */
const barVariableColour = (win: Page, variable: string, property: 'backgroundColor' | 'borderTopColor') =>
  win.evaluate(
    ({ variable, property }) => {
      const bar = document.querySelector('[data-testid="layer-bar"]');
      if (!bar) throw new Error('there is no layer bar');
      const probe = document.createElement('div');
      probe.style.border = `1px solid var(${variable})`;
      probe.style.background = `var(${variable})`;
      bar.append(probe);
      const colour = getComputedStyle(probe)[property];
      probe.remove();
      return colour;
    },
    { variable, property },
  );

/** Watch `selector`'s `property` from its next class change: the colour then, and what was running. */
async function watch(
  win: Page,
  selector: string,
  property: 'backgroundColor' | 'borderTopColor' | 'backgroundImage',
  paintedChild?: string,
): Promise<void> {
  await win.evaluate(
    ({ selector, property, paintedChild }) => {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) throw new Error(`nothing matches ${selector}`);
      const g = globalThis as { seen?: Seen };
      delete g.seen;
      const observer = new MutationObserver(() => {
        observer.disconnect();
        const painted = paintedChild ? el.querySelector<HTMLElement>(paintedChild) : el;
        if (!painted) throw new Error(`the changed control has no painted child: ${paintedChild}`);
        g.seen = {
          colour: getComputedStyle(painted)[property],
          running: el.getAnimations().length + (painted === el ? 0 : painted.getAnimations().length),
        };
      });
      observer.observe(el, { attributes: true, attributeFilter: ['class'] });
    },
    { selector, property, paintedChild },
  );
}

const seen = (win: Page) => win.evaluate(() => (globalThis as { seen?: Seen }).seen ?? null);

/** The colour a token gives, as a computed value (what the control should show at once). */
const tokenColour = (win: Page, className: string, property: 'backgroundColor' | 'borderTopColor') =>
  win.evaluate(
    ({ className, property }) => {
      const probe = document.createElement('div');
      probe.className = className;
      document.body.append(probe);
      const colour = getComputedStyle(probe)[property];
      probe.remove();
      return colour;
    },
    { className, property },
  );
/** The bar down a live slide's start edge (alpha.31, look.css 6), as `beside`'s own place in the window draws it. */
const liveBar = (win: Page, beside: string) =>
  win.evaluate((beside) => {
    const at = document.querySelector(beside)?.parentElement;
    if (!at) throw new Error(`Nothing at ${beside}`);
    const probe = document.createElement('div');
    probe.style.backgroundImage = 'linear-gradient(var(--console-live), var(--console-live))';
    at.append(probe);
    const bar = getComputedStyle(probe).backgroundImage;
    probe.remove();
    return bar;
  }, beside);

async function changesAtOnce(
  win: Page,
  selector: string,
  property: 'backgroundColor' | 'borderTopColor',
  token: string | { variable: string } | { literal: string },
  act: () => Promise<void>,
  paintedChild?: string,
): Promise<void> {
  await watch(win, selector, property, paintedChild);
  await act();
  await expect.poll(() => seen(win)).not.toBeNull();
  const colour =
    typeof token === 'string'
      ? await tokenColour(win, token, property)
      : 'literal' in token
        ? cssPaint30(token.literal)
        : await barVariableColour(win, token.variable, property);
  expect(await seen(win)).toEqual({ colour, running: 0 });
}

test('Black-out, the slide clear and the live bar change in the same frame, in both modes', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);

  // The approved Console's lit-cover red (console-board30), independent of the retired bg-live token.
  // Pro Mode: B turns Black-out live in the first frame (no fade), and says so once, in words.
  await changesAtOnce(win, '[data-testid="blackout-button"]', 'backgroundColor', { literal: '#d91e2a' }, () =>
    win.keyboard.press('b'),
  );
  await expect(win.getByTestId('blackout-button')).toHaveAccessibleName(/^Black-out is on/u);
  await win.keyboard.press('b');
  await expect(win.getByTestId('blackout-button')).toHaveAccessibleName(/^Black-out(?! is on)/u);

  // A slide going up: its thumbnail's red bar, and the slide's clear, light up in the same frame.
  await openLibrary(win);
  await win.getByTestId('presentation-list').getByRole('button').first().click();
  const thumb = win.getByTestId('slide-thumb').first();
  await expect(thumb).toBeVisible();
  await watch(win, '[data-testid="slide-thumb"]', 'backgroundImage');
  await thumb.click();
  await expect.poll(() => seen(win)).not.toBeNull();
  expect(await seen(win)).toEqual({
    // LIVE's own red down the row's start edge, where its border was until alpha.30: alpha.31's lists have no boxes.
    colour: await liveBar(win, '[data-testid="slide-thumb"][aria-current="true"]'),
    running: 0,
  });
  const slideClear = win.getByRole('button', { name: 'Clear slide (on screen)' });
  await expect(slideClear).toBeVisible();
  // The approved solid buttons keep a transparent physical border. Their on-screen state
  // is the live corner dot: check its public live-edge paint, then its removal in the very
  // class-change callback used above, before another frame can hide a transition.
  const clearSelector = '[data-testid="layer-bar"] [data-clear-room="slide"] > button';
  const dotSelector = ':scope > span.bg-live-edge';
  const dot = slideClear.locator(dotSelector);
  await expect(dot).toHaveCount(1);
  await expect(dot).toBeVisible();
  const dotColour = await dot.evaluate((node) => getComputedStyle(node).backgroundColor);
  expect(dotColour).not.toBe('rgba(0, 0, 0, 0)');
  expect(dotColour).toBe(await barVariableColour(win, '--color-live-edge', 'backgroundColor'));
  interface ClearSeen {
    lit: boolean;
    disabled: boolean;
    dots: number;
    removed: boolean;
    running: number;
  }
  await win.evaluate(
    ({ selector, dotSelector }) => {
      const button = document.querySelector<HTMLButtonElement>(selector);
      const originalDot = button?.querySelector(dotSelector);
      if (!button || !originalDot) throw new Error('No lit Slide clear and real corner dot');
      const g = globalThis as { clearSeen?: ClearSeen };
      delete g.clearSeen;
      const observer = new MutationObserver(() => {
        observer.disconnect();
        g.clearSeen = {
          lit: button.hasAttribute('data-lit'),
          disabled: button.disabled,
          dots: button.querySelectorAll(dotSelector).length,
          removed: !originalDot.isConnected,
          running: button.getAnimations({ subtree: true }).length,
        };
      });
      observer.observe(button, {
        attributes: true,
        attributeFilter: ['class', 'data-lit', 'disabled'],
        childList: true,
      });
    },
    { selector: clearSelector, dotSelector },
  );
  await win.keyboard.press('F2');
  const clearSeen = () => win.evaluate(() => (globalThis as { clearSeen?: ClearSeen }).clearSeen ?? null);
  await expect.poll(clearSeen).not.toBeNull();
  expect(await clearSeen()).toEqual({ lit: false, disabled: true, dots: 0, removed: true, running: 0 });
  await expect(win.getByRole('button', { name: 'Clear slide', exact: true })).toBeDisabled();

  // Simple Mode: the same Black-out, at once, in words.
  await chooseMenuItem(app, 'switch-mode');
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await changesAtOnce(win, '[data-testid="simple-blackout"]', 'backgroundColor', { literal: '#d91e2a' }, () =>
    win.keyboard.press('b'),
  );
  // Its words, then its key (Session 51: Simple Mode's big buttons show their keys, as Pro Mode's do).
  await expect(win.getByTestId('simple-blackout')).toHaveAccessibleName(/^Black-out is on/u);
  await app.close();
});
