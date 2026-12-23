import { art } from './art';
import body0 from './pictures/elephant/body0.webp';
import head0 from './pictures/elephant/head0.webp';
import body1 from './pictures/elephant/body1.webp';
import head1 from './pictures/elephant/head1.webp';
import body2 from './pictures/elephant/body2.webp';
import head2 from './pictures/elephant/head2.webp';
import body3 from './pictures/elephant/body3.webp';
import head3 from './pictures/elephant/head3.webp';
import earL from './pictures/elephant/earL.webp';
import pawL from './pictures/elephant/pawL.webp';
import footL from './pictures/elephant/footL.webp';
import earR from './pictures/elephant/earR.webp';
import pawR from './pictures/elephant/pawR.webp';
import footR from './pictures/elephant/footR.webp';
import eyes from './pictures/elephant/eyes.webp';
import lidOpen from './pictures/elephant/lidOpen.webp';
import lidHalf from './pictures/elephant/lidHalf.webp';
import lidShut from './pictures/elephant/lidShut.webp';
import lidGlad from './pictures/elephant/lidGlad.webp';
import mouthWide from './pictures/elephant/mouthWide.webp';
import mouthRound from './pictures/elephant/mouthRound.webp';
import brow from './pictures/elephant/brow.webp';
import tubBack from './pictures/elephant/tubBack.webp';
import tubFront from './pictures/elephant/tubFront.webp';
import duckCalm from './pictures/elephant/duckCalm.webp';
import duckWorried from './pictures/elephant/duckWorried.webp';
import duckGlad from './pictures/elephant/duckGlad.webp';
import umbrella from './pictures/elephant/umbrella.webp';
import brush from './pictures/elephant/brush.webp';
import foamA from './pictures/elephant/foamA.webp';
import foamB from './pictures/elephant/foamB.webp';
import foamQuiff from './pictures/elephant/foamQuiff.webp';
import foamBank from './pictures/elephant/foamBank.webp';
import foamBeard from './pictures/elephant/foamBeard.webp';
import tail from './pictures/elephant/tail.webp';
import ring from './pictures/elephant/ring.webp';
import tip from './pictures/elephant/tip.webp';

/*
 * Elephant’s bath, its pictures (alpha.31): our own, rendered in Blender under one camera and one light, and where each
 * lies. Written by the script that takes the renders in.
 */

