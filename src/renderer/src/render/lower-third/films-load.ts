import type * as FilmLowerThird from './films/FilmLowerThird';
import { laterPiece } from '../later-piece';
import { loadLowerThirdDrawing } from './lower-third-drawing-load';

type FilmPiece = typeof FilmLowerThird;

/** The lower thirds with a story of their own (films/), a piece of their own: here before the first one is wanted. */
export const {
  load: loadFilms,
  preload: preloadFilmsOnceDrawn,
  use: useFilms,
} = laterPiece<FilmPiece>(() => import('./films/FilmLowerThird'));

/** The styles of the saved lower thirds, as the operator window last heard them (ui/panels/persist.ts). */
export const SAVED_STYLES = 'lower-third-styles';

/** The older ones made ready before one is wanted, once (authored-lower-third.tsx). */
const authoredAhead = (): Promise<void> =>
  loadLowerThirdDrawing().then((piece) => {
    piece.authoredAhead30();
  });
export const readyAuthored = (): void => {
  void authoredAhead().catch(() => undefined);
};

/**
 * Has each of them drawn once for nobody to see, while the show on this page stands still (lower-third/films/ahead.ts). The older
 * ones go before them: two short steps for more than ninety lower thirds, where the films take several seconds.
 */
export const readyFilms = (): void => {
  void authoredAhead()
    .then(loadFilms)
    .then((piece) => {
      piece.drawFilmsAhead();
    })
    .catch(() => undefined);
};
