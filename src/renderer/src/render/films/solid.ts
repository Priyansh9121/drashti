/*
 * What the lower thirds made of a real thing share (silk, paper, water, petals, stone, type): a camera whose picture
 * plane is the lower third's own plate, one light from above left, noise, small WebGL2 helpers and a drawing of their
 * own with smooth edges and depth, copied to the stage's canvas when it is done.
 *
 * Lengths are in units of a 1920 x 1080 picture, down is positive y as on a page, and z comes towards the hall. What
 * lies at z 0 is drawn at exactly its own place and size: straight, and as sharp as the canvas.
 */

import { clamp, type FilmFrame, type FilmKit, type FilmPlace, type WordPose } from './film';

export type Rgb = readonly [number, number, number];

/** A place in the drawing, in units: the canvas's own left top corner is 0, 0. */
export interface Place {
  /** The canvas, and how many of its pixels go to a unit. */
  width: number;
  height: number;
  pixels: number;
  /** The plate the words stand on. */
  x: number;
  y: number;
  w: number;
  h: number;
}
export const placeOf = ({ box }: FilmFrame, { w, h, pixels }: FilmPlace): Place => ({
  width: w,
  height: h,
  pixels,
  ...box,
});

/** How far into its coming, and its going, a lower third is: 0 to 1 each. */
export const progress = ({ phase, ms, inMs, outMs }: FilmFrame): { come: number; go: number } => ({
  come: phase === 'in' ? clamp(ms / inMs) : 1,
  go: phase === 'out' ? clamp(ms / outMs) : 0,
});

/** Whether it is still coming, or going already: then the words are the drawing's own, else the page's. */
export const moving = ({ phase, ms, inMs }: FilmFrame): boolean =>
  phase === 'in' ? ms < inMs : phase === 'out' && ms > 0;
export const wordsAtRest = (frame: FilmFrame): WordPose => ({ opacity: moving(frame) ? 0 : 1 });

/**
 * How much of the words is drawn: in a small picture at rest (a gallery's tile) none, for under the page's own words they
 * would only blur them.
 */
export const drawnWords = (frame: FilmFrame, { pixels }: Place): number =>
  moving(frame) || pixels > 0.34 ? frame.said : 0;

