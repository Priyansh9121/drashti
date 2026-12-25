import type { ReactNode } from 'react';

/**
 * LIVE, ON AIR and the network, in the header on a panel of their own (Session 42): the states are always read on
 * the appearance's own surfaces, never on the header's colour. In Black and White the panel is the header's own
 * colour, and it sits where its parts always sat (its padding is taken back by its margins).
 */
export function HeaderStates({ children }: { children: ReactNode }) {
  return (
    <div
      data-header-states=""
      data-testid="header-states"
      className="-mx-2 flex min-h-8 min-w-0 flex-1 items-center gap-4 rounded-md bg-panel px-2 text-fg"
    >
      {children}
    </div>
  );
}
