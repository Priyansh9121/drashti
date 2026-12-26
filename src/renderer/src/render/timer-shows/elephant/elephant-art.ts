import { art } from '../art';
import head0 from '../rendered-pictures/elephant/head0.webp';
import head1 from '../rendered-pictures/elephant/head1.webp';
import head2 from '../rendered-pictures/elephant/head2.webp';
import head3 from '../rendered-pictures/elephant/head3.webp';
import earL from '../rendered-pictures/elephant/earL.webp';
import pawL from '../rendered-pictures/elephant/pawL.webp';
import earR from '../rendered-pictures/elephant/earR.webp';
import pawR from '../rendered-pictures/elephant/pawR.webp';
import eyes from '../rendered-pictures/elephant/eyes.webp';
import lidOpen from '../rendered-pictures/elephant/lidOpen.webp';
import lidHalf from '../rendered-pictures/elephant/lidHalf.webp';
import lidShut from '../rendered-pictures/elephant/lidShut.webp';
import lidGlad from '../rendered-pictures/elephant/lidGlad.webp';
import mouthWide from '../rendered-pictures/elephant/mouthWide.webp';
import mouthRound from '../rendered-pictures/elephant/mouthRound.webp';
import brow from '../rendered-pictures/elephant/brow.webp';
import tubFront from '../rendered-pictures/elephant/tubFront.webp';
import tubBack from '../rendered-pictures/elephant/tubBack.webp';
import tail from '../rendered-pictures/elephant/tail.webp';
import duckCalm from '../rendered-pictures/elephant/duckCalm.webp';
import duckWorried from '../rendered-pictures/elephant/duckWorried.webp';
import duckGlad from '../rendered-pictures/elephant/duckGlad.webp';
import umbrella from '../rendered-pictures/elephant/umbrella.webp';
import brush from '../rendered-pictures/elephant/brush.webp';
import ring from '../rendered-pictures/elephant/ring.webp';
import tip from '../rendered-pictures/elephant/tip.webp';
import foamA from '../rendered-pictures/elephant/foamA.webp';
import foamB from '../rendered-pictures/elephant/foamB.webp';
import foamQuiff from '../rendered-pictures/elephant/foamQuiff.webp';
import foamBeard from '../rendered-pictures/elephant/foamBeard.webp';
import foamBank from '../rendered-pictures/elephant/foamBank.webp';
import body from '../rendered-pictures/elephant/body.webp';
import room from '../rendered-pictures/elephant/room.webp';
import net from '../rendered-pictures/elephant/net.webp';
import runs from '../rendered-pictures/elephant/runs.webp';
import film from '../rendered-pictures/elephant/film.webp';
import stream from '../rendered-pictures/elephant/stream.webp';
import drop from '../rendered-pictures/elephant/drop.webp';

/*
 * Elephant’s bath, its pictures (alpha.32): our own, rendered in Blender from its model under one camera and one light,
 * and where each lies. The places are written by the script that takes the pictures in.
 */

export const ART = art('elephant', {
  head0,
  head1,
  head2,
  head3,
  earL,
  pawL,
  earR,
  pawR,
  eyes,
  lidOpen,
  lidHalf,
  lidShut,
  lidGlad,
  mouthWide,
  mouthRound,
  brow,
  tubFront,
  tubBack,
  tail,
  duckCalm,
  duckWorried,
  duckGlad,
  umbrella,
  brush,
  ring,
  tip,
  foamA,
  foamB,
  foamQuiff,
  foamBeard,
  foamBank,
  body,
  room,
  net,
  runs,
  film,
  stream,
  drop,
});
/** Those with a place of their own. */
export type Layer = keyof typeof PLACES;

