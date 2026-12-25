import { useState } from 'react';
import { showQuiet } from '../../engine/show-quiet';
import { FoldDown, FoldRight, FoldUp } from '../drawing/icons';

const SHAPES = { right: FoldRight, down: FoldDown, up: FoldUp, aside: FoldRight };

/*
 * The one chevron of everything that folds (alpha.31, the owner: "smooth in everything, in arrows"): its two arms swing
 * over with what it opens (ui/movement/arrows.css), instead of it being changed for another picture. Swung, it is drawn as the
 * picture it replaced, so nothing looks different at rest. `turning` false swings it at once (a fold nobody pressed:
 * ui/panels/Panel.tsx), and so does a press right after the show changed (engine/show-quiet.ts); the keyboard, motion Off and
 * reduced motion always do.
 */
export function TurningChevron({
  open,
  from = 'right',
  size = 14,
  turning = true,
  inShowRow = false,
}: {
  open: boolean;
  /**
   * Where it points while shut: right (it opens down), down (it opens up), up, a sorted column's (down: descending), or
   * aside, a panel's edge (right, then left).
   */
  from?: keyof typeof SHAPES;
  size?: number;
  turning?: boolean;
  /** In a playlist's row: a show control, which stands still (app.css), but a presentation's name there only folds. */
  inShowRow?: boolean;
}) {
  // Decided as it turns, and kept until it turns again.
  const [last, setLast] = useState({ open, moves: true });
  if (last.open !== open) setLast({ open, moves: showQuiet() });
  const Shape = SHAPES[from];
  return (
    <Shape
      size={size}
      aria-hidden="true"
      data-fold-chevron={from === 'aside' ? 'aside' : ''}
      data-turning={turning && last.moves ? '' : undefined}
      data-console-motion-paint30={inShowRow ? '' : undefined}
      data-open={open ? '' : undefined}
      className="shrink-0"
    />
  );
}
