import { describe, expect, it } from 'vitest';
import { SWITCH_STILL, switchButton, switchLook, switchTip } from './ScreenSwitches';

/*
 * The top bar's Audience and Stage (alpha.22, a22-review-stage S6): until the main process has said which are on,
 * neither can be pressed, so the bar never says Stage On and then flips to Off as a library with Stage kept off
 * starts. Placeholder state only.
 */

describe('the top bar’s Audience and Stage', () => {
  it('cannot be pressed until the main process has said which are on', () => {
    const before = { audience: true, stage: true };
    expect(switchButton('audience', before, false)).toEqual({ on: true, disabled: true });
    expect(switchButton('stage', before, false)).toEqual({ on: true, disabled: true });
  });

  it('can be pressed once it has, each saying On or Off as the main process says', () => {
    const now = { audience: true, stage: false };
    expect(switchButton('audience', now, true)).toEqual({ on: true, disabled: false });
    expect(switchButton('stage', now, true)).toEqual({ on: false, disabled: false });
  });

  it('look quiet in the top bar’s group while on (alpha.24, uitop): no box, a small dot in the success colour beside its name and On; off, the warning’s box and dot, with Off', () => {
    expect(switchLook(true)).toEqual({ variant: 'ghost', dot: 'bg-success', word: 'On' });
    expect(switchLook(false)).toEqual({ variant: 'warning', dot: 'bg-warning', word: 'Off' });
  });

  it('never move in any interface motion, as they change the hall’s screens (uimotion’s review): no lift, no press, no press dim (the release lead’s review, MUST-2), no fade, yet no show control, as the header’s gradient may never lie under one', () => {
    const classes = SWITCH_STILL.split(' ');
    // Important, so they hold over the motion rules (unlayered, by data-variant) as over the button's own fade.
    expect(classes).toEqual(
      expect.arrayContaining([
        'translate-none!',
        'transform-none!',
        'transition-none!',
        'active:opacity-100!',
        // No press shade either (a box-shadow: the alpha.28 UI pass's, and Rekha's inset; audit topbar §2 item 1).
        'active:shadow-none!',
      ]),
    );
    expect(classes.every((c) => c.endsWith('!'))).toBe(true);
  });

  it('say their name first in their tooltips, as every top bar button does (topbar, a25 list item 39): then what pressing does, on and off', () => {
    expect(switchTip('audience', true)).toBe(
      'Audience: turn off the hall’s screens on this computer (key and fill too). Their displays go back to the computer; the show carries on.',
    );
    expect(switchTip('stage', true)).toBe(
      'Stage: turn off the stage screens on this computer. They show the audience picture instead; the show carries on.',
    );
    expect(switchTip('audience', false)).toBe(
      'Audience: turn on the hall’s screens on this computer (key and fill too) again, where they were.',
    );
    expect(switchTip('stage', false)).toBe(
      'Stage: turn on the stage screens on this computer again, where they were.',
    );
    for (const which of ['audience', 'stage'] as const)
      for (const on of [true, false]) expect(switchTip(which, on)).toMatch(/^(Audience|Stage): /u);
  });
});