/** A picture’s upper left corner, its size, and the point it turns about: in units from the floor’s middle under the tub. */
export interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
  px: number;
  py: number;
}
export const PLACES = {
  head0: { x: -1.4, y: -7.191, w: 3.64, h: 3.27, px: 0.308, py: -5.547 },
  head1: { x: -1.43, y: -7.191, w: 3.86, h: 3.27, px: 0.308, py: -5.547 },
  head2: { x: -1.51, y: -7.191, w: 4.13, h: 3.38, px: 0.308, py: -5.547 },
  head3: { x: -1.7, y: -7.191, w: 4.51, h: 3.49, px: 0.308, py: -5.547 },
  earL: { x: -3.51, y: -7.071, w: 2.64, h: 3.24, px: -1.157, py: -5.662 },
  pawL: { x: -1.87, y: -4.141, w: 1.18, h: 1.55, px: -1.28, py: -3.737 },
  earR: { x: 1.18, y: -7.331, w: 2.87, h: 3.25, px: 1.568, py: -5.817 },
  pawR: { x: 1.37, y: -4.131, w: 1.18, h: 1.54, px: 1.96, py: -3.737 },
  eyes: { x: -0.7, y: -6.321, w: 2.75, h: 1.26, px: 0.308, py: -5.547 },
  lidOpen: { x: -0.63, y: -6.351, w: 2.8, h: 0.48, px: 0.308, py: -5.547 },
  lidHalf: { x: -0.7, y: -6.351, w: 2.99, h: 0.86, px: 0.308, py: -5.547 },
  lidShut: { x: -0.7, y: -6.351, w: 2.98, h: 1.31, px: 0.308, py: -5.547 },
  lidGlad: { x: -0.69, y: -6.351, w: 2.95, h: 1.31, px: 0.308, py: -5.547 },
  mouthWide: { x: -0.28, y: -4.711, w: 1.96, h: 0.8, px: 0.308, py: -5.547 },
  mouthRound: { x: 0.47, y: -4.571, w: 0.56, h: 0.59, px: 0.308, py: -5.547 },
  brow: { x: -0.33, y: 0.189, w: 0.66, h: 0.24, px: 0, py: 0.313 },
  tubFront: { x: -3.8, y: -3.801, w: 7.6, h: 4.02, px: 0, py: 0 },
  tubBack: { x: -3.8, y: -4.101, w: 7.6, h: 4.03, px: 0, py: 0 },
  tail: { x: -4.55, y: -3.691, w: 1.68, h: 2.13, px: -3, py: -3.203 },
  duckCalm: { x: -0.95, y: -1.341, w: 1.9, h: 1.89, px: 0, py: 0.445 },
  duckWorried: { x: -0.99, y: -1.341, w: 1.98, h: 1.89, px: 0, py: 0.445 },
  duckGlad: { x: -0.95, y: -1.341, w: 1.9, h: 1.89, px: 0, py: 0.445 },
  umbrella: { x: -1.07, y: -0.821, w: 2.14, h: 1.79, px: 0, py: 0.938 },
  brush: { x: -0.68, y: -1.281, w: 1.37, h: 1.98, px: 0, py: -0.741 },
  ring: { x: -3.13, y: -3.131, w: 6.26, h: 6.26, px: 0, py: 0 },
  tip: { x: -0.51, y: -0.391, w: 1.02, h: 0.79, px: 0, py: 0 },
  foamA: { x: -1.21, y: -0.941, w: 2.16, h: 1.2, px: 0, py: 0 },
  foamB: { x: -0.84, y: -0.771, w: 1.88, h: 1, px: 0, py: 0 },
  foamQuiff: { x: -1.1, y: -1.381, w: 2.33, h: 1.72, px: 0, py: 0 },
  foamBeard: { x: -1.1, y: -0.391, w: 2.14, h: 1.61, px: 0, py: 0 },
  foamBank: { x: -4.66, y: -1.411, w: 9.24, h: 1.83, px: 0, py: 0 },
  body: { x: -2.35, y: -5.321, w: 4.7, h: 4.74, px: 0, py: -3.556 },
} as const satisfies Readonly<Partial<Record<keyof typeof ART, Place>>>;

/** The room behind him, in the same units. */
export const ROOM = { x: -5.6, y: -11, w: 17, h: 12.1 } as const;

type Spot = readonly [x: number, y: number];
/** Where his eyes and the root of his trunk are, the top of his head, the rim, and the edge of the window. */
export const MARKS = {
  eyeL: [-0.095, -5.641],
  eyeR: [1.446, -5.729],
  trunk: [0.862, -5.062],
  crown: [0.274, -7.26],
  chin: [0.684, -4.151],
  rimFront: [0, -3.286],
  rimBack: [0, -3.865],
  rimEnd: [3.56, -3.575],
  window: [
    [2.32, -1.894],
    [2.306, -2.359],
    [2.012, -2.732],
    [1.349, -2.792],
    [0.882, -2.785],
    [0.566, -2.782],
    [0.318, -2.781],
    [0.103, -2.781],
    [-0.103, -2.781],
    [-0.318, -2.781],
    [-0.566, -2.782],
    [-0.882, -2.785],
    [-1.349, -2.792],
    [-2.012, -2.732],
    [-2.306, -2.359],
    [-2.32, -1.894],
    [-2.306, -1.434],
    [-2.012, -1.035],
    [-1.349, -0.922],
    [-0.882, -0.911],
    [-0.566, -0.908],
    [-0.318, -0.906],
    [-0.103, -0.906],
    [0.103, -0.906],
    [0.318, -0.906],
    [0.566, -0.908],
    [0.882, -0.911],
    [1.349, -0.922],
    [2.012, -1.035],
    [2.306, -1.434],
  ],
} as const satisfies Readonly<Record<string, Spot | readonly Spot[]>>;
