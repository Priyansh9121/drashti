import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { DIYAS, FINIALS } from './mandir-parts';
import {
  BIT_INK,
  BIT_NET,
  FLAG_INK,
  FLAG_NET,
  FLAGS,
  FLAMES,
  KALASHES,
  MANDIR_INK,
  PETALS,
  STRIPS,
} from './mandir-shaders';

/** How the mandir is seen at one moment: written anew for each picture, so that none leaves anything behind it. */
export interface MandirSeen {
  /** The part of the picture that is seen: its upper left corner and its size, in the picture's points. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Seconds in the round of all that moves. */
  age: number;
  /** How far it is built, 1 and more: every stone lies; and how long a stone is on its way, as a share of the building. */
  built: number;
  fall: number;
  /** How far the dawn has come, how far the lamps are lit and how strong they are, how far down the sun is. */
  dawn: number;
  lit: number;
  lamps: number;
  sun: number;
  /** Where the time stands: its middle and how far the dusk about it reaches. */
  time: { x: number; y: number; w: number; h: number };
  /** Seconds since zero, for the petals, and where they may not be: above `top`, nor right of `right` above `side`. */
  past: number;
  top: number;
  right: number;
  side: number;
  petals: number;
  /** For each of FINIALS: how much of it is there, how far it is gold, how far its flag is up, how it gleams. */
  there: Float32Array;
  gold: Float32Array;
  up: Float32Array;
  gleam: Float32Array;
}

/** The pictures' names in the shader, in the order they are given in. */
const NAMES = ['uDawn', 'uSun', 'uLamps', 'uMap', 'uWide'] as const;
const HOISTED = FINIALS.flatMap(({ pole }, i) => (pole ? [i] : []));
/** A program, and where it is told what. */
type Told<K extends string> = readonly [WebGLProgram, Readonly<Record<K, WebGLUniformLocation | null>>];
interface Made {
  ink: Told<'uView' | 'uNow' | 'uLight' | 'uTime' | 'uGold'>;
  bit: Told<'uView' | 'uNow' | 'uAir' | 'uKalash'>;
  flag: Told<'uView' | 'uNow' | 'uUp'>;
}

/** Draws the mandir with the graphics chip: our render of it, its flames, petals and flags over it (mandir-shaders.ts). */
export class Mandir implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: Made | null = null;
  /** The map's numbers begin with 1, and the three kalashes of the porch are one there. */
  private readonly golds = new Float32Array(24);
  private readonly gleams = new Float32Array(KALASHES * 4);
  private readonly ups = new Float32Array(FLAGS);

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  async ready(pictures: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const { ink, bit, flag } = await programsOf(gl, {
      ink: [ALL_NET, MANDIR_INK],
      bit: [BIT_NET, BIT_INK],
      flag: [FLAG_NET, FLAG_INK],
    });
    if (gl.isContextLost()) throw new Error('the graphics chip was taken away');
    const told = <K extends string>(program: WebGLProgram, ...names: readonly K[]): Told<K> => {
      const places = {} as Record<K, WebGLUniformLocation | null>;
      for (const name of names) places[name] = gl.getUniformLocation(program, name);
      return [program, places];
    };
    gl.useProgram(ink);
    for (const [i, name] of NAMES.entries()) {
      const picture = pictures[i];
      if (!picture) throw new Error(`no ${name}`);
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      const small = name !== 'uMap';
      if (small) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(ink, name), i);
    }
    gl.useProgram(bit);
    gl.uniform4fv(
      gl.getUniformLocation(bit, 'uFlame'),
      DIYAS.flatMap((diya, i) => [...diya, i]),
    );
    gl.useProgram(flag);
    gl.uniform4fv(
      gl.getUniformLocation(flag, 'uPole'),
      FINIALS.flatMap(({ second, pole }) => (pole ? [...pole, second === 0 ? 30 : 20] : [])),
    );
    // Light and cloth alike: what covers takes away what is behind it, light only adds.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.made = {
      ink: told(ink, 'uView', 'uNow', 'uLight', 'uTime', 'uGold'),
      bit: told(bit, 'uView', 'uNow', 'uAir', 'uKalash'),
      flag: told(flag, 'uView', 'uNow', 'uUp'),
    };
  }

  draw(w: number, h: number, seen: MandirSeen): boolean {
    const { gl, canvas, made, golds, gleams, ups } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    FINIALS.forEach(({ kalash }, i) => {
      const n = Math.max(1, i - 1);
      golds[2 * n] = seen.there[i] ?? 0;
      golds[2 * n + 1] = seen.gold[i] ?? 0;
      gleams.set(kalash, 4 * i);
      gleams[4 * i + 3] = seen.gleam[i] ?? 0;
    });
    HOISTED.forEach((i, n) => {
      ups[n] = seen.up[i] ?? 0;
    });
    gl.viewport(0, 0, w, h);
    const [ink, at] = made.ink;
    gl.useProgram(ink);
    gl.uniform4f(at.uView, seen.x, seen.y, seen.w, seen.h);
    const halved = Math.max(0, Math.log2(seen.w / w));
    gl.uniform4f(at.uNow, seen.age, halved, seen.built, seen.fall);
    gl.uniform4f(at.uLight, seen.dawn, seen.lit, seen.lamps, seen.sun);
    gl.uniform4f(at.uTime, seen.time.x, seen.time.y, seen.time.w, seen.time.h);
    gl.uniform2fv(at.uGold, golds);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    if (seen.up.some((up) => up > 0)) {
      const [flag, on] = made.flag;
      gl.useProgram(flag);
      gl.uniform4f(on.uView, seen.x, seen.y, seen.w, seen.h);
      gl.uniform4f(on.uNow, seen.age, seen.sun < 60 ? 1 - Math.max(0, seen.sun) / 60 : 0, 0, 0);
      gl.uniform1fv(on.uUp, ups);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (STRIPS + 1), FLAGS);
    }
    const [bit, to] = made.bit;
    gl.useProgram(bit);
    gl.uniform4f(to.uView, seen.x, seen.y, seen.w, seen.h);
    gl.uniform4f(to.uNow, seen.age, seen.lit, seen.lamps, seen.past);
    gl.uniform4f(to.uAir, seen.top, seen.right, seen.side, seen.petals);
    gl.uniform4fv(to.uKalash, gleams);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, FLAMES + KALASHES + (seen.petals > 0 ? PETALS : 0));
    gl.disable(gl.BLEND);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
