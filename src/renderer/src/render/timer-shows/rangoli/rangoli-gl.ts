import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { RANGOLI_INK } from './rangoli-shaders';

/** How the rangoli is seen at one moment. */
export interface RangoliSeen {
  /** How much of its powder lies, 0 to 1, and how soft the edge of it is, as a share of the whole. */
  lies: number;
  soft: number;
  /** Seconds, for the flames behind. */
  seconds: number;
  /** How each of the ten lamps burns: 0 to 1, a little more as it is lit. */
  lamps: Float32Array;
  /** At zero: how far the light has run from the middle, how strong it is, and how much of it stays. */
  ring: number;
  shine: number;
  stays: number;
}

const NAMES = ['uWhole', 'uBare', 'uWhen', 'uLight', 'uAround'] as const;
interface Made {
  ink: WebGLProgram;
  from: WebGLUniformLocation | null;
  now: WebGLUniformLocation | null;
  end: WebGLUniformLocation | null;
  lamp: WebGLUniformLocation | null;
}

/** Draws the rangoli with the graphics chip: our render of it, as far as it is strewn (rangoli-shaders.ts). */
export class Rangoli implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: Made | null = null;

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
    const { ink } = await programsOf(gl, { ink: [ALL_NET, RANGOLI_INK] });
    if (gl.isContextLost()) throw new Error('the graphics chip was taken away');
    gl.useProgram(ink);
    for (const [i, name] of NAMES.entries()) {
      const picture = pictures[i];
      if (!picture) throw new Error(`${name} is not there`);
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      // The map holds numbers: nothing lies between two of them.
      const exact = name === 'uWhen';
      if (!exact) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, exact ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, exact ? gl.NEAREST : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(ink, name), i);
    }
    const at = (name: string) => gl.getUniformLocation(ink, name);
    this.made = { ink, from: at('uFrom'), now: at('uNow'), end: at('uEnd'), lamp: at('uLamp') };
  }

  /** `from`: the part of the picture that is seen, its corner and its size. */
  draw(w: number, h: number, from: readonly [number, number, number, number], seen: RangoliSeen): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    gl.uniform4f(made.from, from[0], from[1], from[2], from[3]);
    gl.uniform3f(made.now, seen.lies, seen.soft, seen.seconds);
    gl.uniform3f(made.end, seen.ring, seen.shine, seen.stays);
    gl.uniform1fv(made.lamp, seen.lamps);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
