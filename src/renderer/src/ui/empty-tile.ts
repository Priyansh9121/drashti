/**
 * An empty place's icon tile (alpha.28 UI P2, welcome audit E0a), as Saral draws it: a plain round fill on the look's
 * panel-2 with a 1 px line, its icon muted. No gradient, no shadow, no layer. Ek and Rekha re-draw it (ui/states.css).
 * Shared by ui/States.tsx and the GPU warm-up's copy (ui/structure-warm-up.tsx), so both draw the same tile.
 */
export const EMPTY_TILE = {
  compact:
    'empty-tile flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-panel-2 text-muted',
  full: 'empty-tile flex size-14 shrink-0 items-center justify-center rounded-full border border-line bg-panel-2 text-muted',
} as const;
