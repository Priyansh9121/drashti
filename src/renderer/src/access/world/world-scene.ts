import { leaveThenRelease } from '../../render/lower-third/max/gpu-release';
import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../shared/screens/capability-profile';
import { sunSeen, THROUGH } from './world-air';
import { cameraOf, onPicture, type Moment, type Orbit } from './world-day';
import { GRAIN, OVER_ALL, WORLD } from './world-shaders';

/** The drawing of a moment on a canvas of its own (WebGL 2), and nothing about when. */

/** What is asked for one picture: a moment, and what the page's moods do to it (world-shot.ts). */
export interface Shot extends Moment {
  orbit: Orbit;
  /** The air's own light, 1 but after a refusal. */
  air: number;
  /** The ring along the edge: where (-1 to 1), how strong, which way it runs. */
  ring: readonly [where: number, strength: number, way: number];
  /** Lightning: place on the clouds' map, strength, width. */
  flashes: readonly (readonly [x: number, y: number, strength: number, wide: number])[];
  /** A shooting star: from and to on the picture (its middle 0, half its height 1), how far, how bright. */
  meteor: readonly [number, number, number, number, number, number] | null;
  /** Whether the day's own sun is drawn: not while the arrival brings one from elsewhere. */
  ownSun: boolean;
  /** The sun's place on the edge, and how far its light has filled the window (0 to 1). */
  arrival: readonly [number, number, number];
  /** The nearest stars' look aside with the pointer, in radians. */
  lean: readonly [number, number];
}

export class WorldScene {
  private readonly gl: WebGL2RenderingContext;
  private readonly at = new Map<string, WebGLUniformLocation | null>();
  private program: WebGLProgram | null = null;
  private readonly made: { textures: WebGLTexture[]; programs: WebGLProgram[] } = {
    textures: [],
    programs: [],
  };
  private readonly quick: { COMPLETION_STATUS_KHR: number } | null;

