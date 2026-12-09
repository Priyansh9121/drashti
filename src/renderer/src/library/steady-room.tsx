import { useRef, useState, type ReactNode, type RefObject } from 'react';

/**
 * The room a library list's chosen bar (ui/select-many's ChosenBar) takes above the list, kept as it was while a box
 * is being dragged (alpha.27, ui-centre11, for the lead). The bar showing or going as the box grew moved the list
 * under the held pointer by its height, and the box, which goes by where the pointer is in the list, went back off
 * the row it had just reached: that row came and went while the box was held. Now, while the box is held, the room
 * stays as it was when the box began (the bar in it or not), and what is chosen is still said to a screen reader;
 * once the box is let go, the bar is drawn as it now is.
 *
 * Its room's element, the bar's height as the box began, and what to call as a box begins (useBoxSelect's `begin`,
 * before it chooses anything).
 */
export function useSteadyRoom(): readonly [RefObject<HTMLDivElement | null>, number, () => void] {
  const roomRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const hold = () => {
    const bar = roomRef.current?.querySelector('[data-testid="chosen-bar"]');
    setHeight(bar ? bar.getBoundingClientRect().height : 0);
  };
  return [roomRef, height, hold] as const;
}

export function SteadyRoom({
  roomRef,
  height,
  held,
  shown,
  children,
}: {
  roomRef: RefObject<HTMLDivElement | null>;
  /** The bar's height as the box began (useSteadyRoom's). */
  height: number;
  /** A box is being dragged in the list. */
  held: boolean;
  /**
   * Given only where the column spaces its children with margins (space-y): whether the bar is shown. While it is,
   * the room is the column's child in the bar's place, so it takes the margin the bar took (alpha.27, steady2: Audio's
   * playlists and the Lower Thirds).
   */
  shown?: boolean;
  children: ReactNode;
}) {
  // Not held: no box of its own (the bar is the column's own row, as before), or, in a column spaced with margins, a
  // plain row while the bar is shown. Held with the bar shown: a row of the bar's height, whatever it now holds. Held
  // with none: out of the column's flow, so a bar shown now waits.
  const className = !held
    ? shown
      ? undefined
      : 'contents'
    : height > 0
      ? 'shrink-0 overflow-hidden'
      : 'absolute h-0 overflow-hidden';
  return (
    <div ref={roomRef} className={className} style={held && height > 0 ? { height } : undefined}>
      {children}
    </div>
  );
}
