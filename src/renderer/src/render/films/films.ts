import { brassSteel } from './brass-steel';
import { circleOfLight } from './circle-of-light';
import { crystalSlab } from './crystal-slab';
import type { Film } from './film';
import { goldLeaf } from './gold-leaf';
import { lightDrawing } from './light-drawing';
import { liquidChrome } from './liquid-chrome';

/** Each design with a story of its own, by its place in the catalogue (shared/lower-third-clock-30.ts). */
export const FILMS: Readonly<Record<string, Film>> = {
  'LG-01': liquidChrome,
  'LG-02': crystalSlab,
  'LG-03': circleOfLight,
  'LG-04': lightDrawing,
  'LG-05': goldLeaf,
  'LG-06': brassSteel,
};
