import { createContext } from 'react';

/**
 * Where the warm-up's window tiles (structure-warm-up.tsx) lie while LIVE shows the show (alpha.33): a box under it, at
 * the window's own size. Else they lie on the page over LIVE's black box: over its wallpaper they were two black pieces
 * for as long as the warm-up went on. A file of its own: LIVE loads the warm-up only once it has drawn.
 */
export const WindowTilesUnder = createContext<HTMLElement | null>(null);
