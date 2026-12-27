import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../../shared/screens/capability-profile';
import { type ChipDrawing, giveBack, programsOf } from '../one-chip';
import { AURORA_ALL, AURORA_FRAME, AURORA_INK, AURORA_LOOK, AURORA_MAP } from './aurora-shaders';

/** One moment of the night. */
export interface Night {
  /** How far the lights are: 0 a faint arc, 1 all over the sky. */
  far: number;
  /** Seconds, for their dance. */
  age: number;
}

/** The land's picture: its five lights and what is land, under one another. */
const LAYERS = 6;
/** The sizes of the map of the curtains, and of the lights as they are seen: soft, so smaller than the picture. */
const [MAP, LOOK] = [
  [768, 512],
  [960, 540],
] as const;

/** Draws the northern lights over the snow with the graphics chip. */
export class Aurora implements ChipDrawing {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private steps: {
    program: WebGLProgram;
    into: WebGLFramebuffer | null;
    size: readonly [number, number] | null;
  }[] = [];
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

  /** With the snowy land. */
  async ready([land]: readonly ImageBitmap[]): Promise<void> {
    const { gl } = this;
    const { map, look, frame } = await programsOf(gl, {
      map: [AURORA_ALL, AURORA_MAP],
      look: [AURORA_ALL, AURORA_LOOK],
      frame: [AURORA_FRAME, AURORA_INK],
    });
    if (!land) throw new Error('no land');
    const { width } = land;
    const height = land.height / LAYERS;
    const layers = await Promise.all(
      Array.from({ length: LAYERS }, (_, i) => createImageBitmap(land, 0, i * height, width, height)),
    );
    if (gl.isContextLost()) throw new Error('the graphics chip was taken away');
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 5, gl.R8, width, height, LAYERS);
    for (const [i, layer] of layers.entries()) {
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, width, height, 1, gl.RED, gl.UNSIGNED_BYTE, layer);
      layer.close();
    }
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.steps = [
      { program: map, into: this.target(1, MAP, gl.RGBA8, 5), size: MAP },
      { program: look, into: this.target(2, LOOK, gl.RGB10_A2, 9), size: LOOK },
      { program: frame, into: null, size: null },
    ];
    for (const [program, name, unit] of [
      [look, 'uMap', 1],
      [frame, 'uLook', 2],
      [frame, 'uLand', 0],
    ] as const) {
      gl.useProgram(program);
      gl.uniform1i(gl.getUniformLocation(program, name), unit);
    }
  }

  /** A picture that is drawn into, then looked at. */
  private target(
    unit: number,
    [w, h]: readonly [number, number],
    kind: number,
    levels: number,
  ): WebGLFramebuffer {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, levels, kind, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const into = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, into);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return into;
  }

  draw(w: number, h: number, now: Night): boolean {
    const { gl, canvas, steps } = this;
    if (this.lost || gl.isContextLost() || !steps.length) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    for (const { program, into, size } of steps) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, into);
      gl.viewport(0, 0, ...(size ?? ([w, h] as const)));
      gl.useProgram(program);
      gl.uniform4f(gl.getUniformLocation(program, 'uNow'), now.far, now.age, w / h, h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!size) continue;
      // Softer ones too; those of the lights go down to three by two points: the mean light of the sky's parts, for the snow.
      gl.activeTexture(size === MAP ? gl.TEXTURE1 : gl.TEXTURE2);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    return true;
  }

  dispose(): void {
    this.lost = true;
    giveBack(this.gl, this.canvas);
  }
}
