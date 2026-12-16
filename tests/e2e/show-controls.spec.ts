import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { chooseMenuItem, launchApp, openLibrary, operatorPage, operatorReady } from './helpers';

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
  property: 'backgroundColor' | 'borderTopColor',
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
/** A class's colour where `beside` stands: a probe in its parent, so the colours of its zone (app.css [data-zone]). */
const tokenColourBeside = (
  win: Page,
  beside: string,
  className: string,
  property: 'backgroundColor' | 'borderTopColor',
) =>
  win.evaluate(
    ({ beside, className, property }) => {
      const at = document.querySelector(beside)?.parentElement;
      if (!at) throw new Error(`Nothing at ${beside}`);
      const probe = document.createElement('div');
      probe.className = className;
      at.append(probe);
      const colour = getComputedStyle(probe)[property];
      probe.remove();
      return colour;
    },
    { beside, className, property },
  );

async function changesAtOnce(
  win: Page,
  selector: string,
  property: 'backgroundColor' | 'borderTopColor',
  token: string | { variable: string },
  act: () => Promise<void>,
  paintedChild?: string,
): Promise<void> {
  await watch(win, selector, property, paintedChild);
  await act();
  await expect.poll(() => seen(win)).not.toBeNull();
  const colour =
    typeof token === 'string'
      ? await tokenColour(win, token, property)
      : await barVariableColour(win, token.variable, property);
  expect(await seen(win)).toEqual({ colour, running: 0 });
}

test('Black-out, the slide clear and the live border change in the same frame, in both modes', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);

  // Pro Mode: B turns Black-out live in the first frame (no fade), and says so once, in words.
  await changesAtOnce(win, '[data-testid="blackout-button"]', 'backgroundColor', 'bg-live', () =>
    win.keyboard.press('b'),
  );
  await expect(win.getByTestId('blackout-button')).toHaveAccessibleName(/^Black-out is on/u);
  await win.keyboard.press('b');
  await expect(win.getByTestId('blackout-button')).toHaveAccessibleName(/^Black-out(?! is on)/u);

  // A slide going up: its thumbnail's border, and the slide's clear, light up in the same frame.
  await openLibrary(win);
  await win.getByTestId('presentation-list').getByRole('button').first().click();
  const thumb = win.getByTestId('slide-thumb').first();
  await expect(thumb).toBeVisible();
  await watch(win, '[data-testid="slide-thumb"]', 'borderTopColor');
  await thumb.click();
  await expect.poll(() => seen(win)).not.toBeNull();
  expect(await seen(win)).toEqual({
    // LIVE's frame (Session 60: live-edge, LIVE's own red in Black and White), in the colours of the zone the row is in:
    // since a11y batch 4 (fad93211e9) LIVE's marks are each zone's own, `--set-live-edge-<zone>` at 3:1 on it
    // (app.css [data-zone]; set-words.ts liveMarks), and the body's, where this probe stood, is the left zone's.
    colour: await tokenColourBeside(
      win,
      '[data-testid="slide-thumb"][aria-current="true"]',
      'border-2 border-live-edge',
      'borderTopColor',
    ),
    running: 0,
  });
  const slideClear = win.getByRole('button', { name: 'Clear slide (on screen)' });
  await expect(slideClear).toBeVisible();
  // alpha.29: the bottom strip's Slide clear wears its own 1 px edge, `--clear-slide-edge`, lit or dimmed
  // (design-zones/BUILD-SPEC.md §1: "Slide · Background · Audio · Messages · Lower Thirds: each has a 1 px
  // `--clear-<slug>-edge` and a dot"; 6d606bdb4, ui/identity-colours.css `[data-clear-identity]`), where alpha.28's
  // dimmed clear took the divider's `border-layer-edge`.
  await changesAtOnce(
    win,
    '[data-testid="layer-bar"] [data-lit]',
    'borderTopColor',
    { variable: '--clear-slide-edge' },
    () => win.keyboard.press('F2'),
  );

  // Simple Mode: the same Black-out, at once, in words.
  await chooseMenuItem(app, 'switch-mode');
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await changesAtOnce(win, '[data-testid="simple-blackout"]', 'backgroundColor', 'bg-live', () =>
    win.keyboard.press('b'),
  );
  // Its words, then its key (Session 51: Simple Mode's big buttons show their keys, as Pro Mode's do).
  await expect(win.getByTestId('simple-blackout')).toHaveAccessibleName(/^Black-out is on/u);
  await app.close();
});
