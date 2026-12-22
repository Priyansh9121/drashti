import { ChevronDown, ChevronRight } from './icons';

/*
 * The one chevron of everything that folds (alpha.31, the owner: "smooth in everything, in arrows"): it turns with what
 * it opens, instead of being changed for another picture. Turned, it is drawn as the picture it replaced, so nothing
 * looks different at rest. `turning` false turns it at once (a fold nobody pressed: ui/Panel.tsx); the keyboard, motion
 * Off and reduced motion always do (ui/smooth31.css).
 */
export function TurningChevron({
  open,
  from = 'right',
  size = 14,
  turning = true,
  inShowRow = false,
}: {
  open: boolean;
  /** Where it points while shut: right (it turns down), or down (it turns up). */
  from?: 'right' | 'down';
  size?: number;
  turning?: boolean;
  /** In a playlist's row: a show control, which stands still (app.css), but a presentation's name there only folds. */
  inShowRow?: boolean;
}) {
  const Shape = from === 'right' ? ChevronRight : ChevronDown;
  return (
    <Shape
      size={size}
      aria-hidden="true"
      data-fold-chevron=""
      data-turning={turning ? '' : undefined}
      data-console-motion-paint30={inShowRow ? '' : undefined}
      className={open ? (from === 'right' ? 'rotate-90' : 'rotate-180') : undefined}
    />
  );
}
