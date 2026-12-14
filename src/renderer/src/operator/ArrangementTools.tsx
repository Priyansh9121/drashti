import type { ReactNode } from 'react';
import type { ArrangementToolPlacement } from './arrangement-tools';

/** Placement only; the supplied canonical ToolRail owns all triggers, state and overflow. */
export interface ArrangementToolsProps {
  placement: ArrangementToolPlacement;
  children: ReactNode;
}
export function ArrangementTools({ placement, children }: ArrangementToolsProps) {
  return (
    <div data-arrangement-tools={placement} data-zone={placement === 'grid' ? 'right' : 'top'}>
      {children}
    </div>
  );
}
