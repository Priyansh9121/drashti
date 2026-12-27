import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../../shared/screens/capability-profile';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import {
  ACROSS,
  ALONG,
  COUNT,
  HEART_INK,
  HEART_NET,
  PETALS,
  PETAL_INK,
  PETAL_NET,
  POND_INK,
  POND_NET,
} from './padma-shaders';

/** One moment of the lotus. */
export interface Bloom {
  /** How far it is open: 0 a bud, 1 wide open. */
  open: number;
  /** The light of the sky, and of the sun. */
  sky: number;
  sun: number;
  /** Seconds, for the water. */
  age: number;
  /** Seconds since zero, for the ring that runs out over the water; below 0 before. */
  since: number;
  /** How large the picture is shown: 1, a little less under a label. */
  size: number;
}

/** The pictures, in the order they are given: the light on the petals (sky, sun), the water (sky, sun), the pads, the heart. */
const NAMES = ['uSky', 'uSun', 'uWaterSky', 'uWaterSun', 'uPads', 'uHeart'] as const;
/** Where the flower and its mirror image are drawn: with smooth edges first, then as a picture for the pond. */
interface Sheet {
  into: WebGLFramebuffer;
  from: WebGLFramebuffer;
  colour: WebGLRenderbuffer;
  depth: WebGLRenderbuffer;
  picture: WebGLTexture;
  w: number;
  h: number;
}

/** Draws the lotus and its pond with the graphics chip. */
export class Padma implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private programs: Readonly<Record<'petal' | 'heart' | 'pond', WebGLProgram>> | null = null;
  private sheets: readonly Sheet[] = [];
  constructor() {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: MAX_EFFECT_POWER_PREFERENCE,
    });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  async ready(pictures: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    this.programs = await programsOf(gl, {
      petal: [PETAL_NET, PETAL_INK],
      heart: [HEART_NET, HEART_INK],
      pond: [POND_NET, POND_INK],
    });
    if (gl.isContextLost()) throw new Error('the graphics chip was taken away');
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const [i, name] of NAMES.entries()) {
      const picture = pictures[i];
      if (!picture) throw new Error('a picture of the lotus is missing');
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      this.plain(name.startsWith('uWater') ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE);
      for (const program of Object.values(this.programs)) {
        gl.useProgram(program);
        gl.uniform1i(gl.getUniformLocation(program, name), i);
      }
    }
    gl.useProgram(this.programs.petal);
    gl.uniform4fv(gl.getUniformLocation(this.programs.petal, 'uPetals'), PETALS);
    this.sheets = [NAMES.length, NAMES.length + 1].map((unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      const sheet = {
        into: gl.createFramebuffer(),
        from: gl.createFramebuffer(),
        colour: gl.createRenderbuffer(),
        depth: gl.createRenderbuffer(),
        picture: gl.createTexture(),
        w: 0,
        h: 0,
      };
      gl.bindTexture(gl.TEXTURE_2D, sheet.picture);
      this.plain(gl.CLAMP_TO_EDGE);
      return sheet;
    });
    gl.useProgram(this.programs.pond);
    gl.uniform1i(gl.getUniformLocation(this.programs.pond, 'uFlower'), NAMES.length);
    gl.uniform1i(gl.getUniformLocation(this.programs.pond, 'uMirrored'), NAMES.length + 1);
  }

  private plain(wrap: number): void {
    const { gl } = this;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  }

  /** Room for the flower at this size. */
  private room(sheet: Sheet, unit: number, w: number, h: number): void {
    const { gl } = this;
    if (sheet.w === w && sheet.h === h) return;
    [sheet.w, sheet.h] = [w, h];
    const samples = Math.min(4, Number(gl.getParameter(gl.MAX_SAMPLES)));
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.into);
    gl.bindRenderbuffer(gl.RENDERBUFFER, sheet.colour);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, sheet.colour);
    gl.bindRenderbuffer(gl.RENDERBUFFER, sheet.depth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, sheet.depth);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.from);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sheet.picture, 0);
  }

  draw(w: number, h: number, now: Bloom): boolean {
    const { gl, canvas, programs, sheets } = this;
    if (this.lost || gl.isContextLost() || !programs) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    for (const program of Object.values(programs)) {
      gl.useProgram(program);
      gl.uniform4f(gl.getUniformLocation(program, 'uNow'), now.open, now.age, w / h, now.size);
      gl.uniform4f(gl.getUniformLocation(program, 'uLight'), now.sky, now.sun, now.since, h);
    }
    for (const [i, sheet] of sheets.entries()) {
      // The mirror image is softened by the water: half as fine is enough.
      const [sw, sh] = i ? [Math.ceil(w / 2), Math.ceil(h / 2)] : [w, h];
      this.room(sheet, NAMES.length + i, sw, sh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.into);
      gl.viewport(0, 0, sw, sh);
      gl.enable(gl.DEPTH_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(programs.petal);
      gl.uniform1f(gl.getUniformLocation(programs.petal, 'uMirror'), i ? -1 : 1);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, ACROSS * ALONG * 6, COUNT * 2);
      if (!i && now.open > 0.3) {
        gl.useProgram(programs.heart);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sheet.into);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sheet.from);
      gl.blitFramebuffer(0, 0, sw, sh, 0, 0, sw, sh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(programs.pond);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
