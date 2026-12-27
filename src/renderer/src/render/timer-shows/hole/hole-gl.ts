import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../../shared/screens/capability-profile';
import { reportAnimation } from '../../../ui/panels/render-errors';
import { leaveThenRelease } from '../../lower-third/max/gpu-release';
import { askProgram } from '../../transition/big-moments/whirlwind';
import { CLOUDS, HOLE_NET, PATHS, SEEN, SHOWN } from './hole-shaders';

/*
 * Draws the black hole (alpha.32) with the graphics chip: one WebGL2 context on a page however many draw from it, given
 * back with the last that holds it. The light's paths are worked out once for a shape of screen, in bands so that nothing
 * waits long for them; then a picture asks only for its gas. The caller copies it to its own canvas in the same turn.
 */

/** A part of the view: its middle and its half size, in half heights of the whole one. */
type Part = readonly [x: number, y: number, wide: number, high: number];
/** One moment: what is seen, the gas's age (0 to 1), its light, a wave through it, and the quiet ground of the numbers. */
export interface HoleView {
  /** How near (1: the whole disc), and how far over the picture's middle the hole stands, in half heights. */
  near: number;
  up: number;
  age: number;
  bright: number;
  wave: readonly [at: number, strong: number];
  quiet: readonly [x: number, y: number, wide: number, high: number, strong: number];
}
interface Paths {
  part: Part;
  frame: WebGLFramebuffer | null;
  textures: WebGLTexture[];
}
interface Laid {
  aspect: number;
  w: number;
  /** So many of its bands are done. */
  bands: number;
  far: Paths;
  near: Paths;
}

/** The nearest it comes, and where the hole stands in the whole view: what the two drawings of the paths hold. */
export const NEAREST = 2.2;
export const WHOLE_UP = 0.26;
/** The paths' own size (half as many points as a hall's screen), and the bands they are worked out in. */
const PATHS_HIGH = 640;
const BANDS = 10;
/** The gas is drawn no larger than this, and its glow over the whole: soft as it is, nobody sees the difference. */
const GAS_PIXELS = 1600 * 900;
const CLOUD_SIZE = [1024, 512] as const;

/** The next turn of the page: what is long is done in parts, so that a press is never kept waiting. */
const turn = (): Promise<void> =>
  new Promise((done) => {
    // eslint-disable-next-line no-restricted-syntax -- between two parts of what is made ahead: it decides no frame
    setTimeout(done, 4);
  });

class Hole {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private readonly gl: WebGL2RenderingContext;
  private readonly programs = new Map<string, WebGLProgram>();
  private clouds: WebGLTexture | null = null;
  private readonly shapes: Laid[] = [];
  private seen: { w: number; h: number; frame: WebGLFramebuffer | null; texture: WebGLTexture } | null = null;

