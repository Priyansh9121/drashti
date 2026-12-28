import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { HOURGLASS_INK } from './hourglass-shaders';

/** A heap as it is seen: its peak, and of the rim where it meets the glass the middle, half the width and the depth. */
export type Heap = readonly [peak: number, middle: number, half: number, deep: number];

/** How the hourglass is seen at one moment. */
export interface HourglassSeen {
  /** The part of the picture that is seen: its corner from the left and from below, and its size. */
  from: readonly [x: number, y: number, w: number, h: number];
  /** Where the time stands, in the picture's points from the left: the sky is darker there. */
  time: number;
  /** Seconds in the round of what glitters, which is ROUND long, and in that of the running sand. */
  age: number;
  run: number;
  /** How far down the light of one of the last numbers is. */
  light: number;
  /** Seconds since the sand has run out; below zero while it runs. */
  out: number;
  /** Where the very last grain is, 0 for nowhere; and how far the low sun has come through. */
  last: number;
  flare: number;
  /** The lower heap now, at the rendered level before and at the one after. */
  heaps: readonly [now: Heap, before: Heap, after: Heap];
  /** The upper rim: its middle, half its width, its depth. */
  top: readonly [middle: number, half: number, deep: number];
  /** Which rendered level comes before, and how far it is from there to the next. */
  level: number;
  part: number;
}

/** Draws the hourglass with the graphics chip: our render of it, in layers (hourglass-shaders.ts). */
export class Hourglass implements ChipDrawing {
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
    const { ink } = await programsOf(gl, { ink: [ALL_NET, HOURGLASS_INK] });
    const [room, sand, run, post] = pictures;
    if (!room || !sand || !run || !post || gl.isContextLost())
      throw new Error('the graphics chip was taken away');
    gl.useProgram(ink);
    // Sand and falling grains let the room through: at their edges a colour is as much of it as is there.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const [i, [name, picture]] of (
      [
        ['uRoom', room],
        ['uSand', sand],
        ['uRun', run],
        ['uPost', post],
      ] as const
    ).entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, name === 'uRun' ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(ink, name), i);
    }
    this.made = { ink, across: room.width };
  }

  draw(w: number, h: number, seen: HourglassSeen): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    const at = (name: string) => gl.getUniformLocation(made.ink, name);
    const halved = Math.max(0, Math.log2((seen.from[2] * made.across) / w));
    gl.uniform4f(at('uFrom'), ...seen.from);
    gl.uniform4f(at('uNow'), seen.age, seen.run, halved, seen.light);
    gl.uniform4f(at('uEnd'), seen.out, seen.last, seen.flare, seen.time);
    gl.uniform4fv(at('uFoot'), seen.heaps.flat());
    gl.uniform4f(at('uTop'), ...seen.top, seen.level);
    gl.uniform1f(at('uPart'), seen.part);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
