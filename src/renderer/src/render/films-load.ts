import type * as FilmLowerThird from './films/FilmLowerThird';
import { laterPiece } from './later-piece';
import { loadLowerThirdDrawing } from './lower-third-drawing-load';

type FilmPiece = typeof FilmLowerThird;

/** The lower thirds with a story of their own (films/), a piece of their own: here before the first one is wanted. */
export const {
  load: loadFilms,
  preload: preloadFilmsOnceDrawn,
  use: useFilms,
} = laterPiece<FilmPiece>(() => import('./films/FilmLowerThird'));

/** The styles of the saved lower thirds, as the operator window last heard them (ui/persist.ts). */
export const SAVED_STYLES = 'lower-third-styles';

/** Has each of them drawn once for nobody to see, while the show on this page stands still (films/ahead.ts). */
export const readyFilms = (): void => {
  void loadFilms()
    .then((piece) => {
      piece.drawFilmsAhead();
    })
    .catch(() => undefined);
};

/** Has the older ones' code read before one is wanted (authored-lower-third-30.tsx). */
export const readyAuthored = (): void => {
  void loadLowerThirdDrawing()
    .then((piece) => {
      piece.authoredAhead30();
    })
    .catch(() => undefined);
};
