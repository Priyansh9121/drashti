import { useLayoutEffect, useState } from 'react';
import { enterConsolePage30 } from './use-console-page';
import { useConsoleMotion30 } from './use-console-motion';
import type { ReactNode } from 'react';
import { knobFrames31 } from '../../motion/console/console-choice-motion';
import type { DoubleClickSwitch } from '../../operator/top-bar/mode-switch';
import { useSwitchesShown } from '../switches/styles-shown';
import { ConsoleChoicePill } from './ConsoleChoicePill';
import { ChosenSwitch } from './Toggle';

/** The approved Console's letter tile; the existing English and Gujarati names remain beside it. */
export function ConsoleBrandTile() {
  return (
    <span className="console-brand-tile" data-console-brand-tile="" aria-hidden="true">
      દ
    </span>
  );
}

type Mode = 'pro' | 'simple';

/** The mode this window last showed: each has a top bar of its own, and the switch goes on from the one before. */
let before: Mode | null = null;

/** The switch between the two words, Simple its on. */
function ModeSwitch({ mode }: { mode: Mode }) {
  const [shown, setShown] = useState(() => before ?? mode);
  useLayoutEffect(() => {
    before = mode;
    const next = requestAnimationFrame(() => {
      setShown(mode);
    });
    return () => {
      cancelAnimationFrame(next);
    };
  }, [mode]);
  return <ChosenSwitch checked={shown === 'simple'} h={24} />;
}

/**
 * Pro / Simple: one toggle (alpha.31, the owner: "a toggle button"). A double-click anywhere on it switches: its other
 * side is the button, with its name and its keys; the rest takes the same two clicks from a pointer. It is drawn as the
 * switches chosen in the Appearance window, between its two words (alpha.32, the owner: "whichever animation is selected
 * shows there as well"); with Plain ones it is a knob in a groove, under the word of the mode.
 */
export function ConsoleModeGroup({
  mode,
  toggle,
  children,
}: {
  mode: Mode;
  toggle?: DoubleClickSwitch;
  children: ReactNode;
}) {
  const motion = useConsoleMotion30();
  const plain = useSwitchesShown().style === 'plain';
  useLayoutEffect(() => {
    const page = document.querySelector<HTMLElement>(
      '[data-arrangement-slot="middle"],[data-testid="centre-playlist"]',
    );
    if (page) enterConsolePage30(page, 'mode-page', mode === 'pro' ? 0 : 1);
  }, [mode, motion]);
  const current = (
    <span className="console-mode-current" data-console-mode-current="" aria-hidden="true" {...toggle}>
      {mode === 'pro' ? 'Pro' : 'Simple'}
    </span>
  );
  const between = !plain && (
    <span className="console-mode-switch" aria-hidden="true" {...toggle}>
      <ModeSwitch mode={mode} />
    </span>
  );
  return (
    <span
      className="console-mode-group"
      data-console-choice-group=""
      data-console-mode={mode}
      data-drawn={plain ? undefined : ''}
      role="group"
      aria-label={`Interface mode: ${mode === 'pro' ? 'Pro' : 'Simple'}`}
    >
      {plain && (
        <ConsoleChoicePill
          group="console-mode"
          value={mode}
          selected="[data-console-mode-current]"
          frames={knobFrames31}
        />
      )}
      {mode === 'pro' ? current : children}
      {between}
      {mode === 'pro' ? children : current}
    </span>
  );
}
