import { useLayoutEffect } from 'react';
import { enterConsolePage30 } from './use-console-page30';
import { useConsoleMotion30 } from './use-console-motion30';
import type { ReactNode } from 'react';
import { ConsoleChoicePill } from './ConsoleChoicePill';

/** The approved Console's letter tile; the existing English and Gujarati names remain beside it. */
export function ConsoleBrandTile() {
  return (
    <span className="console-brand-tile" data-console-brand-tile="" aria-hidden="true">
      દ
    </span>
  );
}

/** Skin the existing double-click action; the current segment is a status, never another mode command. */
export function ConsoleModeGroup({ mode, children }: { mode: 'pro' | 'simple'; children: ReactNode }) {
  const motion = useConsoleMotion30();
  useLayoutEffect(() => {
    const page = document.querySelector<HTMLElement>(
      '[data-arrangement-slot="middle"],[data-testid="centre-playlist"]',
    );
    if (page) enterConsolePage30(page, 'mode-page', mode === 'pro' ? 0 : 1);
  }, [mode, motion]);
  const current = (
    <span className="console-mode-current" data-console-mode-current="" aria-hidden="true">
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
      <ConsoleChoicePill group="console-mode" value={mode} selected="[data-console-mode-current]" />
      {mode === 'pro' ? current : null}
      {children}
      {mode === 'simple' ? current : null}
    </span>
  );
}
