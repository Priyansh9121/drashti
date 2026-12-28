import type { ReactNode } from 'react';
import { useEngine } from '../../engine/engine-store';
import { showUp31 } from '../../engine/show-up';
import './floating.css';

/**
 * An empty place's one key, moving (alpha.32; the owner, 28 Dec 2026: "just an import button which is moving, and new
 * playlist on left side which is also moving"): it lifts off its own shadow, holds a moment and lands, and what its icon
 * says happens as it is up. It stands still while anything is on the screens, and where the mouse or the keyboard is on
 * it, so that it never moves away from a press (floating.css).
 */
export function Floating({ as, children }: { as: 'import' | 'new'; children: ReactNode }) {
  const still = useEngine((s) => s.state === null || showUp31(s.state));
  return (
    <span data-floating={still ? undefined : as} className="floating">
      <span className="floating-key">{children}</span>
    </span>
  );
}