export const ART = art('elephant', {
  body0,
  head0,
  body1,
  head1,
  body2,
  head2,
  body3,
  head3,
  earL,
  pawL,
  footL,
  earR,
  pawR,
  footR,
  eyes,
  lidOpen,
  lidHalf,
  lidShut,
  lidGlad,
  mouthWide,
  mouthRound,
  brow,
  tubBack,
  tubFront,
  duckCalm,
  duckWorried,
  duckGlad,
  umbrella,
  brush,
  foamA,
  foamB,
  foamQuiff,
  foamBank,
  foamBeard,
  tail,
  ring,
  tip,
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
  body0: { x: -3.5, y: -6.4, w: 7, h: 6, px: 0, py: -3.4 },
  head0: { x: -2.7, y: -7.6, w: 5.4, h: 4.3, px: 0, py: -5.54 },
  body1: { x: -3.5, y: -6.4, w: 7, h: 6, px: 0, py: -3.4 },
  head1: { x: -2.7, y: -7.6, w: 5.4, h: 4.3, px: 0, py: -5.54 },
  body2: { x: -3.5, y: -6.4, w: 7, h: 6, px: 0, py: -3.4 },
  head2: { x: -2.7, y: -7.6, w: 5.4, h: 4.3, px: 0, py: -5.54 },
  body3: { x: -3.5, y: -6.4, w: 7, h: 6, px: 0, py: -3.4 },
  head3: { x: -2.7, y: -7.6, w: 5.4, h: 4.3, px: 0, py: -5.54 },
  earL: { x: -4.1, y: -7.4, w: 3.05, h: 3.5, px: -1.45, py: -5.7 },
  pawL: { x: -2.4, y: -4.1, w: 1.3, h: 1.4, px: -1.72, py: -3.75 },
  footL: { x: -3.9, y: -4.5, w: 1.5, h: 2.2, px: -3, py: -4.2 },
  earR: { x: 1.05, y: -7.4, w: 3.05, h: 3.5, px: 1.45, py: -5.7 },
  pawR: { x: 1.1, y: -4.1, w: 1.3, h: 1.4, px: 1.72, py: -3.75 },
  footR: { x: 2.4, y: -4.5, w: 1.5, h: 2.2, px: 3, py: -4.2 },
  eyes: { x: -1.5, y: -6.6, w: 3, h: 1.4, px: 0, py: -5.54 },
  lidOpen: { x: -1.5, y: -6.6, w: 3, h: 1.4, px: 0, py: -5.54 },
  lidHalf: { x: -1.5, y: -6.6, w: 3, h: 1.4, px: 0, py: -5.54 },
  lidShut: { x: -1.5, y: -6.6, w: 3, h: 1.4, px: 0, py: -5.54 },
  lidGlad: { x: -1.5, y: -6.6, w: 3, h: 1.4, px: 0, py: -5.54 },
  mouthWide: { x: -1, y: -4.95, w: 2, h: 1.1, px: 0, py: -5.54 },
  mouthRound: { x: -0.4, y: -4.9, w: 0.8, h: 0.8, px: 0, py: -5.54 },
  brow: { x: -0.35, y: -0.42, w: 0.7, h: 0.25, px: 0, py: -0.3 },
  tubBack: { x: -3.8, y: -4, w: 7.6, h: 4, px: 0, py: 0 },
  tubFront: { x: -3.8, y: -4, w: 7.6, h: 4, px: 0, py: 0 },
  duckCalm: { x: -1, y: -1.4, w: 2, h: 1.95, px: 0, py: 0.45 },
  duckWorried: { x: -1, y: -1.4, w: 2, h: 1.95, px: 0, py: 0.45 },
  duckGlad: { x: -1, y: -1.4, w: 2, h: 1.95, px: 0, py: 0.45 },
  umbrella: { x: -1.1, y: -0.8, w: 2.2, h: 1.75, px: 0, py: 0.94 },
  brush: { x: -0.7, y: -1.3, w: 1.4, h: 2, px: 0, py: -0.74 },
  foamA: { x: -1.3, y: -0.8, w: 2.6, h: 1.05, px: 0, py: 0 },
  foamB: { x: -1, y: -0.55, w: 2, h: 0.8, px: 0, py: 0 },
  foamQuiff: { x: -1.1, y: -1.1, w: 2.2, h: 1.35, px: 0, py: 0 },
  foamBank: { x: -4.6, y: -1.1, w: 9.2, h: 1.35, px: 0, py: 0 },
  foamBeard: { x: -1.1, y: -0.4, w: 2.2, h: 1.6, px: 0, py: 0 },
  tail: { x: -4.6, y: -3.9, w: 1.8, h: 2.4, px: -3, py: -3.1 },
  ring: { x: -3.15, y: -3.15, w: 6.3, h: 6.3, px: 0, py: 0 },
  tip: { x: -0.48, y: -0.37, w: 0.96, h: 0.74, px: 0, py: 0 },
};

type Spot = readonly [x: number, y: number];
/** Where his eyes and the root of his trunk are, the top of his head, the rim, and the edge of the window. */
export const MARKS = {
  eyeL: [-0.8, -5.88],
  eyeR: [0.8, -5.88],
  trunk: [0, -5.02],
  crown: [0, -7.3],
  rimFront: [0, -3.28],
  rimBack: [0, -3.87],
  rimEnd: [3.55, -3.58],
  window: [
    [2.32, -1.82],
    [2.297, -2.298],
    [2.227, -2.467],
    [2.109, -2.584],
    [1.936, -2.669],
    [1.698, -2.729],
    [1.368, -2.768],
    [0.84, -2.788],
    [-0.84, -2.788],
    [-1.368, -2.768],
    [-1.698, -2.729],
    [-1.936, -2.669],
    [-2.109, -2.584],
    [-2.227, -2.467],
    [-2.297, -2.298],
    [-2.32, -1.82],
    [-2.297, -1.342],
    [-2.227, -1.173],
    [-2.109, -1.056],
    [-1.936, -0.971],
    [-1.698, -0.911],
    [-1.368, -0.872],
    [-0.84, -0.852],
    [0.84, -0.852],
    [1.368, -0.872],
    [1.698, -0.911],
    [1.936, -0.971],
    [2.109, -1.056],
    [2.227, -1.173],
    [2.297, -1.342],
  ],
} as const satisfies Readonly<Record<string, Spot | readonly Spot[]>>;
