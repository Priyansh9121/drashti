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
