import type { TimerShow } from '../../../../shared/timer-look';
import { cubes } from './cubes';
import { drums } from './drums';
import { film } from './film';
import { flaps } from './flaps';
import type { DrawShow } from './frame';
import { fuse } from './fuse';
import { liquid } from './liquid';
import { lotus } from './lotus';
import { mandir } from './mandir';
import { neon } from './neon';
import { ring } from './ring';
import { rocket } from './rocket';
import { sand } from './sand';
import { sparks } from './sparks';
import { volcano } from './volcano';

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
};
