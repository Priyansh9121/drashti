import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../../shared/screens/capability-profile';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { ALL_NET, cloudInk, cloudNet, IN_ROW, ROWS, SHEET_INK } from './above-shaders';

/** One moment under its sky. */
export interface Moment {
  /** How far the day is: 0 at first, 0.84 just before the zero, 1 after it. */
  far: number;
  /** What rises or comes near: the sun, the other world. */
  rise: number;
  /** Seconds, for the way. */
  age: number;
}

/** Draws a sea of clouds under a sky with the graphics chip. */
export class CloudSea implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private programs: Readonly<Record<'sky' | 'cloud', WebGLProgram>> | null = null;
  /** A sky: what it says of its light (above-shaders.ts), and its picture. */
  constructor(
    private readonly day: string,
    private readonly skyInk: string,
  ) {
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

  /** With the sheet of the clouds, and what else the sky shows. */
  async ready([clouds, more]: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const { sheet, sky, cloud } = await programsOf(gl, {
      sheet: [ALL_NET, SHEET_INK],
      sky: [ALL_NET, this.skyInk],
      cloud: [cloudNet(this.day), cloudInk(this.day)],
    });
    if (!clouds || gl.isContextLost()) throw new Error('the graphics chip was taken away');
    // The three lights and the cover, as they lie under one another, become one picture's four colours.
    const [w, h] = [clouds.width, clouds.height / 4];
    const grey = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, grey);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, clouds);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    const own = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, own);
    gl.texStorage2D(gl.TEXTURE_2D, 5, gl.RGBA8, w, h);
    const into = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, into);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, own, 0);
    gl.viewport(0, 0, w, h);
    gl.useProgram(sheet);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.deleteFramebuffer(into);
    gl.deleteTexture(grey);
    gl.deleteProgram(sheet);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (more) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texStorage2D(gl.TEXTURE_2D, 4, gl.RGBA8, more.width, more.height);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, more);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.useProgram(sky);
      gl.uniform1i(gl.getUniformLocation(sky, 'uMore'), 2);
    }
    gl.useProgram(cloud);
    gl.uniform1i(gl.getUniformLocation(cloud, 'uClouds'), 1);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.programs = { sky, cloud };
  }

  draw(w: number, h: number, now: Moment): boolean {
    const { gl, canvas, programs } = this;
    if (this.lost || gl.isContextLost() || !programs) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    for (const program of [programs.sky, programs.cloud]) {
      gl.useProgram(program);
      gl.uniform4f(gl.getUniformLocation(program, 'uNow'), now.far, now.age, w / h, h);
      gl.uniform1f(gl.getUniformLocation(program, 'uRise'), now.rise);
      if (program === programs.sky) {
        gl.disable(gl.BLEND);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else {
        gl.enable(gl.BLEND);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ROWS * IN_ROW);
      }
    }
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
