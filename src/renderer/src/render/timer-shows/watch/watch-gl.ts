import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { WATCH_INK } from './watch-shaders';

/** How the watch is seen at one moment; its lists are filled anew for each. */
export interface WatchSeen {
  /** Each wheel: its middle, how far it has turned, which outline it has. */
  readonly wheels: Float32Array;
  /** The balance's swing, and how far it swings while one looks. */
  swing: number;
  fast: number;
  /** Where the hands of the minutes and of the seconds point, and the light on the two faces of each. */
  readonly hands: Float32Array;
  readonly faces: Float32Array;
  /** How much of the thread of light is lit, how warm the last minute is. */
  over: number;
  warm: number;
  /** The light of a step in the last ten seconds, and how far it has run. */
  step: number;
  ran: number;
  /** The light round the rim at zero: where, how strong, and what stays of it. */
  head: number;
  strong: number;
  stays: number;
  /** Where the lamp has wandered, -1 to 1. */
  lamp: number;
}

const NAMES = ['uWhole', 'uUnder', 'uLit', 'uMask', 'uParts', 'uAround'] as const;
const PLACES = ['uFrom', 'uNow', 'uWheel', 'uHands', 'uFace', 'uLight', 'uEnd'] as const;
type Places = Record<(typeof PLACES)[number], WebGLUniformLocation | null>;

/** Draws the watch with the graphics chip: our render of it, its wheels turning (watch-shaders.ts). */
export class Watch implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: { ink: WebGLProgram; at: Places; across: number } | null = null;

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
    const { ink } = await programsOf(gl, { ink: [ALL_NET, WATCH_INK] });
    const [whole] = pictures;
    if (!whole || pictures.length < NAMES.length || gl.isContextLost())
      throw new Error('the graphics chip was taken away');
    gl.useProgram(ink);
    NAMES.forEach((name, i) => {
      const picture = pictures[i];
      if (!picture) return;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      // Distances and what stands side by side in one picture are never halved.
      const one = name === 'uParts' || name === 'uAround' || name === 'uMask';
      if (!one) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, one ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(ink, name), i);
    });
    const at = {} as Places;
    for (const name of PLACES) at[name] = gl.getUniformLocation(ink, name);
    this.made = { ink, at, across: whole.width };
  }

  draw(
    w: number,
    h: number,
    from: readonly [x: number, y: number, w: number, h: number],
    seen: WatchSeen,
  ): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    const { at } = made;
    gl.uniform4f(at.uFrom, from[0], from[1], from[2], from[3]);
    gl.uniform4f(at.uNow, Math.max(0, Math.log2((from[2] * made.across) / w)), w, seen.swing, seen.fast);
    gl.uniform4fv(at.uWheel, seen.wheels);
    gl.uniform4fv(at.uHands, seen.hands);
    gl.uniform3fv(at.uFace, seen.faces);
    gl.uniform4f(at.uLight, seen.over, seen.warm, seen.step, seen.ran);
    gl.uniform4f(at.uEnd, seen.head, seen.strong, seen.stays, seen.lamp);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
