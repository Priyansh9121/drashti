import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { FEATHER_INK } from './feather-shaders';

type Four = readonly [number, number, number, number];

/** How the feather is seen at one moment. */
export interface FeatherSeen {
  /** The part of the picture that is seen, in its points: its top left corner, and its size. */
  from: Four;
  /** Seconds in the round of what moves, which is ROUND long. */
  age: number;
  /** Where the light is: 0 low at the left, 2 high above. */
  light: number;
  /** How far the feather is turned, -1 to 1. */
  turned: number;
  /** Up to which height it is awake, before this number's light and after it; and in as far as which ring. */
  wake: Four;
  /** How far this number's light has run and how strong it is; how far zero's has, and how far it is gone again. */
  run: Four;
}

const NAMES = ['uA', 'uB', 'uC', 'uD', 'uGround', 'uMap'] as const;

/** Draws the feather with the graphics chip: our render of it, its light turning (feather-shaders.ts). */
export class Feather implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: Readonly<Record<'from' | 'now' | 'wake' | 'run', WebGLUniformLocation | null>> | null = null;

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
    const { ink } = await programsOf(gl, { ink: [ALL_NET, FEATHER_INK] });
    if (pictures.length !== NAMES.length || gl.isContextLost())
      throw new Error('the graphics chip was taken away');
    gl.useProgram(ink);
    for (const [i, picture] of pictures.entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      // The feather's fine barbs are seen smaller on a small screen; the ground and the map are soft as they are.
      const fine = i < 4;
      if (fine) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, fine ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(ink, NAMES[i] ?? ''), i);
    }
    const at = (name: string) => gl.getUniformLocation(ink, name);
    this.made = { from: at('uFrom'), now: at('uNow'), wake: at('uWake'), run: at('uRun') };
  }

  draw(w: number, h: number, seen: FeatherSeen): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    gl.uniform4fv(made.from, seen.from);
    gl.uniform4f(made.now, seen.age, Math.max(0, Math.log2(seen.from[2] / w)), seen.light, seen.turned);
    gl.uniform4fv(made.wake, seen.wake);
    gl.uniform4fv(made.run, seen.run);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