  /** `size` is the canvas's before its context is made: a change of it later makes the page wait for the chip. */
  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly fine: boolean,
    size: readonly [width: number, height: number],
    keep = false,
  ) {
    this.fit(...size);
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      failIfMajorPerformanceCaveat: true,
      powerPreference: MAX_EFFECT_POWER_PREFERENCE,
      preserveDrawingBuffer: keep,
    });
    if (!gl) throw new Error('No WebGL 2 for the access page');
    this.gl = gl;
    this.quick = gl.getExtension('KHR_parallel_shader_compile');
    this.program = this.start(WORLD(fine));
  }

  private start(drawing: string): WebGLProgram {
    const gl = this.gl;
    const program = gl.createProgram();
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, OVER_ALL],
      [gl.FRAGMENT_SHADER, drawing],
    ] as const) {
      const shader = gl.createShader(kind);
      if (!shader) throw new Error('No shader');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    this.made.programs.push(program);
    return program;
  }
  private checked(program: WebGLProgram): WebGLProgram {
    const gl = this.gl;
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
    const said = (gl.getAttachedShaders(program) ?? []).map((s) => gl.getShaderInfoLog(s) ?? '').join(' ');
    throw new Error(`The access page’s Earth: ${said} ${gl.getProgramInfoLog(program) ?? ''}`);
  }

  /** Whether the drawing is ready to be used without holding the page up (its making goes on beside it). */
  isMade(): boolean {
    const { gl, quick, program } = this;
    return !quick || !program || gl.getProgramParameter(program, quick.COMPLETION_STATUS_KHR) === true;
  }

  private texture(
    name: string,
    unit: number,
    wrap: boolean,
    small: number = this.gl.LINEAR_MIPMAP_LINEAR,
  ): void {
    const gl = this.gl;
    const texture = gl.createTexture();
    this.made.textures.push(texture);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, name === 'grain' ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharp && small !== gl.LINEAR)
      gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, this.fine ? 8 : 2);
  }

  /** Lays one of the pictures on the chip: one a frame, so none waits for all three. In parts it takes far longer. */
  lay(name: 'ground' | 'lights' | 'weather', picture: TexImageSource): void {
    const gl = this.gl;
    this.texture(name, { ground: 0, lights: 1, weather: 2 }[name], true);
    if (name === 'ground')
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  /** The grain and the air's table (world-air.ts), which no file holds. */
  layOwn(through: Float32Array): void {
    const gl = this.gl;
    const size = this.fine ? 1024 : 512;
    this.texture('grain', 3, true);
    gl.texStorage2D(gl.TEXTURE_2D, Math.log2(size) + 1, gl.RGBA8, size, size);
    const grain = this.checked(this.start(GRAIN));
    const target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.made.textures.at(-1) ?? null,
      0,
    );
    gl.viewport(0, 0, size, size);
    gl.useProgram(grain);
    gl.uniform1f(gl.getUniformLocation(grain, 'size'), size);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(target);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.texture('through', 4, false, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, THROUGH.wide, THROUGH.tall, 0, gl.RGBA, gl.FLOAT, through);
  }

  private to(name: string): WebGLUniformLocation | null {
    const known = this.at.get(name);
    if (known !== undefined || !this.program) return known ?? null;
    const at = this.gl.getUniformLocation(this.program, name);
    this.at.set(name, at);
    return at;
  }

  /** Uses the drawing for the first time: it must have been made (else this waits for it). */
  ready(): void {
    const gl = this.gl;
    if (!this.program) return;
    gl.useProgram(this.checked(this.program));
    for (const [i, name] of ['ground', 'lights', 'weather', 'grain', 'through'].entries())
      gl.uniform1i(this.to(name), i);
  }

  private fit(width: number, height: number): void {
    const { canvas } = this;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  }

  draw(shot: Shot, width: number, height: number): void {
    this.fit(width, height);
    this.paint(shot, width, height);
  }
  /** Over the whole canvas, or a corner of it this large. */
  private paint(shot: Shot, width: number, height: number): void {
    const { gl } = this;
    const camera = cameraOf(shot.orbit);
    const before = shot.ownSun && onPicture(shot.sun, camera) !== null;
    gl.viewport(0, 0, width, height);
    gl.uniform2f(this.to('size'), width, height);
    gl.uniform3f(this.to('camera'), shot.orbit.height, camera.lens, (2 * camera.lens) / height);
    gl.uniformMatrix3fv(this.to('eye'), false, [...camera.right, ...camera.up, ...camera.ahead]);
    gl.uniform3f(this.to('sun'), ...shot.sun);
    gl.uniform3fv(
      this.to('glare'),
      sunSeen(camera.height, shot.sun).map((x) => (before ? x * 9 : 0)),
    );
    gl.uniform4f(this.to('turn'), shot.turn, shot.clouds, shot.sky, shot.weather);
    gl.uniform4f(this.to('light'), shot.exposure, shot.stars, shot.air, 1);
    gl.uniform4f(this.to('ring'), shot.ring[0], shot.ring[1], shot.ring[2], 0);
    const flash = [0, 1].flatMap((i) => [...(shot.flashes[i] ?? [0, 0, 0, 1])]);
    gl.uniform4fv(this.to('flash'), flash);
    const m = shot.meteor;
    gl.uniform4f(this.to('meteor'), m?.[0] ?? 0, m?.[1] ?? 0, m?.[2] ?? 1, m?.[3] ?? 1);
    gl.uniform2f(this.to('falling'), m?.[4] ?? 0, m?.[5] ?? 0);
    gl.uniform3f(this.to('arrival'), ...shot.arrival);
    gl.uniform2f(this.to('lean'), shot.lean[0], shot.lean[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /**
   * Draws a moment this large and tells how many milliseconds the graphics chip took over it. The page is not held up
   * meanwhile, and the canvas, not on the page yet, keeps its size.
   */
  async time(shot: Shot, width: number, height: number): Promise<number> {
    const { gl, canvas } = this;
    if (canvas.width < width || canvas.height < height) this.fit(width, height);
    const began = performance.now();
    this.paint(shot, width, height);
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    // Asked again by messages: timers one after another come 4 ms apart, which reads a quick chip as a middling one.
    const { port1, port2 } = new MessageChannel();
    while (done && !gl.isContextLost() && gl.getSyncParameter(done, gl.SYNC_STATUS) !== gl.SIGNALED)
      await new Promise((later) => {
        port1.onmessage = later;
        port2.postMessage(null);
      });
    port1.close();
    gl.deleteSync(done);
    return gl.isContextLost() ? Infinity : performance.now() - began;
  }

  /** Gives everything back: the canvas leaves the page, then the graphics chip's memory goes. */
  release(): void {
    const { gl, canvas, made } = this;
    this.program = null;
    leaveThenRelease(canvas, () => {
      for (const t of made.textures) gl.deleteTexture(t);
      for (const p of made.programs) gl.deleteProgram(p);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    });
  }
}
