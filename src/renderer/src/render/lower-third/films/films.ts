import { brassSteel } from './brass-steel';
import { circleOfLight } from './circle-of-light';
import { crystalSlab } from './crystal-slab';
import type { Film } from './film';
import { goldLeaf } from './gold-leaf';
import { lightDrawing } from './light-drawing';
import { liquidChrome } from './liquid-chrome';
import { movingType } from './moving-type';
import { paper } from './paper';
import { petals } from './petals';
import { silk } from './silk';
import { stone } from './stone';
import { water } from './water';

/** Each design with a story of its own, by its place in the catalogue (shared/lower-thirds/lifecycle/lower-third-clock.ts). */
export const FILMS: Readonly<Record<string, Film>> = {
  'LG-01': liquidChrome,
  'LG-02': crystalSlab,
  'LG-03': circleOfLight,
  'LG-04': lightDrawing,
  'LG-05': goldLeaf,
  'LG-06': brassSteel,
  'CL-01': silk,
  'CL-02': paper,
  'CL-03': water,
  'CL-04': petals,
  'CL-05': stone,
  'CL-06': movingType,
};
