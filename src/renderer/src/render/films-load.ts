import type * as FilmLowerThird from './films/FilmLowerThird';
import { laterPiece } from './later-piece';

type FilmPiece = typeof FilmLowerThird;

/** The lower thirds with a story of their own (films/), a piece of their own: here before the first one is wanted. */
export const {
  load: loadFilms,
  preload: preloadFilmsOnceDrawn,
  use: useFilms,
} = laterPiece<FilmPiece>(() => import('./films/FilmLowerThird'));
