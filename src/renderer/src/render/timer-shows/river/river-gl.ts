import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../../shared/screens/capability-profile';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { BESIDE, BOWL_INK, BOWL_NET, DEEP, RIVER_INK, RIVER_NET } from './river-shaders';

/** One moment on the river. */
export interface Dawn {
  /** How far the morning is: 0 in the dark, 1 as the sun comes to the bank's edge, 2 with the sun over it. */
  day: number;
  /** Seconds, for the water. */
  age: number;
}

/** Draws the river with the graphics chip. */
export class River implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private programs: Readonly<Record<'river' | 'bowl', WebGLProgram>> | null = null;
  constructor() {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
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

  /** With the bowls, the first of the pictures. */
  async ready([bowls]: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    this.programs = await programsOf(gl, { river: [RIVER_NET, RIVER_INK], bowl: [BOWL_NET, BOWL_INK] });
    if (!bowls || gl.isContextLost()) throw new Error('the graphics chip was taken away');
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bowls);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 5);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  draw(w: number, h: number, now: Dawn): boolean {
    const { gl, canvas, programs } = this;
    if (this.lost || gl.isContextLost() || !programs) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    for (const program of [programs.river, programs.bowl]) {
      gl.useProgram(program);
      gl.uniform4f(gl.getUniformLocation(program, 'uNow'), now.day, now.age, w / h, h);
      if (program === programs.river) {
        gl.disable(gl.BLEND);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else {
        gl.enable(gl.BLEND);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, DEEP * (2 * BESIDE + 1));
      }
    }
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
