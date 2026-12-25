import {
  designForStyle30,
  lowerThirdDesign30,
} from '../../../../../shared/lower-thirds/lifecycle/lower-third-clock';
import { readPersisted } from '../../../ui/panels/persist';
import { SAVED_STYLES } from '../films-load';
import { onPointed, pointedNow } from '../../warm-up/pointed';
import { type Ahead, whenStill } from '../../warm-up/when-still';
import { FILMS } from './films';
import { layOut } from './fit';
import { takeFilmStage, type FilmStage } from './stage';

/*
 * Each film drawn once before one is wanted, for nobody to see. A graphics chip makes the last of a drawing as it draws
 * it for the first time, 35 to 65 ms in one piece (measured, M-series Mac, once on a computer: it keeps them), and every
 * window waits for it, a video in the hall too; from then on it takes one or two. So each is drawn once while the show
 * stands still. One that is wanted before its turn is made ready as it comes, one such drawing at a time (stage.ts).
 *
 * The one whose row the operator has come to is drawn at once, and held: what a page has once given back takes it up to a
 * quarter of a second again, and held, its first picture is there in the frame that it is shown.
 */

/** Small: what the chip makes does not depend on the size. */
const SCALE = 0.25;
const PAUSE_MS = 100;
/** For the one about to be wanted: soon there, and still a frame or two of a film between two of its programs. */
const SOON_MS = 50;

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

/** Those that the chip makes in several small turns, one program each, before those that it makes in a single one. */
export const SMALL_FIRST: readonly string[] = [
  ...['CL-03', 'CL-04', 'CL-02', 'CL-01', 'CL-06', 'CL-05'],
  ...['LG-05', 'LG-02', 'LG-06', 'LG-04', 'LG-01', 'LG-03'],
];

/**
 * All of them in turn, first those of the lower thirds with one of these styles, for only a saved one can go up; and of
 * those the small ones first.
 */
export function filmsAhead(saved: readonly string[], take = takeFilmStage): Ahead {
  const first = (id: string) => Number(saved.includes(`lt30-${id}`));
  const wanted = [...SMALL_FIRST].sort((a, b) => first(b) - first(a));
  let stage: ReturnType<typeof takeFilmStage> = null;
  let to: HTMLCanvasElement | null = null;
  return {
    chip: true,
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

/** Draws the film of this style as soon as it can be, and holds what it is drawn with until what comes back is called. */
export function holdFilm(style: string | null, take = takeFilmStage): () => void {
  const id = style === null ? undefined : designForStyle30(style)?.id;
  const stage = id !== undefined && FILMS[id] ? take() : null;
  if (id === undefined || !stage) return () => undefined;
  const to = document.createElement('canvas');
  const cancel = whenStill({
    now: () => true,
    pauseMs: SOON_MS,
    turn: () => (drawOnce(id, stage, to) === 'waiting' ? 'more' : 'none'),
  });
  return () => {
    cancel();
    stage.leave();
    to.width = to.height = 0;
  };
}

/** Has every film drawn once while the show stands still, and the one pointed at before that. */
export const drawFilmsAhead = (): void => {
  const styles = (value: unknown): value is string[] => Array.isArray(value);
  whenStill(filmsAhead(readPersisted(SAVED_STYLES, [], styles)));
  let style: string | null = null;
  let letGo = (): void => undefined;
  const hold = () => {
    if (pointedNow().style === style) return;
    ({ style } = pointedNow());
    // The next is taken before the last is let go: they share one drawing context.
    const before = letGo;
    letGo = holdFilm(style);
    before();
  };
  onPointed(hold);
  hold();
};
