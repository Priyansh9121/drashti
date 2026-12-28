import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { MARBLE_INK, MOST } from './marble-shaders';

/** A stone that is on its way, or that has just come and is being carved. */
export interface Coming {
  /** Its number in the order of building, which is also its colour in the map. */
  n: number;
  /** Its place in the picture: its middle and half its size. */
  box: readonly [x: number, y: number, halfWide: number, halfHigh: number];
  /** How far it still is from there, in the picture's points; how far before the wall, in metres; how much of it is there. */
  way: readonly [x: number, y: number, before: number, there: number];
  /** How far its carving has come, 0 to 1, and the seconds since it came down. */
  carved: number;
  age: number;
}

/** How the gateway is seen at one moment. */
export interface MarbleSeen {
  /** The part of the picture that is seen: its corner from the left and from below, and its size. */
  from: readonly [x: number, y: number, w: number, h: number];
  /** Seconds in the round of what falls, which is ROUND long. */
  age: number;
  /** How many stones stand, and how much of the whole that is. */
  count: number;
  grown: number;
  /** After zero: the sun's flare, how far its light has run, in the picture's points. */
  flare: number;
  ring: number;
  /** How many petals fall, 0 to 1, and how far the morning has come. */
  petals: number;
  dawn: number;
  /** Where the time stands: its middle and how far the dusk about it reaches. */
  time: readonly [x: number, y: number, wide: number, high: number];
  coming: readonly Coming[];
}

/** Draws the gateway with the graphics chip: our render of it, stone by stone (marble-shaders.ts). */
export class Marble implements ChipDrawing {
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
    const { ink } = await programsOf(gl, { ink: [ALL_NET, MARBLE_INK] });
    const [whole, fresh, site, map] = pictures;
    if (!whole || !fresh || !site || !map || gl.isContextLost())
      throw new Error('the graphics chip was taken away');
    gl.useProgram(ink);
    for (const [i, [name, picture]] of (
      [
        ['uWhole', whole],
        ['uFresh', fresh],
        ['uSite', site],
        ['uMap', map],
      ] as const
    ).entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      // The map holds numbers: nothing lies between two of them.
      const exact = name === 'uMap';
      if (!exact) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, exact ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, exact ? gl.NEAREST : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(ink, name), i);
    }
    this.made = { ink, across: whole.width };
  }

  draw(w: number, h: number, seen: MarbleSeen): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    const at = (name: string) => gl.getUniformLocation(made.ink, name);
    const halved = Math.max(0, Math.log2((seen.from[2] * made.across) / w));
    gl.uniform4f(at('uFrom'), ...seen.from);
    gl.uniform4f(at('uNow'), seen.age, halved, seen.count, seen.grown);
    gl.uniform4f(at('uEnd'), seen.flare, seen.ring, seen.petals, seen.dawn);
    gl.uniform4f(at('uTime'), ...seen.time);
    const coming = seen.coming.slice(-MOST);
    gl.uniform1i(at('uMany'), coming.length);
    if (coming.length > 0) {
      gl.uniform4fv(
        at('uBox'),
        coming.flatMap(({ box }) => [...box]),
      );
      gl.uniform4fv(
        at('uWay'),
        coming.flatMap(({ way }) => [...way]),
      );
      gl.uniform4fv(
        at('uCut'),
        coming.flatMap(({ n, carved, age }) => [n, carved, age, 0]),
      );
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
