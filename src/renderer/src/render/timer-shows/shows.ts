import type { TimerShow } from '../../../../shared/timer-look';
import { chicks } from './chicks';
import { circle, circleTime } from './circle';
import { crystal } from './crystal';
import { crystalRow } from './crystal-plain';
import { cubes, cubesTime } from './cubes';
import { diyas, diyasTime } from './diyas';
import { drums, drumsTime } from './drums';
import { elephant, elephantTime } from './elephant';
import { film, filmTime } from './film';
import { flaps, flapsTime } from './flaps';
import { flight } from './flight';
import { flightTime } from './flight-way';
import type { DrawShow, ShowFrame } from './frame';
import { garland, garlandTime } from './garland';
import { fuse } from './fuse';
import { chicksTime } from './henhouse';
import { type Cell, cells } from './kit';
import { lion, lionTime } from './lion';
import { liquid } from './liquid';
import { lotus, lotusTime } from './lotus';
import { mandir, mandirTime } from './mandir';
import { mercury } from './mercury';
import { neon, neonTime } from './neon';
import { penguins } from './penguins';
import { placeOf } from './penguins-snow';
import { popcorn, popcornTime } from './popcorn';
import { race } from './race';
import { groundOf, numbersOn } from './race-toys';
import { rangoli, rangoliTime } from './rangoli';
import { ring, ringTime } from './ring';
import { rocket, rocketTime } from './rocket';
import { sand, sandTime } from './sand';
import { sparks } from './sparks';
import { universes, universesTime } from './universes';
import { volcano, volcanoTime } from './volcano';
import { GAP, watch, watchTime } from './watch';

/** Every animated timer (alpha.31), by its name in shared/timer-look.ts. */
export const SHOWS: Record<TimerShow, DrawShow> = {
  volcano,
  rocket,
  fuse,
  sparks,
  liquid,
  cubes,
  flaps,
  drums,
  ring,
  neon,
  sand,
  film,
  lotus,
  mandir,
  flight,
  garland,
  rangoli,
  diyas,
  universes,
  mercury,
  crystal,
  circle,
  watch,
  chicks,
  lion,
  popcorn,
  elephant,
  race,
  penguins,
};

/** Where the time of a show stands that has it elsewhere than in the middle of its place: for the time alone (paint.ts). */
export const TIMES: Partial<Record<TimerShow, (f: ShowFrame, ctx: CanvasRenderingContext2D) => Cell[]>> = {
  volcano: (f) => cells(f, volcanoTime(f)),
  rocket: (f) => cells(f, rocketTime(f)),
  cubes: cubesTime,
  flaps: flapsTime,
  drums: drumsTime,
  ring: (f) => cells(f, ringTime(f)),
  neon: (f) => cells(f, neonTime(f)),
  sand: (f) => cells(f, sandTime(f)),
  film: (f) => cells(f, filmTime(f)),
  lotus: (f) => cells(f, lotusTime(f), 0.02),
  mandir: (f) => cells(f, mandirTime(f), 0.02),
  flight: (f, ctx) => cells(f, flightTime(f, ctx)),
  garland: (f, ctx) => cells(f, garlandTime(f, ctx)),
  rangoli: (f) => cells(f, rangoliTime(f), 0.02),
  diyas: (f, ctx) => cells(f, diyasTime(f, ctx), 0.02),
  universes: universesTime,
  crystal: (f) => crystalRow(f),
  circle: (f) => cells(f, circleTime(f)),
  watch: (f) => cells(f, watchTime(f), GAP),
  chicks: (f) => cells(f, chicksTime(f)),
  lion: lionTime,
  popcorn: (f) => cells(f, popcornTime(f)),
  elephant: (f) => cells(f, elephantTime(f)),
  race: (f) => numbersOn(f, groundOf(f), f.numbers.x + f.numbers.w),
  penguins: (f) => cells(f, placeOf(f).time),
};
