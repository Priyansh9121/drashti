/**
 * An empty place's icon tile (alpha.28 UI P2, welcome audit E0a), as Saral draws it: a plain fill at the Layout's
 * large radius, P0's warm --d-hover (the look's panel-2 until P0's tokens are there), with a 1 px line, its icon
 * muted. No gradient, no shadow, no layer. Ek and Rekha re-draw it (ui/states.css). Shared by ui/States.tsx and the
 * GPU warm-up's copy (ui/structure-warm-up.tsx), so both draw the same tile.
 */
const TILE =
  'empty-tile flex shrink-0 items-center justify-center rounded-lg border border-line bg-[var(--d-hover,var(--color-panel-2))] text-muted';

export const EMPTY_TILE = { compact: `${TILE} size-10`, full: `${TILE} size-14` } as const;
