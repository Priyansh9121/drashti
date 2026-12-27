import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../../shared/screens/capability-profile';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { HIMALAYA_INK, HIMALAYA_NET } from './himalaya-shaders';

/** One moment of the morning. */
export interface Morning {
  /** How high the sun stands, in degrees: under 0 it is behind the Earth. */
  sun: number;
  /** Seconds, for the clouds. */
  age: number;
  /** How far we have drifted aside, in km. */
  aside: number;
}
/** A picture of sixteen to nine fills any screen; on a narrow one the great summit stays in it. */
const LOOK_AT = 0.72;

/** Draws the morning with the graphics chip. */
export class Himalaya implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private program: WebGLProgram | null = null;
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

  /** With the light on the mountains, their first light and distance, and the clouds' heaps: the first three pictures. */
  async ready(pictures: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const { himalaya } = await programsOf(gl, { himalaya: [HIMALAYA_NET, HIMALAYA_INK] });
    gl.useProgram(himalaya);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const [i, name] of ['uLight', 'uWay', 'uHeap'].entries()) {
      const picture = pictures[i];
      if (!picture || gl.isContextLost()) throw new Error('the graphics chip was taken away');
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      if (name === 'uHeap') gl.generateMipmap(gl.TEXTURE_2D);
      else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
      gl.uniform1i(gl.getUniformLocation(himalaya, name), i);
    }
    this.program = himalaya;
  }

  draw(w: number, h: number, now: Morning): boolean {
    const { gl, canvas, program } = this;
    if (this.lost || gl.isContextLost() || !program) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    const k = Math.max(w / 16, h / 9);
    const [across, down] = [w / 16 / k, h / 9 / k];
    const from = Math.min(1 - across, Math.max(0, LOOK_AT - across / 2));
    gl.uniform4f(gl.getUniformLocation(program, 'uFit'), across, down, across < 1 ? from : 0, 1 - down);
    gl.uniform4f(gl.getUniformLocation(program, 'uNow'), now.sun, now.age, now.aside, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
