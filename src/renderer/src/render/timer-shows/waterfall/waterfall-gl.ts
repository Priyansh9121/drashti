import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { ALL_NET, DROP_INK, DROP_NET, DROPS, FALL_INK, PATH_INK } from './waterfall-shaders';

/** How the waterfall is seen at one moment. */
export interface FallSeen {
  /** The part of the picture that is seen: its corner from the left and from below, and its size. */
  from: readonly [x: number, y: number, w: number, h: number];
  /** Seconds in the water's round, which is ROUND long. */
  age: number;
  /** How much of the sun has come: 0 to 1. */
  sun: number;
}

/** The ways of the water are smooth: this many points tell them. */
const POINTS = [1024, 576] as const;
const NAMES = ['uMap', 'uBefore', 'uAfter', 'uRuns', 'uShade', 'uSun'] as const;

/** Draws the waterfall with the graphics chip: our render of it, whose water runs (waterfall-shaders.ts). */
export class Fall implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private made: { fall: WebGLProgram; drops: WebGLProgram; across: readonly [number, number] } | null = null;

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  async ready([shade, sun, map]: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('the chip stores no ways');
    const { path, fall, drops } = await programsOf(gl, {
      path: [ALL_NET, PATH_INK],
      fall: [ALL_NET, FALL_INK],
      drops: [DROP_NET, DROP_INK],
    });
    if (!shade || !sun || !map || gl.isContextLost()) throw new Error('the graphics chip was taken away');
    this.texture(0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, map);
    const into = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, into);
    const all = [0, 1, 2].map((i) => gl.COLOR_ATTACHMENT0 + i);
    for (const [i, to] of all.entries()) {
      const one = this.texture(1 + i);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, ...POINTS);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, to, gl.TEXTURE_2D, one, 0);
    }
    gl.drawBuffers(all);
    gl.viewport(0, 0, ...POINTS);
    gl.useProgram(path);
    gl.uniform1i(gl.getUniformLocation(path, 'uMap'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(into);
    gl.deleteProgram(path);
    for (const [i, picture] of [shade, sun].entries()) {
      this.texture(4 + i);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    gl.useProgram(fall);
    for (const [i, name] of NAMES.entries()) gl.uniform1i(gl.getUniformLocation(fall, name), i);
    // What a drop is made of covers what lies behind it as much as it is there.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.made = { fall, drops, across: [shade.width, sun.width] };
  }

  private texture(place: number): WebGLTexture {
    const { gl } = this;
    const one = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + place);
    gl.bindTexture(gl.TEXTURE_2D, one);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return one;
  }

  draw(w: number, h: number, { from, age, sun }: FallSeen): boolean {
    const { gl, canvas, made } = this;
    if (this.lost || gl.isContextLost() || !made) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    const halved = made.across.map((across) => Math.max(0, Math.log2((from[2] * across) / w)));
    for (const [program, drops] of [
      [made.fall, false],
      [made.drops, true],
    ] as const) {
      gl.useProgram(program);
      gl.uniform4f(gl.getUniformLocation(program, 'uFrom'), ...from);
      gl.uniform4f(gl.getUniformLocation(program, 'uNow'), age, sun, halved[0] ?? 0, halved[1] ?? 0);
      if (drops) {
        gl.uniform1f(gl.getUniformLocation(program, 'uHigh'), h);
        gl.enable(gl.BLEND);
        gl.drawArrays(gl.POINTS, 0, DROPS);
        gl.disable(gl.BLEND);
      } else gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
