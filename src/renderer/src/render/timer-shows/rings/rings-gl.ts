import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../../shared/screens/capability-profile';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { BESIDE, DEEP, IN_CELL, PIECE_INK, PIECE_NET, PLAIN_INK, PLAIN_NET } from './rings-shaders';

/** One moment over the rings. Lengths are cells of the rings', a cell some ten metres. */
export interface Drift {
  along: number;
  aside: number;
  /** How high we are over the rings. */
  high: number;
  /** Where the rings' far edge stands, in heights of the picture from its top. */
  horizon: number;
  /** Seconds, for the slow turning of the pieces. */
  age: number;
  /** Where Saturn's middle stands, as a share of the width. */
  saturn: number;
}
/** After so many cells the rings come round to themselves. */
export const ROUND = 256;
const LENS = 1.15;
/** How far Saturn's axis is from us, and its half width: we are 1.9 of those away, in the brightest ring. */
const AWAY = 200;
const SATURN = 105.2;
/** Its half width on the screen, in heights. */
export const WIDE = 0.71;

/** Draws the rings with the graphics chip, see-through where the sky is. */
export class Rings implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private programs: Readonly<Record<'plain' | 'piece', WebGLProgram>> | null = null;
  constructor() {
    const gl = this.canvas.getContext('webgl2', {
      antialias: false,
      depth: false,
      powerPreference: MAX_EFFECT_POWER_PREFERENCE,
    });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  /** With the ice, the first of the pictures. */
  async ready([ice]: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    this.programs = await programsOf(gl, { plain: [PLAIN_NET, PLAIN_INK], piece: [PIECE_NET, PIECE_INK] });
    if (!ice || gl.isContextLost()) throw new Error('the graphics chip was taken away');
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, ice);
    gl.generateMipmap(gl.TEXTURE_2D);
    // Four times smaller at the least: smaller still, and the pieces of the atlas would run into each other.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 5);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  draw(w: number, h: number, view: Drift): boolean {
    const { gl, canvas, programs } = this;
    if (this.lost || gl.isContextLost() || !programs) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const pitch = Math.atan((view.horizon - 0.5) / LENS);
    const aside = Math.atan(((view.saturn - 0.5) * w) / h / LENS);
    for (const program of [programs.plain, programs.piece]) {
      const at = (name: string) => gl.getUniformLocation(program, name);
      gl.useProgram(program);
      gl.uniform4f(at('uWay'), view.along % ROUND, view.aside, view.high, view.age);
      gl.uniform4f(at('uTurn'), Math.sin(pitch), Math.cos(pitch), LENS, w / h);
      gl.uniform4f(at('uSaturn'), AWAY * Math.sin(aside), AWAY * Math.cos(aside), SATURN, WIDE / LENS);
      if (program === programs.plain) gl.drawArrays(gl.TRIANGLES, 0, 3);
      else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, DEEP * (2 * BESIDE + 1) * IN_CELL);
    }
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