  constructor() {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: MAX_EFFECT_POWER_PREFERENCE,
    });
    if (!gl?.getExtension('EXT_color_buffer_float')) throw new Error('no chip that keeps light in halves');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
  }

  /** Its programs, made beside the page; the gas's pattern; and the light's paths for a hall's usual shape. */
  async ready(): Promise<void> {
    const { gl } = this;
    const together = gl.getExtension('KHR_parallel_shader_compile');
    for (const [name, ink] of Object.entries({ PATHS, CLOUDS, SEEN, SHOWN }))
      this.programs.set(name, askProgram(gl, HOLE_NET, ink));
    for (const [name, program] of this.programs) {
      while (together && !this.lost && !gl.getProgramParameter(program, together.COMPLETION_STATUS_KHR))
        await turn();
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw new Error(`${name} ${gl.getProgramInfoLog(program) ?? ''}`);
    }
    this.clouds = this.texture(...CLOUD_SIZE, gl.RGBA8, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    const frame = this.frame([this.clouds]);
    this.use('CLOUDS');
    gl.viewport(0, 0, ...CLOUD_SIZE);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.deleteFramebuffer(frame);
    while (!this.laid(16 / 9)) await turn();
    if (this.lost) throw new Error('the graphics chip was taken away');
  }

  private texture(w: number, h: number, form: number, small: number): WebGLTexture {
    const { gl } = this;
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texStorage2D(
      gl.TEXTURE_2D,
      small === gl.LINEAR ? 1 : Math.floor(Math.log2(Math.max(w, h))) + 1,
      form,
      w,
      h,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    return made;
  }
  private frame(on: readonly WebGLTexture[]): WebGLFramebuffer {
    const { gl } = this;
    const made = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, made);
    on.forEach((texture, i) => {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, texture, 0);
    });
    gl.drawBuffers(on.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    return made;
  }
  private use(name: string): (uniform: string) => WebGLUniformLocation | null {
    const program = this.programs.get(name);
    if (!program) throw new Error(`no program ${name}`);
    this.gl.useProgram(program);
    return (uniform) => this.gl.getUniformLocation(program, uniform);
  }

  /** The light's paths for a shape of screen, a band a call; null until the last of them is there. */
  private laid(aspect: number): Laid | null {
    const known = this.shapes.find((one) => Math.abs(one.aspect - aspect) < 0.02);
    if (known?.bands === 2 * BANDS) return known;
    const { gl } = this;
    const shape = known ?? this.shape(aspect);
    const paths = shape.bands < BANDS ? shape.far : shape.near;
    const band = shape.bands++ % BANDS;
    gl.bindFramebuffer(gl.FRAMEBUFFER, paths.frame);
    gl.viewport(0, 0, shape.w, PATHS_HIGH);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, (PATHS_HIGH / BANDS) * band, shape.w, PATHS_HIGH / BANDS);
    gl.uniform4f(this.use('PATHS')('uPart'), ...paths.part);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    return null;
  }
  private shape(aspect: number): Laid {
    const { gl } = this;
    // A narrower screen sees more above and below, a wider one more beside: the whole disc is always there.
    const wide = Math.max(aspect, 16 / 9);
    const high = wide / aspect;
    const w = Math.round(PATHS_HIGH * Math.min(2.4, aspect));
    const make = (part: Part): Paths => {
      const textures = [0, 1, 2, 3].map(() => this.texture(w, PATHS_HIGH, gl.RGBA16F, gl.LINEAR));
      return { part, textures, frame: this.frame(textures) };
    };
    const far = make([0, -WHOLE_UP * high, wide, high]);
    const made = { aspect, w, bands: 0, far, near: make([0, 0, wide / NEAREST, high / NEAREST]) };
    this.shapes.push(made);
    // LIVE's shape and the hall's; the one before them goes.
    const old = this.shapes.length > 2 ? this.shapes.shift() : undefined;
    for (const { frame, textures } of old ? [old.far, old.near] : []) {
      gl.deleteFramebuffer(frame);
      for (const texture of textures) gl.deleteTexture(texture);
    }
    return made;
  }

  draw(w: number, h: number, view: HoleView): boolean {
    const { gl, canvas } = this;
    if (this.lost || gl.isContextLost()) return false;
    // Its paths are not there yet: the still stands for the third of a second they take.
    const laid = this.laid(w / h);
    if (!laid) return false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const small = Math.min(1, Math.sqrt(GAS_PIXELS / (w * h)));
    const [gw, gh] = [Math.max(2, Math.round(w * small)), Math.max(2, Math.round(h * small))];
    if (this.seen?.w !== gw || this.seen.h !== gh) {
      if (this.seen) {
        gl.deleteFramebuffer(this.seen.frame);
        gl.deleteTexture(this.seen.texture);
      }
      const texture = this.texture(gw, gh, gl.RGBA16F, gl.LINEAR_MIPMAP_LINEAR);
      this.seen = { w: gw, h: gh, texture, frame: this.frame([texture]) };
    }
    const { far, near } = laid;
    const [wide, high] = [far.part[2], far.part[3]];
    let unit = 0;
    const give = (at: WebGLUniformLocation | null, texture: WebGLTexture | null | undefined) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture ?? null);
      gl.uniform1i(at, unit++);
    };
    gl.viewport(0, 0, gw, gh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.seen.frame);
    const at = this.use('SEEN');
    ['One', 'Two', 'Three', 'Sky'].forEach((name, i) => {
      give(at(`u${name}`), far.textures[i]);
      give(at(`uNear${name}`), near.textures[i]);
    });
    give(at('uClouds'), this.clouds);
    gl.uniform4f(at('uView'), 0, (-view.up * high) / view.near, wide / view.near, high / view.near);
    gl.uniform4f(at('uFar'), ...far.part);
    gl.uniform4f(at('uNear'), ...near.part);
    gl.uniform4f(at('uGas'), view.age, view.bright, ...view.wave);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    const last = this.use('SHOWN');
    unit = 0;
    give(last('uSeen'), this.seen.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    const [x, y, qw, qh, strong] = view.quiet;
    gl.uniform4f(last('uQuiet'), x, y, qw, qh);
    gl.uniform1f(last('uStill'), strong);
    gl.uniform1f(last('uSize'), gh);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose(): void {
    this.lost = true;
    leaveThenRelease(null, () => {
      this.gl.getExtension('WEBGL_lose_context')?.loseContext();
      this.canvas.width = this.canvas.height = 0;
    });
  }
}

let hole: Hole | null = null;
let holders = 0;
/** Keeps this one, if somebody still holds and none is there. */
function kept(made: Hole): boolean {
  if (holders === 0 || hole) return false;
  hole = made;
  return true;
}
/** Makes it ready for a hall's shape, a band a frame. Every call is ended with `letGoHole`. */
export async function holdHole(): Promise<void> {
  holders++;
  // One whose chip was taken away is made anew.
  if (hole?.lost) hole = null;
  // Where there is none at all, nothing has failed: the still is what is shown there.
  if (hole !== null || typeof WebGL2RenderingContext === 'undefined') return;
  let made: Hole | null = null;
  try {
    made = new Hole();
    await made.ready();
    // Let go meanwhile, or made twice: the one that is not used is given back at once.
    if (!kept(made)) made.dispose();
  } catch (error) {
    // Its still is shown instead, and the log says why.
    reportAnimation('hole', error);
    made?.dispose();
  }
}
export function letGoHole(): void {
  if (--holders > 0) return;
  hole?.dispose();
  hole = null;
}
/** Draws a moment and gives the canvas it is on; null where only the still can be shown. */
export const drawHole = (w: number, h: number, view: HoleView): HTMLCanvasElement | null =>
  hole?.draw(w, h, view) ? hole.canvas : null;
