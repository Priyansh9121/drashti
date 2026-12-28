import type { TimerShow } from '../../../../shared/messages-and-timers/timer-look';
import { chicks } from './chicks/chicks';
import { hourglass, hourglassTime } from './hourglass/hourglass';
import { fireflies, flyTime } from './fireflies/fireflies';
import { marigolds, marigoldsTime } from './marigolds/marigolds';
import { valley, valleyTime } from './valley/valley';
import { dunes, dunesTime } from './dunes/dunes';
import { feather, featherTime } from './feather/feather';
import { reef, reefTime } from './reef/reef';
import { marble, marbleTime } from './marble/marble';
import { circle, circleTime } from './circle/circle';
import { crystal } from './crystal/crystal';
import { crystalRow } from './crystal/crystal-plain';
import { cubes, cubesTime } from './others/cubes';
import { diyas, diyasTime } from './diyas/diyas';
import { drums, drumsTime } from './others/drums';
import { elephant, elephantTime } from './elephant/elephant';
import { film, filmTime } from './others/film';
import { flaps, flapsTime } from './others/flaps';
import { flight } from './flight/flight';
import { flightTime } from './flight/flight-way';
import type { DrawShow, ShowFrame } from './frame';
import { garland, garlandTime } from './garland/garland';
import { gate } from './gate/gate';
import { fuse } from './rocket/fuse';
import { hole, holeTime } from './hole/hole';
import { fallTime, waterfall } from './waterfall/waterfall';
import { rain, rainTime } from './rain/rain';
import { bell, bellTime } from './bell/bell';
import { chicksTime } from './chicks/henhouse';
import { type Cell, cells } from './kit';
import { lion, lionTime } from './lion/lion';
import { liquid } from './others/liquid';
import { lotus, lotusTime } from './lotus/lotus';
import { mandir, mandirTime } from './mandir/mandir';
import { mercury } from './mercury/mercury';
import { neon, neonTime } from './others/neon';
import { penguins } from './penguins/penguins';
import { placeOf } from './penguins/penguins-snow';
import { popcorn, popcornTime } from './others/popcorn';
import { race } from './race/race';
import { groundOf, numbersOn } from './race/race-toys';
import { rangoli, rangoliTime } from './rangoli/rangoli';
import { ring, ringTime } from './others/ring';
import { rocket, rocketTime } from './rocket/rocket';
import { sand, sandTime } from './sand/sand';
import { sparks } from './others/sparks';
import { himalaya, himalayaTime } from './himalaya/himalaya';
import { rings, ringsTime } from './rings/rings';
import { padma, padmaTime } from './padma/padma';
import { river, riverTime } from './river/river';
import { space, spaceTime } from './space/space';
import { above, aboveTime } from './above/above';
import { aurora, auroraTime } from './aurora/aurora';
import { sunset, sunsetTime } from './sunset/sunset';
import { two, twoTime } from './two/two';
import { universes, universesTime } from './universes/universes';
import { volcano, volcanoTime } from './volcano/volcano';
import { GAP, watch, watchTime } from './watch/watch';

/** Every animated timer (alpha.31), by its name in shared/messages-and-timers/timer-look.ts. */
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
  gate,
  flight,
  garland,
  rangoli,
  diyas,
  universes,
  hole,
  waterfall,
  rain,
  bell,
  hourglass,
  marble,
  fireflies,
  marigolds,
  valley,
  dunes,
  feather,
  reef,
  two,
  space,
  rings,
  himalaya,
  river,
  padma,
  sunset,
  aurora,
  above,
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
  mandir: (f) => cells(f, mandirTime(f)),
  flight: (f, ctx) => cells(f, flightTime(f, ctx)),
  garland: (f, ctx) => cells(f, garlandTime(f, ctx)),
  rangoli: (f) => cells(f, rangoliTime(f)),
  diyas: (f) => cells(f, diyasTime(f)),
  universes: universesTime,
  hole: (f) => cells(f, holeTime(f)),
  waterfall: (f) => cells(f, fallTime(f)),
  rain: (f) => cells(f, rainTime(f)),
  bell: (f) => cells(f, bellTime(f)),
  hourglass: (f) => cells(f, hourglassTime(f)),
  marble: (f) => cells(f, marbleTime(f)),
  fireflies: (f) => cells(f, flyTime(f)),
  marigolds: (f) => cells(f, marigoldsTime(f)),
  valley: (f) => cells(f, valleyTime(f)),
  dunes: (f) => cells(f, dunesTime(f)),
  feather: (f) => cells(f, featherTime(f)),
  reef: (f) => cells(f, reefTime(f)),
  two: (f) => cells(f, twoTime(f)),
  space: (f) => cells(f, spaceTime(f)),
  rings: (f) => cells(f, ringsTime(f)),
  himalaya: (f) => cells(f, himalayaTime(f)),
  river: (f) => cells(f, riverTime(f)),
  padma: (f) => cells(f, padmaTime(f)),
  sunset: (f) => cells(f, sunsetTime(f)),
  aurora: (f) => cells(f, auroraTime(f)),
  above: (f) => cells(f, aboveTime(f)),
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
