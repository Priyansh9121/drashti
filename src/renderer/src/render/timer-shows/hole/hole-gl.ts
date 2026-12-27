import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { ALL_NET, FILM_INK, FLOW_INK, MAP_INK, PATH_INK, smoothInk } from './hole-shaders';

/** How the hole is seen at one moment. */
export interface HoleSeen {
  /** The part of the picture that is seen: its corner from the left and from below, and its size. */
  from: readonly [x: number, y: number, w: number, h: number];
  /** Seconds in the gas's round, which is ROUND long. */
  age: number;
  /** A wave of light through the gas: how far out it is, and how strong. */
  wave: readonly [far: number, strong: number];
}

/** The gas comes round to itself in this many seconds: a whole number of its ways (WAY). */
export const ROUND = 24;
/** The ways of the gas are smooth: this many points across tell them. */
const POINTS = 1024;
const NAMES = ['uMap', 'uFlow', 'uBefore', 'uAfter', 'uStill', 'uRough', 'uOnce'] as const;

/** Draws the hole with the graphics chip: our render of it, whose gas flows (hole-shaders.ts). */
export class Hole implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private film: WebGLProgram | null = null;
  /** How many points of the picture lie across it. */
  private across = 1;

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  async ready([still]: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('the chip stores no ways');
    const { map, flow, once, twice, path, film } = await programsOf(gl, {
      map: [ALL_NET, MAP_INK],
      flow: [ALL_NET, FLOW_INK],
      once: [ALL_NET, smoothInk('uRough')],
      twice: [ALL_NET, smoothInk('uOnce')],
      path: [ALL_NET, PATH_INK],
      film: [ALL_NET, FILM_INK],
    });
    if (!still || gl.isContextLost()) throw new Error('the graphics chip was taken away');
    const [w, h] = [POINTS, Math.round((POINTS * still.height) / still.width)];
    gl.viewport(0, 0, w, h);
    const made: WebGLFramebuffer[] = [];
    /** Draws one or two of the pictures the film is moved by, each into its own place (NAMES). */
    const draw = (program: WebGLProgram, first: number, count: number, kind: number) => {
      const into = gl.createFramebuffer();
      made.push(into);
      gl.bindFramebuffer(gl.FRAMEBUFFER, into);
      const all = Array.from({ length: count }, (_, i) => gl.COLOR_ATTACHMENT0 + i);
      for (const [i, to] of all.entries()) {
        const one = this.texture(first + i, kind === gl.RGBA32F ? gl.NEAREST : gl.LINEAR);
        gl.texStorage2D(gl.TEXTURE_2D, 1, kind, w, h);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, to, gl.TEXTURE_2D, one, 0);
      }
      gl.drawBuffers(all);
      this.use(program);
      gl.uniform1f(gl.getUniformLocation(program, 'uWide'), still.width / still.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.deleteProgram(program);
    };
    draw(map, 0, 1, gl.RGBA32F);
    draw(flow, 5, 1, gl.RGBA16F);
    draw(once, 6, 1, gl.RGBA16F);
    draw(twice, 1, 1, gl.RGBA16F);
    draw(path, 2, 2, gl.RGBA16F);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const one of made) gl.deleteFramebuffer(one);
    this.texture(4, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, still);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    this.across = still.width;
    this.film = film;
    this.use(film);
  }

  private texture(place: number, filter: number): WebGLTexture {
    const { gl } = this;
    const one = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + place);
    gl.bindTexture(gl.TEXTURE_2D, one);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return one;
  }

  private use(program: WebGLProgram): void {
    const { gl } = this;
    gl.useProgram(program);
    for (const [i, name] of NAMES.entries()) gl.uniform1i(gl.getUniformLocation(program, name), i);
  }

  draw(w: number, h: number, { from, age, wave }: HoleSeen): boolean {
    const { gl, canvas, film } = this;
    if (this.lost || gl.isContextLost() || !film) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    gl.uniform4f(gl.getUniformLocation(film, 'uFrom'), ...from);
    gl.uniform4f(
      gl.getUniformLocation(film, 'uNow'),
      age,
      ...wave,
      Math.max(0, Math.log2((from[2] * this.across) / w)),
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
