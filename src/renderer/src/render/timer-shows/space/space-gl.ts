import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../../shared/screens/capability-profile';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { ACROSS, GROUND_INK, GROUND_NET, ROWS } from './space-shaders';

/** One moment of the flight over the Moon. Lengths are the ground tile's: 1 wide, `ROUND` long. */
export interface Flight {
  along: number;
  aside: number;
  /** How high we are over the ground. */
  high: number;
  /** Where the horizon stands, in heights of the picture from its top. */
  horizon: number;
  /** How far we lean, radians. */
  bank: number;
}
/** After so long a way the ground comes round to itself. */
export const ROUND = 1.5;
/** The lens, in heights of the picture. */
const LENS = 1.15;
/** How round the Moon is: its half width. */
const MOON = 16;

/** Draws the Moon's ground with the graphics chip, see-through where the sky is. */
export class Ground implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private program: WebGLProgram | null = null;
  constructor() {
    const gl = this.canvas.getContext('webgl2', {
      antialias: true,
      depth: false,
      powerPreference: MAX_EFFECT_POWER_PREFERENCE,
    });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  /** With the ground's light and its height, the first two of the pictures. */
  async ready(pictures: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    this.program = (await programsOf(gl, { ground: [GROUND_NET, GROUND_INK] })).ground;
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    for (const [i, picture] of pictures.slice(0, 2).entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    }
    if (gl.isContextLost()) throw new Error('the graphics chip was taken away');
  }

  draw(w: number, h: number, view: Flight): boolean {
    const { gl, canvas, program } = this;
    if (this.lost || gl.isContextLost() || !program) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const at = (name: string) => gl.getUniformLocation(program, name);
    gl.useProgram(program);
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1i(at('uGround'), 0);
    gl.uniform1i(at('uHeight'), 1);
    const sees = Math.sqrt(2 * MOON * (view.high + 0.03)) + 0.6;
    gl.uniform4f(at('uWay'), view.along % ROUND, view.aside, view.high, sees);
    // Up or down so far that the horizon, which lies under level here, stands where it is asked for.
    const pitch = Math.atan((view.horizon - 0.5) / LENS) - Math.sqrt((2 * view.high) / MOON);
    gl.uniform4f(at('uTurn'), Math.sin(pitch), Math.cos(pitch), Math.sin(view.bank), Math.cos(view.bank));
    gl.uniform3f(at('uLens'), LENS, w / h, (w / h / 2 / LENS) * 1.12);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (ACROSS + 1), ROWS);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
