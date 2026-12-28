import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { DROPS_INK, SAYS, type World, WORLDS } from './drops-shaders';

/** What is seen at one moment: the world we are in, the one in the drop, and the numbers of `uSay`. */
export interface Seen {
  from: World;
  to: World;
  say: Float32Array;
}
export const nothingSeen = (): Seen => ({ from: 'dew', to: 'dew', say: new Float32Array(SAYS * 4) });

/** Draws the worlds with the graphics chip, in one pass (drops-shaders.ts). */
export class Drops implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private readonly worlds: WebGLTexture[] = [];
  private say: WebGLUniformLocation | null = null;
  private made = false;

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  /** `pictures`: a world each, in the order of WORLDS, then how near all is. */
  async ready(pictures: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const { ink } = await programsOf(gl, { ink: [ALL_NET, DROPS_INK] });
    if (gl.isContextLost()) throw new Error('the graphics chip was taken away');
    gl.useProgram(ink);
    gl.activeTexture(gl.TEXTURE2);
    for (const [i, picture] of pictures.entries()) {
      const texture = gl.createTexture();
      const near = i === WORLDS.length;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        near ? gl.R8 : gl.RGBA8,
        near ? gl.RED : gl.RGBA,
        gl.UNSIGNED_BYTE,
        picture,
      );
      if (!near) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, near ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, near ? gl.CLAMP_TO_EDGE : gl.MIRRORED_REPEAT);
      this.worlds.push(texture);
    }
    for (const [i, name] of (['uFrom', 'uTo', 'uNear'] as const).entries())
      gl.uniform1i(gl.getUniformLocation(ink, name), i);
    this.say = gl.getUniformLocation(ink, 'uSay');
    this.made = this.worlds.length > WORLDS.length;
  }

  draw(w: number, h: number, seen: Seen): boolean {
    const { gl, canvas } = this;
    if (this.lost || gl.isContextLost() || !this.made) return false;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.worlds[WORLDS.indexOf(seen.from)] ?? null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.worlds[WORLDS.indexOf(seen.to)] ?? null);
    gl.uniform4fv(this.say, seen.say);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
