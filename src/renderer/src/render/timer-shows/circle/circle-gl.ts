import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { CIRCLE_INK } from './circle-shaders';

type Four = readonly [number, number, number, number];
/** How the lake and its ring are seen at one moment: each as circle-shaders.ts tells it. */
export interface CircleSeen {
  /** The part of the picture that is seen: its corner from the left and from below, and its size. */
  from: Four;
  /** Seconds in the round of all that moves, how far the morning has come, and how light it grows for words. */
  age: number;
  day: number;
  light: number;
  /** The ring: its middle and its radius in the picture's points, and how much of it there is. */
  ring: Four;
  /** How far round its light has come, how far that closes, how bright its front is, how many stars are out. */
  gone: Four;
  /** The light that runs round: where and how strong; seconds since ten, and how strong the points rest. */
  run: Four;
  /** The sun: how high its middle is, how much of it is over the hills, how strong it is. */
  sun: readonly [y: number, over: number, strong: number];
  /** How large the sun is, and how calm the picture is behind words. */
  calm: readonly [size: number, words: number];
  /** The light the place gets from the ring's right, foot and left; seconds since the last of its numbers came. */
  parts: Four;
}

/** Draws the lake and its ring of light with the graphics chip (circle-shaders.ts). */
export class Lake implements ChipDrawing {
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

  async ready([night, day, light, share, map]: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const { ink } = await programsOf(gl, { ink: [ALL_NET, CIRCLE_INK] });
    if (!night || !day || !light || !share || !map || gl.isContextLost())
      throw new Error('the graphics chip was taken away');
    gl.useProgram(ink);
    for (const [i, [name, picture]] of (
      [
        ['uNight', night],
        ['uDay', day],
        ['uLight', light],
        ['uShare', share],
        ['uMap', map],
      ] as const
    ).entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      const halved = name === 'uNight' || name === 'uDay' || name === 'uLight';
      if (halved) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, halved ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(ink, name), i);
    }
    this.made = { ink, across: night.width };
  }

  draw(w: number, h: number, seen: CircleSeen): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    const at = (name: string) => gl.getUniformLocation(made.ink, name);
    // So many of the picture's points in one of the screen's.
    const point = (seen.from[2] * made.across) / w;
    gl.uniform4f(at('uFrom'), ...seen.from);
    gl.uniform4f(at('uNow'), seen.age, Math.max(0, Math.log2(point)), seen.day, seen.light);
    gl.uniform4f(at('uRing'), ...seen.ring);
    gl.uniform4f(at('uGone'), ...seen.gone);
    gl.uniform4f(at('uRun'), ...seen.run);
    gl.uniform4f(at('uSun'), ...seen.sun, point);
    gl.uniform2f(at('uCalm'), ...seen.calm);
    gl.uniform4f(at('uParts'), ...seen.parts);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
