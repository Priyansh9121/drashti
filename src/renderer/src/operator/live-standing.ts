import { createContext, useContext } from 'react';

/**
 * Whether the LIVE block stands (LiveColumn's verdict, its data-still), given to what the column holds in the very
 * render that makes it (alpha.26, mount's S1 on the rail's drawer fix). ToolDock used to hear it one commit late,
 * through a MutationObserver on data-still. In the frame after a flip to standing, the room (overflow-y auto) then held
 * the dock at its natural height and overflowed. On Windows the room's scrollbar could wrap the rail's status chips,
 * so what stands over the drawer (wholeNeeds) grew by about 26 px and the verdict could flip back, round and round.
 * True outside a live column, as ToolDock had it.
 */
export const LiveStanding = createContext(true);

/** LiveColumn's verdict, in the render it is made in. */
export function useLiveStanding(): boolean {
  return useContext(LiveStanding);
}