/** "#rrggbb" as three numbers, 0 to 1. */
export const tone = (hex: string): Rgb => {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
export const deeper = ([r, g, b]: Rgb, by: number): Rgb => [r * by, g * by, b * by];

/** The viewer's distance from the plate. */
export const EYE = 2600;

/** 0 before a, 1 after b, smooth between. */
export const ramp = (x: number, a: number, b: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const out3 = (x: number): number => 1 - (1 - clamp(x)) ** 3;
export const out4 = (x: number): number => 1 - (1 - clamp(x)) ** 4;
export const in2 = (x: number): number => clamp(x) ** 2;
export const in3 = (x: number): number => clamp(x) ** 3;
export const inOut3 = (x: number): number => {
  const t = clamp(x);
  return t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
};
/** The same chances every time from one seed: every screen draws the same petals. */
export function chances(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/** For a vertex: where a point is on the canvas. */
export const CAMERA = `
uniform vec2 uCanvas;
uniform vec2 uEye;
vec4 seen(vec3 p) {
  float w = max(0.05, (${EYE.toFixed(1)} - p.z) / ${EYE.toFixed(1)});
  vec2 s = uEye * w + (p.xy - uEye);
  return vec4(s.x / uCanvas.x * 2. - w, w - s.y / uCanvas.y * 2., clamp(-p.z / 4000., -.99, .99) * w, w);
}
`;

/** For a fragment: noise that is the same on every graphics chip, and the light. */
export const MATTER = `
const vec3 LIGHT = normalize(vec3(-.46, -.62, .64));
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = .5, s = 0.;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; }
  return s;
}
/** What polished gold mirrors: a warm room, a bright window above left, a dark floor. */
vec3 gold(vec3 n) {
  vec3 r = reflect(vec3(0, 0, -1), n);
  float up = -r.y * .5 + .5;
  vec3 c = mix(vec3(.23, .11, .03), vec3(.86, .60, .23), smoothstep(.12, .78, up));
  c = mix(c, vec3(1., .86, .54), smoothstep(.62, .98, up) * .7);
  c += vec3(1., .93, .74) * pow(max(0., dot(r, LIGHT)), 22.) * .95;
  return c;
}
/** A soft shadow of a box: 1 under its middle, 0 well outside. */
float shade(vec2 p, vec2 middle, vec2 halfSize, float soft) {
  vec2 d = (halfSize - abs(p - middle)) / soft;
  vec2 s = smoothstep(-1., 1., d);
  return s.x * s.y;
}
`;

/** For a fragment of something that flies: it is lost to sight before the drawing's own upper and lower edge. */
export const FLYING = `
uniform vec2 uCanvas;
uniform float uPixels;
float inSight() {
  float up = gl_FragCoord.y / uPixels;
  return smoothstep(2., 42., up) * smoothstep(2., 42., uCanvas.y - up);
}
`;

/** For a fragment: the words on the plate (`uText`, its whole size), and which way their edges slope. */
export const WORDS = `
uniform sampler2D uText;
float letters(vec2 at, float soft) {
  vec2 e = step(vec2(0), at) * step(at, vec2(1));
  return textureLod(uText, at, soft).a * e.x * e.y;
}
/** Towards the letter, as long as it is steep there: taken from a ring of places \`wide\` round it (a share of the plate). */
vec2 slope(vec2 at, vec2 wide) {
  vec2 s = vec2(0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * .7853982;
    vec2 d = vec2(cos(a), sin(a));
    s += d * letters(at + d * wide, .6);
  }
  return s * .25;
}
`;

/** One program, its uniforms found once each. */
export class Program {
  private readonly places = new Map<string, WebGLUniformLocation | null>();
  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly program: WebGLProgram,
  ) {}

  use(): this {
    this.gl.useProgram(this.program);
    return this;
  }

  /** Sets one uniform: a number, or two to four of them. */
  set(name: string, ...v: number[]): this {
    const { gl } = this;
    const at = this.at(name);
    if (v.length === 1) gl.uniform1f(at, v[0] ?? 0);
    else if (v.length === 2) gl.uniform2f(at, v[0] ?? 0, v[1] ?? 0);
    else if (v.length === 3) gl.uniform3f(at, v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);
    else gl.uniform4f(at, v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, v[3] ?? 0);
    return this;
  }

  /** The canvas and the viewer, straight in front of the plate's middle. */
  place(p: Place): this {
    return this.set('uCanvas', p.width, p.height)
      .set('uPixels', p.pixels)
      .set('uEye', p.x + p.w / 2, p.y + p.h / 2)
      .set('uPlate', p.x, p.y, p.w, p.h);
  }

  /** Sets a row of vectors of `size` numbers each. */
  vectors(name: string, size: 3 | 4, values: readonly number[]): this {
    if (size === 3) this.gl.uniform3fv(this.at(name), values);
    else this.gl.uniform4fv(this.at(name), values);
    return this;
  }

  texture(name: string, unit: number, texture: WebGLTexture | null): this {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(this.at(name), unit);
    return this;
  }

  private at(name: string): WebGLUniformLocation | null {
    let at = this.places.get(name);
    if (at === undefined) this.places.set(name, (at = this.gl.getUniformLocation(this.program, name)));
    return at;
  }
}

export const program = (
  gl: WebGL2RenderingContext,
  kit: FilmKit,
  vertex: string,
  fragment: string,
): Program => new Program(gl, kit.program(HEAD + vertex, HEAD + fragment));

/** Vertices that stay as they are made: each attribute's name is its place, its size how many numbers it has. */
export class Mesh {
  private readonly vao: WebGLVertexArrayObject | null;
  private readonly buffers: WebGLBuffer[] = [];
  private index = false;
  private count = 0;
  private instances = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.vao = gl.createVertexArray();
  }

  /** One buffer of `sizes` numbers a vertex (or an instance), its first attribute at `first`. */
  data(first: number, sizes: readonly number[], values: Float32Array, perInstance = false): this {
    const { gl } = this;
    const stride = sizes.reduce((a, b) => a + b, 0);
    gl.bindVertexArray(this.vao);
    this.fill(gl.ARRAY_BUFFER, values);
    let offset = 0;
    sizes.forEach((size, i) => {
      gl.enableVertexAttribArray(first + i);
      gl.vertexAttribPointer(first + i, size, gl.FLOAT, false, stride * 4, offset * 4);
      gl.vertexAttribDivisor(first + i, perInstance ? 1 : 0);
      offset += size;
    });
    if (perInstance) this.instances = values.length / stride;
    else if (!this.index) this.count = values.length / stride;
    gl.bindVertexArray(null);
    return this;
  }

  indexed(values: Uint16Array | Uint32Array): this {
    const { gl } = this;
    gl.bindVertexArray(this.vao);
    this.fill(gl.ELEMENT_ARRAY_BUFFER, values);
    gl.bindVertexArray(null);
    this.index = true;
    this.wide = values instanceof Uint32Array;
    this.count = values.length;
    return this;
  }
  private wide = false;

  draw(mode: number = this.gl.TRIANGLES): void {
    const { gl } = this;
    gl.bindVertexArray(this.vao);
    const type = this.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    if (this.instances > 0) {
      if (this.index) gl.drawElementsInstanced(mode, this.count, type, 0, this.instances);
      else gl.drawArraysInstanced(mode, 0, this.count, this.instances);
    } else if (this.index) gl.drawElements(mode, this.count, type, 0);
    else gl.drawArrays(mode, 0, this.count);
    gl.bindVertexArray(null);
  }

  free(): void {
    this.gl.deleteVertexArray(this.vao);
    for (const buffer of this.buffers) this.gl.deleteBuffer(buffer);
  }

  private fill(target: number, values: ArrayBufferView): void {
    const buffer = this.gl.createBuffer();
    this.buffers.push(buffer);
    this.gl.bindBuffer(target, buffer);
    this.gl.bufferData(target, values, this.gl.STATIC_DRAW);
  }
}

/** A sheet of `across` by `down` squares, its corners 0 to 1 at place 0. */
export function sheet(gl: WebGL2RenderingContext, across: number, down: number): Mesh {
  const at = new Float32Array((across + 1) * (down + 1) * 2);
  const order = new Uint16Array(across * down * 6);
  let k = 0;
  for (let j = 0; j <= down; j++)
    for (let i = 0; i <= across; i++) {
      at[k++] = i / across;
      at[k++] = j / down;
    }
  k = 0;
  for (let j = 0; j < down; j++)
    for (let i = 0; i < across; i++) {
      const a = j * (across + 1) + i;
      const c = a + across + 1;
      for (const v of [a, a + 1, c, c, a + 1, c + 1]) order[k++] = v;
    }
  return new Mesh(gl).data(0, [2], at).indexed(order);
}

/**
 * A drawing with smooth edges and depth, of the canvas's size, given over to the canvas at the end. Its colours are
 * already multiplied by how solid they are, as the stage's canvas wants them.
 */
export class Solid {
  private readonly frame: WebGLFramebuffer | null;
  private readonly colour: WebGLRenderbuffer | null;
  private readonly depth: WebGLRenderbuffer | null;
  private readonly samples: number;
  private w = 0;
  private h = 0;
  private made = 0;
  private asked: WebGLSync | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.frame = gl.createFramebuffer();
    this.colour = gl.createRenderbuffer();
    this.depth = gl.createRenderbuffer();
    this.samples = Math.min(4, Number(gl.getParameter(gl.MAX_SAMPLES)) || 0);
  }

  /** `FilmDrawing.ready`: each program drawn once, with what it will draw, the next when the chip is done with it. */
  ready(place: Place, parts: readonly (readonly [Program, Mesh, number?])[]): boolean {
    const { gl } = this;
    if (this.asked) {
      if (gl.getSyncParameter(this.asked, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
      gl.deleteSync(this.asked);
      this.asked = null;
    }
    const part = parts[this.made];
    if (!part) return true;
    this.made++;
    this.begin(place);
    part[0].use().place(place);
    part[1].draw(part[2]);
    this.end();
    this.asked = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    return false;
  }

  begin(place: Place): void {
    const { gl } = this;
    const width = Math.max(1, Math.round(place.width * place.pixels));
    const height = Math.max(1, Math.round(place.height * place.pixels));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    if (this.w !== width || this.h !== height) {
      this.w = width;
      this.h = height;
      for (const [buffer, kind, place] of [
        [this.colour, gl.RGBA8, gl.COLOR_ATTACHMENT0],
        [this.depth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
      ] as const) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, kind, width, height);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, place, gl.RENDERBUFFER, buffer);
      }
    }
    gl.viewport(0, 0, width, height);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthFunc(gl.LEQUAL);
  }

  /** Whether what is drawn next hides what is behind it, and is hidden by what is before it. */
  deep(on: boolean): void {
    if (on) this.gl.enable(this.gl.DEPTH_TEST);
    else this.gl.disable(this.gl.DEPTH_TEST);
  }

  end(): void {
    const { gl, w, h } = this;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.frame);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    // Its depth is of no more use: said so, a chip that draws in tiles never writes it out.
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}
