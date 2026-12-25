import { useLayoutEffect } from 'react';
import { enterConsolePage30 } from './use-console-page';
import { useConsoleMotion30 } from './use-console-motion';
import type { ReactNode } from 'react';
import { knobFrames31 } from '../../motion/console/console-choice-motion';
import type { DoubleClickSwitch } from '../../operator/top-bar/mode-switch';
import { ConsoleChoicePill } from './ConsoleChoicePill';

/** The approved Console's letter tile; the existing English and Gujarati names remain beside it. */
export function ConsoleBrandTile() {
  return (
    <span className="console-brand-tile" data-console-brand-tile="" aria-hidden="true">
      દ
    </span>
  );
}

/**
 * Pro / Simple: one toggle, a knob in a groove (alpha.31, the owner: "a toggle button"). A double-click anywhere on it
 * switches: its other side is the button, with its name and its keys; the knob takes the same two clicks from a pointer.
 */
export function ConsoleModeGroup({
  mode,
  toggle,
  children,
}: {
  mode: 'pro' | 'simple';
  toggle?: DoubleClickSwitch;
  children: ReactNode;
}) {
  const motion = useConsoleMotion30();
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
  return (
    <span
      className="console-mode-group"
      data-console-choice-group=""
      data-console-mode={mode}
      role="group"
      aria-label={`Interface mode: ${mode === 'pro' ? 'Pro' : 'Simple'}`}
    >
      <ConsoleChoicePill
        group="console-mode"
        value={mode}
        selected="[data-console-mode-current]"
        frames={knobFrames31}
      />
      {mode === 'pro' ? current : null}
      {children}
      {mode === 'simple' ? current : null}
    </span>
  );
}
