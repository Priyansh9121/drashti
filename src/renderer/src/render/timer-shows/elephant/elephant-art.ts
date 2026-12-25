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

/*
 * Elephant’s bath, its pictures (alpha.31): our own, painted from formulas under one camera and one light, and where
 * each lies. Written by the script that takes them in.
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
});
export type Layer = keyof typeof ART;

/** A picture’s upper left corner, its size, and the point it turns about: in units from the floor’s middle under the tub. */
export interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
  px: number;
  py: number;
}
export const PLACES: Readonly<Record<Layer, Place>> = {
  head0: { x: -1.54, y: -7.54, w: 3.89, h: 3.76, px: 0.308, py: -5.547 },
  head1: { x: -1.6, y: -7.54, w: 4.32, h: 3.76, px: 0.308, py: -5.547 },
  head2: { x: -1.97, y: -7.54, w: 5.07, h: 3.95, px: 0.308, py: -5.547 },
  head3: { x: -2.35, y: -7.54, w: 5.82, h: 4.08, px: 0.308, py: -5.547 },
  earL: { x: -3.6, y: -7.16, w: 2.82, h: 3.38, px: -1.157, py: -5.662 },
  pawL: { x: -2, y: -4.25, w: 1.44, h: 1.76, px: -1.28, py: -3.737 },
  earR: { x: 1.09, y: -7.47, w: 3.13, h: 3.44, px: 1.568, py: -5.817 },
  pawR: { x: 1.24, y: -4.25, w: 1.44, h: 1.76, px: 1.96, py: -3.737 },
  eyes: { x: -0.72, y: -6.35, w: 2.88, h: 1.32, px: 0.308, py: -5.547 },
  lidOpen: { x: -0.66, y: -6.41, w: 2.88, h: 0.63, px: 0.308, py: -5.547 },
  lidHalf: { x: -0.79, y: -6.35, w: 3.2, h: 0.95, px: 0.308, py: -5.547 },
  lidShut: { x: -0.79, y: -6.35, w: 3.2, h: 1.39, px: 0.308, py: -5.547 },
  lidGlad: { x: -0.79, y: -6.35, w: 3.2, h: 1.39, px: 0.308, py: -5.547 },
  mouthWide: { x: -0.16, y: -4.79, w: 1.95, h: 1.01, px: 0.308, py: -5.547 },
  mouthRound: { x: 0.4, y: -4.66, w: 0.76, h: 0.76, px: 0.308, py: -5.547 },
  brow: { x: -0.41, y: 0.13, w: 0.82, h: 0.38, px: 0, py: 0.313 },
  tubFront: { x: -3.81, y: -3.87, w: 7.63, h: 4.19, px: 0, py: 0 },
  tubBack: { x: -3.81, y: -4.19, w: 7.63, h: 4.2, px: 0, py: 0 },
  tail: { x: -4.61, y: -3.81, w: 1.88, h: 2.32, px: -3, py: -3.203 },
  duckCalm: { x: -1.05, y: -1.59, w: 2.07, h: 2.2, px: 0, py: 0.445 },
  duckWorried: { x: -1.05, y: -1.59, w: 2.14, h: 2.2, px: 0, py: 0.445 },
  duckGlad: { x: -1.05, y: -1.59, w: 2.07, h: 2.2, px: 0, py: 0.445 },
  umbrella: { x: -1.19, y: -0.89, w: 2.33, h: 1.95, px: 0, py: 0.938 },
  brush: { x: -0.75, y: -1.4, w: 1.45, h: 2.2, px: 0, py: -0.741 },
  ring: { x: -3.19, y: -3.2, w: 6.39, h: 6.39, px: 0, py: 0 },
  tip: { x: -0.61, y: -0.42, w: 1.2, h: 0.88, px: 0, py: 0 },
  foamA: { x: -1.44, y: -1.09, w: 2.7, h: 1.39, px: 0, py: 0 },
  foamB: { x: -0.89, y: -0.77, w: 1.89, h: 1.07, px: 0, py: 0 },
  foamQuiff: { x: -0.9, y: -1.47, w: 2.2, h: 2.07, px: 0, py: 0 },
  foamBeard: { x: -1.15, y: -0.46, w: 2.32, h: 1.76, px: 0, py: 0 },
  foamBank: { x: -4.77, y: -1.55, w: 9.51, h: 2.14, px: 0, py: 0 },
  body: { x: -2.41, y: -5.41, w: 4.76, h: 4.95, px: 0, py: -3.556 },
};

type Spot = readonly [x: number, y: number];
/** Where his eyes and the root of his trunk are, the top of his head, the rim, and the edge of the window. */
export const MARKS = {
  eyeL: [-0.071, -5.622],
  eyeR: [1.508, -5.712],
  trunk: [0.862, -5.062],
  crown: [0.274, -7.26],
  chin: [0.684, -4.151],
  rimFront: [0, -3.286],
  rimBack: [0, -3.865],
  rimEnd: [3.56, -3.575],
  window: [
    [2.32, -1.897],
    [2.306, -2.362],
    [2.012, -2.735],
    [1.349, -2.795],
    [0.882, -2.788],
    [0.566, -2.785],
    [0.318, -2.784],
    [0.103, -2.784],
    [-0.103, -2.784],
    [-0.318, -2.784],
    [-0.566, -2.785],
    [-0.882, -2.788],
    [-1.349, -2.795],
    [-2.012, -2.735],
    [-2.306, -2.362],
    [-2.32, -1.897],
    [-2.306, -1.437],
    [-2.012, -1.038],
    [-1.349, -0.926],
    [-0.882, -0.914],
    [-0.566, -0.911],
    [-0.318, -0.909],
    [-0.103, -0.909],
    [0.103, -0.909],
    [0.318, -0.909],
    [0.566, -0.911],
    [0.882, -0.914],
    [1.349, -0.926],
    [2.012, -1.038],
    [2.306, -1.437],
  ],
} as const satisfies Readonly<Record<string, Spot | readonly Spot[]>>;
