import type { ReactNode } from 'react';
import type { ArrangementToolPlacement } from './arrangement-tools';

/** Placement only; the supplied canonical ToolRail owns all triggers, state and overflow. */
export interface ArrangementToolsProps {
  placement: ArrangementToolPlacement;
  children: ReactNode;
}
export function ArrangementTools({ placement, children }: ArrangementToolsProps) {
  const zone = placement === 'grid' ? 'right' : 'top';
  // In the top bar the rail is in the header's landmark. In its own rail, and above LIVE in the grid, it is a region
  // of its own, named Tools as its toolbar is, so its one Tab stop is in a landmark wherever it is placed
  // (a11y-keyboard.spec.ts: every stop in a landmark).
  if (placement === 'topbar')
    return (
      <div data-arrangement-tools={placement} data-zone={zone}>
        {children}
      </div>
    );
  return (
    <section aria-label="Tools" data-arrangement-tools={placement} data-zone={zone}>
      {children}
    </section>
  );
}
