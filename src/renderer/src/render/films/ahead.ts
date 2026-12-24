import { lowerThirdDesign30 } from '../../../../shared/lower-third-clock-30';
import { readPersisted } from '../../ui/persist';
import { SAVED_STYLES } from '../films-load';
import { type Ahead, whenStill } from '../when-still';
import { FILMS } from './films';
import { layOut } from './fit';
import { takeFilmStage, type FilmStage } from './stage';

/*
 * Each film drawn once before one is wanted, for nobody to see. A graphics chip makes the last of a drawing as it draws
 * it for the first time, 35 to 65 ms in one piece (measured, M-series Mac, once on a computer: it keeps them), and every
 * window waits for it, a video in the hall too; from then on it takes one or two. So each is drawn once while the show
 * stands still. One that is wanted before its turn is made ready as it comes, one such drawing at a time (stage.ts).
 */

/** Small: what the chip makes does not depend on the size. */
const SCALE = 0.25;
const PAUSE_MS = 100;

/** Draws `film` part-way through its coming, and says what the stage says. */
function drawOnce(id: string, stage: FilmStage, to: HTMLCanvasElement) {
  const film = FILMS[id];
  const design = lowerThirdDesign30(id);
  if (!film || !design) return 'card';
  const [above, right, below, left] = film.bleed;
  const { inMs, outMs = inMs } = design;
  const words = layOut(film, ['Placeholder name', 'Placeholder role'], 1400, film.lead ?? 0, 'left');
  const box = { x: left, y: above, w: words.w, h: words.h };
  return stage.draw(
    film,
    {
      phase: 'in',
      ms: 0.4 * inMs,
      inMs,
      outMs,
      box,
      margin: { left, right },
      colours: film.colours,
      opacity: 1,
      words,
      logo: false,
      said: 1,
    },
    { w: left + box.w + right, h: above + box.h + below },
    SCALE,
    to,
  );
}

/** All of them in turn, first those of the lower thirds with one of these styles: only a saved one can go up. */
export function filmsAhead(saved: readonly string[], take = takeFilmStage): Ahead {
  const first = (id: string) => Number(saved.includes(`lt30-${id}`));
  const wanted = Object.keys(FILMS).sort((a, b) => first(b) - first(a));
  let stage: ReturnType<typeof takeFilmStage> = null;
  let to: HTMLCanvasElement | null = null;
  return {
    pauseMs: PAUSE_MS,
    turn() {
      const [id] = wanted;
      stage ??= take();
      if (!stage || id === undefined) return 'none';
      to ??= document.createElement('canvas');
      if (drawOnce(id, stage, to) !== 'waiting') wanted.shift();
      return wanted.length > 0 ? 'more' : 'none';
    },
    rest() {
      stage?.leave();
      stage = null;
      if (to) to.width = to.height = 0;
      to = null;
    },
  };
}

/** Has every film drawn once while the show stands still. */
export const drawFilmsAhead = (): void => {
  const styles = (value: unknown): value is string[] => Array.isArray(value);
  whenStill(filmsAhead(readPersisted(SAVED_STYLES, [], styles)));
};
