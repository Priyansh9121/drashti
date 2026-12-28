import { ALL_NET } from '../bell/bell-shaders';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { FLY_INK, FLY_NET, FOREST_INK } from './fireflies-shaders';
import { FLIES, TOLD } from './flies';

/** How the forest is seen at one moment; where its flies are is in the chip's own `flies`. */
export interface ForestSeen {
  /** The part of the picture that is seen: its corner from the left and from below, and its size. */
  from: readonly [x: number, y: number, w: number, h: number];
  /** Seconds in the round of all that moves. */
  age: number;
  /** How much light the flies give, place by place. */
  light: readonly number[];
  /** How much the moon shines out, and how dark it is behind the time. */
  moon: number;
  dark: number;
  /** Where the time stands: its middle and how far the dark reaches, in the picture. */
  time: readonly [x: number, y: number, wide: number, high: number];
}

/** Draws the night forest with the graphics chip, and its fireflies over it (fireflies-shaders.ts). */
export class Forest implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  /** What is told of every fly: filled before each drawing. */
  readonly flies = new Float32Array(FLIES * TOLD);
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: { forest: WebGLProgram; fly: WebGLProgram; across: number } | null = null;

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  async ready([night, lit, map]: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const { forest, fly } = await programsOf(gl, {
      forest: [ALL_NET, FOREST_INK],
      fly: [FLY_NET, FLY_INK],
    });
    if (!night || !lit || !map || gl.isContextLost()) throw new Error('the graphics chip was taken away');
    for (const [i, picture] of [night, lit, map].entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      if (picture !== map) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        picture === map ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.useProgram(forest);
    for (const [i, name] of ['uNight', 'uLit', 'uMap'].entries())
      gl.uniform1i(gl.getUniformLocation(forest, name), i);
    gl.useProgram(fly);
    gl.uniform1i(gl.getUniformLocation(fly, 'uMap'), 2);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, this.flies.byteLength, gl.DYNAMIC_DRAW);
    for (const place of [0, 1]) {
      gl.vertexAttribPointer(place, 4, gl.FLOAT, false, TOLD * 4, place * 16);
      gl.vertexAttribDivisor(place, 1);
    }
    // Light upon light, which never grows past white.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    this.made = { forest, fly, across: night.width };
  }

  draw(w: number, h: number, { from, age, light, moon, dark, time }: ForestSeen): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    for (const program of [made.forest, made.fly]) {
      gl.useProgram(program);
      gl.uniform4f(gl.getUniformLocation(program, 'uFrom'), ...from);
      gl.uniform4f(gl.getUniformLocation(program, 'uTime'), ...time);
    }
    gl.useProgram(made.forest);
    const halved = Math.max(0, Math.log2((from[2] * made.across) / w));
    gl.uniform4f(gl.getUniformLocation(made.forest, 'uNow'), age, halved, moon, dark);
    gl.uniform1fv(gl.getUniformLocation(made.forest, 'uLight'), light);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(made.fly);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.flies);
    gl.enable(gl.BLEND);
    for (const place of [0, 1]) gl.enableVertexAttribArray(place);
    for (const mirror of [1, 0]) {
      gl.uniform4f(gl.getUniformLocation(made.fly, 'uNow'), age, mirror, w, h);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, FLIES);
    }
    for (const place of [0, 1]) gl.disableVertexAttribArray(place);
    gl.disable(gl.BLEND);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
