import { type ChipDrawing, giveBack, programsOf, turn } from '../one-chip';
import { ALL_NET, FILM_INK, GAS_INK, GLOW_INK, NOISE_INK, WAY_INK } from './hole-shaders';

/** How the hole is seen at one moment. */
export interface HoleView {
  /** 1 as a whole, more when near. */
  near: number;
  /** Where it stands, from the left and from below, in the picture. */
  place: readonly [x: number, y: number];
  /** Seconds in the gas's round, which is ROUND long. */
  age: number;
  bright: number;
  /** A wave of light through the gas: how far out it is, and how strong. */
  wave: readonly [far: number, strong: number];
}

/** The gas comes round to itself in this many seconds. */
export const ROUND = 24;
const NOISE = 64;
/** The gas is drawn with at most so many lines; the lens and the film make the whole picture of them. */
const LINES = 480;
const WAYS = ['uIn1', 'uOut1', 'uIn2', 'uOut2', 'uBehind'] as const;

/** Draws the hole with the graphics chip. */
export class Hole implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private programs: Record<'way' | 'gas' | 'glow' | 'film', WebGLProgram> | null = null;
  private frames: Record<'ways' | 'even' | 'odd' | 'glow', WebGLFramebuffer> | null = null;
  private textures: WebGLTexture[] = [];
  private size = '';
  private seen = '';
  /** When each half of the lines was drawn, and which is next. */
  private last = Number.NaN;
  private next: 'even' | 'odd' = 'even';

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  async ready(): Promise<void> {
    const { gl } = this;
    // The light is stored as half floats, five pictures at once.
    if (!gl.getExtension('EXT_color_buffer_float') || Number(gl.getParameter(gl.MAX_DRAW_BUFFERS)) < 5)
      throw new Error('the chip stores no light');
    const { noise, ...programs } = await programsOf(gl, {
      noise: [ALL_NET, NOISE_INK],
      way: [ALL_NET, WAY_INK],
      gas: [ALL_NET, GAS_INK],
      glow: [ALL_NET, GLOW_INK],
      film: [ALL_NET, FILM_INK],
    });
    gl.activeTexture(gl.TEXTURE5);
    const grain = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, grain);
    gl.texStorage3D(gl.TEXTURE_3D, 3, gl.RGBA8, NOISE, NOISE, NOISE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
    const into = gl.createFramebuffer();
    gl.useProgram(noise);
    for (let layer = 0; layer < NOISE; layer++) {
      if (layer % 16 === 15) await turn();
      gl.bindFramebuffer(gl.FRAMEBUFFER, into);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, grain, 0, layer);
      gl.viewport(0, 0, NOISE, NOISE);
      gl.uniform1f(gl.getUniformLocation(noise, 'uLayer'), (layer + 0.5) / NOISE);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.generateMipmap(gl.TEXTURE_3D);
    gl.deleteFramebuffer(into);
    gl.deleteProgram(noise);
    gl.useProgram(programs.gas);
    for (const [i, name] of WAYS.entries()) gl.uniform1i(gl.getUniformLocation(programs.gas, name), i);
    gl.uniform1i(gl.getUniformLocation(programs.gas, 'uNoise'), 5);
    for (const program of [programs.glow, programs.film]) {
      gl.useProgram(program);
      for (const [name, unit] of Object.entries({ uEven: 6, uOdd: 7, uLight: 8 }))
        gl.uniform1i(gl.getUniformLocation(program, name), unit);
    }
    this.programs = programs;
  }

  /** The pictures the light goes through on its way, for a size: its ways, the two halves of its lines, and its glow. */
  private room(w: number, h: number): NonNullable<Hole['frames']> {
    const { gl } = this;
    if (this.frames && this.size === `${String(w)} ${String(h)}`) return this.frames;
    this.letRoomGo();
    const into = (first: number, count: number, wide: number, high: number, soft: boolean, small = false) => {
      const made = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, made);
      const all = Array.from({ length: count }, (_, i) => gl.COLOR_ATTACHMENT0 + i);
      for (const [i, to] of all.entries()) {
        const one = gl.createTexture();
        this.textures.push(one);
        gl.activeTexture(gl.TEXTURE0 + first + i);
        gl.bindTexture(gl.TEXTURE_2D, one);
        gl.texStorage2D(
          gl.TEXTURE_2D,
          small ? 1 + Math.floor(Math.log2(Math.max(wide, high))) : 1,
          gl.RGBA16F,
          wide,
          high,
        );
        gl.texParameteri(
          gl.TEXTURE_2D,
          gl.TEXTURE_MIN_FILTER,
          small ? gl.LINEAR_MIPMAP_LINEAR : soft ? gl.LINEAR : gl.NEAREST,
        );
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, soft ? gl.LINEAR : gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, to, gl.TEXTURE_2D, one, 0);
      }
      gl.drawBuffers(all);
      return made;
    };
    this.frames = {
      ways: into(0, WAYS.length, w, h, false),
      even: into(6, 1, w, h / 2, true),
      odd: into(7, 1, w, h / 2, true),
      glow: into(8, 1, Math.ceil(w / 2), h / 2, true, true),
    };
    this.size = `${String(w)} ${String(h)}`;
    this.seen = '';
    return this.frames;
  }

  private letRoomGo(): void {
    const { gl, frames } = this;
    if (frames) for (const one of Object.values(frames)) gl.deleteFramebuffer(one);
    for (const one of this.textures) gl.deleteTexture(one);
    this.textures = [];
    this.frames = null;
  }

  draw(w: number, h: number, view: HoleView): boolean {
    const { gl, canvas, programs } = this;
    if (this.lost || gl.isContextLost() || !programs) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const lines = 2 * Math.max(1, Math.round(Math.min(LINES, h) / 2));
    const wide = Math.max(1, Math.round((w * lines) / h));
    const frames = this.room(wide, lines);
    const pass = (
      program: WebGLProgram,
      into: WebGLFramebuffer | null,
      size: readonly [number, number],
      values: Record<string, readonly number[]>,
    ) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, into);
      gl.viewport(0, 0, ...size);
      gl.useProgram(program);
      for (const [name, value] of Object.entries(values)) {
        const at = gl.getUniformLocation(program, name);
        if (value.length === 4) gl.uniform4fv(at, value);
        else gl.uniform1fv(at, value);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    // The way of the light is worked out again only when the hole is seen from elsewhere.
    const uView = [...view.place, 0.3504 / view.near, w / h];
    const moved = this.seen !== uView.join(' ');
    if (moved) pass(programs.way, frames.ways, [wide, lines], { uView });
    this.seen = uView.join(' ');
    // The gas moves less than a line from one picture to the next, so each draws every other line of it, turn about; both
    // where the last picture was another moment.
    const fresh = moved || !(Math.abs(view.age - this.last) < 0.1);
    this.last = view.age;
    this.next = this.next === 'even' ? 'odd' : 'even';
    const uNow = [view.age, view.bright, ...view.wave];
    for (const half of ['even', 'odd'] as const)
      if (fresh || half === this.next)
        pass(programs.gas, frames[half], [wide, lines / 2], { uNow, uHalf: [half === 'even' ? 0 : 1] });
    pass(programs.glow, frames.glow, [Math.ceil(wide / 2), lines / 2], {});
    gl.activeTexture(gl.TEXTURE8);
    gl.generateMipmap(gl.TEXTURE_2D);
    pass(programs.film, null, [w, h], { uView, uTall: [lines] });
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
