import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { ALL_NET, BELL_INK } from './bell-shaders';

/** How the bell is seen at one moment. */
export interface BellSeen {
  /** The part of the picture that is seen: its corner from the left and from below, and its size. */
  from: readonly [x: number, y: number, w: number, h: number];
  /** Seconds in the fire's round, which is ROUND long. */
  age: number;
  /** How far the bell is turned on its chain, in radians. */
  swing: number;
  /** How far the lamps behind have woken: 0 to 1. */
  lamps: number;
}

/** Draws the bell with the graphics chip: our render of it, in layers (bell-shaders.ts). */
export class Bell implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: { ink: WebGLProgram; across: number } | null = null;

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
    const { ink } = await programsOf(gl, { ink: [ALL_NET, BELL_INK] });
    const [room, more, flame, bell] = pictures;
    if (!room || !more || !flame || !bell || gl.isContextLost())
      throw new Error('the graphics chip was taken away');
    gl.useProgram(ink);
    // Only the bell lets anything through: at its edge its colour is as much of it as is there.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const [i, name] of ['uRoom', 'uMore', 'uFlame', 'uBell'].entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        [room, more, flame, bell][i] ?? room,
      );
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(ink, name), i);
    }
    this.made = { ink, across: room.width };
  }

  draw(w: number, h: number, { from, age, swing, lamps }: BellSeen): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    gl.uniform4f(gl.getUniformLocation(made.ink, 'uFrom'), ...from);
    const halved = Math.max(0, Math.log2((from[2] * made.across) / w));
    gl.uniform4f(gl.getUniformLocation(made.ink, 'uNow'), age, swing, lamps, halved);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
